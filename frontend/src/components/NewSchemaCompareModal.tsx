import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  ArrowRight,
  Download,
  Upload,
  Zap,
  Play,
  X,
  ChevronLeft,
} from "lucide-react";
import toast from "react-hot-toast";
import clsx from "clsx";
import { connectionsApi, proxyApi } from "../api";
import type { Connection } from "../api";
import type { SchemaDiff } from "../types/schema";
import {
  extractFields,
  inferSchemaFromResponse,
  diffSchemas,
  findClosest,
} from "../utils/schema";
import FieldMapper from "./FieldMapper";
import Modal from "./Modal";

interface SchemaCompareModalProps {
  isOpen: boolean;
  direction: "request" | "response";
  fieldId: string;
  internalSchema: any;
  connections: Connection[];
  connectionId: string;
  externalPath: string;
  method: string;
  onClose: () => void;
  onApply: (schema: any) => void;
}

export default function SchemaCompareModal({
  isOpen,
  direction,
  fieldId,
  internalSchema,
  connections,
  connectionId,
  externalPath,
  method,
  onClose,
  onApply,
}: SchemaCompareModalProps) {
  const [step, setStep] = useState<"input" | "diff">("input");
  const [mode, setMode] = useState<"fetch" | "paste">("fetch");
  const [internalText, setInternalText] = useState("");
  const [externalText, setExternalText] = useState("");
  const [fetchForm, setFetchForm] = useState({
    connectionId: connectionId,
    method,
    path: externalPath,
    body: "",
  });
  const [log, setLog] = useState<string[]>([]);
  const [diff, setDiff] = useState<SchemaDiff | null>(null);
  const [mappingRows, setMappingRows] = useState<any[]>([]);
  // generatedSchema not needed
  const [activeTab, setActiveTab] = useState<
    "missing" | "mismatch" | "extra" | "matched"
  >("missing");

  const connectionOptions = useMemo(
    () =>
      (connections as any[])?.map((c) => ({
        value: c.id,
        text: `${c.name} (${(c as any).baseUrl?.slice(0, 40)}...)`,
      })),
    [connections],
  );
  // findClosest available from import
  // Parse schemas
  const parsedInternal = useMemo(() => {
    try {
      return JSON.parse(internalText || "{}");
    } catch {
      return { properties: {} };
    }
  }, [internalText]);

  const parsedExternal = useMemo(() => {
    try {
      return JSON.parse(externalText || "{}");
    } catch {
      return { properties: {} };
    }
  }, [externalText]);

  const myFields = useMemo(
    () => Object.keys(extractFields(parsedInternal)),
    [parsedInternal],
  );
  const extFields = useMemo(
    () => Object.keys(extractFields(parsedExternal)),
    [parsedExternal],
  );

  // Prefill
  useEffect(() => {
    if (isOpen && internalSchema) {
      setInternalText(JSON.stringify(internalSchema, null, 2));
      setExternalText("");
      setStep("diff");
      setMode("fetch");
      setFetchForm({
        connectionId,
        method,
        path: externalPath,
        body: "",
      });
      setLog([]);
      setDiff(null);
      setMappingRows([]);
      // Auto-fetch for gateway
      const timer = setTimeout(() => {
        doFetch().then(runComparison);
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [isOpen, internalSchema, connectionId, externalPath, method]);

  const addLog = useCallback(
    (html: string, level: "info" | "ok" | "warn" | "err" = "info") => {
      const ts = new Date().toLocaleTimeString();
      setLog((prev) => [...prev.slice(-4), `<${ts}> ${html}`]);
    },
    [],
  );

  const doFetch = async () => {
    const { connectionId, path, method, body } = fetchForm;

    setLog([]);
    const connection = connections.find((c: any) => c.id === connectionId);

    addLog(
      `🔍 Integration: ${connection ? connection.name : "none"}`,
      connection ? "ok" : "warn",
    );

    try {
      // Try proxy first (handles auth automatically)
      addLog("🚀 Trying proxy /proxy...", "info");
      const result = await proxyApi.executeRaw(connectionId, {
        path,
        method,
        payload: body || undefined,
      });

      addLog(`✅ Proxy success: HTTP ${result.status || "200"}`, "ok");
      const inferred = inferSchemaFromResponse(result.data || result);
      const count = Object.keys(extractFields(inferred)).length;
      addLog(`📊 Inferred ${count} fields from response`, "ok");

      setExternalText(JSON.stringify(inferred, null, 2));
    } catch (error: any) {
      addLog(`⚠️ Proxy failed: ${error.message} — trying direct...`, "warn");

      // Fallback direct fetch (no auth)
      if ((connection as any)?.baseUrl) {
        const baseUrl = connection?.baseUrl ?? "";

        const url =
          baseUrl.replace(/\/$/, "") +
          (path.startsWith("/") ? path : "/" + path);
        try {
          const directRes = await fetch(url, {
            method,
            headers: { "Content-Type": "application/json" },
            body: method !== "GET" ? body : undefined,
          });
          const text = await directRes.text();
          let data;
          try {
            data = JSON.parse(text);
          } catch {
            data = { raw: text };
          }

          const inferred = inferSchemaFromResponse(data);
          setExternalText(JSON.stringify(inferred, null, 2));
          addLog(`✅ Direct fetch success`, "ok");
        } catch (directErr: any) {
          addLog(`❌ Direct fetch failed: ${directErr.message}`, "err");
          toast.error("Could not fetch external schema.");
        }
      }
    }
  };

  const runComparison = async () => {
    if (myFields.length === 0 && extFields.length === 0) {
      toast.error("Both schemas empty");
      return;
    }

    const newDiff = diffSchemas(parsedInternal, parsedExternal);
    setDiff(newDiff);

    // Auto-map using findClosest for missing/mismatched
    const rows = [
      ...newDiff.missing.map((m) => ({
        internalPath: m.internalPath,
        sourceField:
          m.suggestion || findClosest(m.internalPath, extFields) || "",
        transform: "direct",
        type: "missing" as const,
      })),
      ...newDiff.mismatched.map((m) => ({
        internalPath: m.path,
        sourceField: findClosest(m.path, extFields) || m.path,
        transform: "direct",
        type: "mismatched" as const,
      })),
      ...newDiff.matched.map((m) => ({
        internalPath: m.path,
        sourceField: m.path,
        transform: "direct",
        type: "matched" as const,
      })),
    ];
    setMappingRows(rows);

    toast.success(
      `Auto-comparison & mapping complete! ${rows.length} fields mapped`,
    );
  };

  // updateMapping no longer used with FieldMapper
  const updateMapping = (
    path: string,
    updates: { sourceField?: string; transform?: string },
  ) => {
    setMappingRows((prev) =>
      prev.map((row) =>
        row.internalPath === path ? { ...row, ...updates } : row,
      ),
    );
  };

  const generatePreviewSchema = useMemo(() => {
    if (!mappingRows.length) return null;

    const props: Record<string, any> = {};
    mappingRows.forEach((row) => {
      if (row.sourceField) {
        props[row.internalPath] = {
          source: row.sourceField,
          ...(row.transform ? { transform: { fn: row.transform } } : {}),
        };
      }
    });

    return Object.keys(props).length ? { properties: props } : null;
  }, [mappingRows]);

  const applyMappings = () => {
    if (!generatePreviewSchema) {
      toast.error("No mappings to apply");
      return;
    }

    onApply(generatePreviewSchema);
    toast.success(`${direction.toUpperCase()} schema applied!`);
    onClose();
  };

  const renderLog = () => (
    <div className="h-20 overflow-y-auto border border-slate-200 rounded-lg p-3 bg-slate-50 text-xs font-mono space-y-1">
      {log.map((line, i) => (
        <div key={i} dangerouslySetInnerHTML={{ __html: line }} />
      ))}
      {log.length === 0 && (
        <div className="text-slate-400 italic">Fetch logs appear here...</div>
      )}
    </div>
  );

  if (!isOpen) return null;

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={`${direction.toUpperCase()} Schema Compare & Map`}
      size="xl"
    >
      <div className="space-y-6">
        {/* Gateway Auto Mode - Hide manual input */}
        {/* No input UI for gateway auto - direct to mapping */}

        {/* Always show diff/mapping for gateway */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-6 mb-6">
          {/* Internal Schema Preview - read only */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-5 h-5 bg-teal-500 rounded-full flex items-center justify-center">
                <span className="text-xs font-bold text-white">I</span>
              </div>
              <h3 className="font-semibold text-slate-900">Internal Schema</h3>
              <span className="text-xs bg-teal-100 text-teal-800 px-2 py-0.5 rounded-full">
                Your target
              </span>
            </div>
            <textarea
              readOnly
              className="w-full h-48 p-4 border-2 border-teal-200 bg-teal-50 rounded-2xl font-mono text-sm resize-none"
              value={internalText}
            />
          </div>

          {/* Arrow */}
          <div className="flex flex-col items-center mt-24 -mb-2">
            <div className="w-20 h-1 bg-gradient-to-r from-teal-400 to-blue-400 rounded-full" />
            <ArrowRight
              className="w-8 h-8 text-slate-400 mt-2 mx-auto"
              strokeWidth={3}
            />
            <div className="w-20 h-1 bg-gradient-to-r from-blue-400 to-indigo-400 rounded-full mt-2" />
          </div>

          {/* External Schema */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center">
                  <span className="text-xs font-bold text-white">E</span>
                </div>
                <h3 className="font-semibold text-slate-900">
                  External Schema
                </h3>
              </div>
              <div className="flex gap-1">
                <button
                  className={clsx(
                    "p-1.5 rounded-lg text-xs font-medium transition-all",
                    mode === "fetch"
                      ? "bg-blue-500 text-white shadow-md"
                      : "text-slate-500 hover:bg-slate-100",
                  )}
                  onClick={() => setMode("fetch")}
                >
                  Fetch Live
                </button>
                <button
                  className={clsx(
                    "p-1.5 rounded-lg text-xs font-medium transition-all",
                    mode === "paste"
                      ? "bg-blue-500 text-white shadow-md"
                      : "text-slate-500 hover:bg-slate-100",
                  )}
                  onClick={() => setMode("paste")}
                >
                  Paste
                </button>
              </div>
            </div>

            {/* Auto mode - show status */}
            {connectionId && externalPath ? (
              <div className="space-y-3">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                  <div className="flex items-center gap-2 text-sm font-medium text-blue-800">
                    <Zap size={16} />
                    Gateway Auto Mode
                  </div>
                  <p className="text-xs text-blue-700 mt-1">
                    Connection:{" "}
                    <span className="font-mono">{connectionId.slice(-8)}</span>{" "}
                    | Path: <span className="font-mono">{externalPath}</span> |
                    Method: <span className="font-bold">{method}</span>
                  </p>
                  {renderLog()}
                </div>
              </div>
            ) : mode === "fetch" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 block">
                      Connection
                    </label>
                    <select
                      className="select text-sm"
                      value={fetchForm.connectionId}
                      onChange={(e) =>
                        setFetchForm((f) => ({
                          ...f,
                          connectionId: e.target.value,
                        }))
                      }
                    >
                      <option value="">Select...</option>
                      {connectionOptions?.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.text}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 block">
                      Method
                    </label>
                    <select
                      className="select text-sm"
                      value={fetchForm.method}
                      onChange={(e) =>
                        setFetchForm((f) => ({
                          ...f,
                          method: e.target.value,
                        }))
                      }
                    >
                      {["GET", "POST", "PUT", "DELETE"].map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">
                    Path
                  </label>
                  <input
                    className="input font-mono"
                    placeholder="/api/v1/users"
                    value={fetchForm.path}
                    onChange={(e) =>
                      setFetchForm((f) => ({ ...f, path: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">
                    Body (POST/PUT)
                  </label>
                  <input
                    className="input font-mono"
                    placeholder='{"limit": 10}'
                    value={fetchForm.body}
                    onChange={(e) =>
                      setFetchForm((f) => ({ ...f, body: e.target.value }))
                    }
                  />
                </div>
                <button
                  className="w-full btn btn-primary flex items-center gap-2"
                  onClick={doFetch}
                >
                  <Zap size={16} />
                  Fetch & Infer Schema
                </button>
                {renderLog()}
              </div>
            ) : (
              <>
                <textarea
                  className="w-full h-48 p-4 border-2 border-blue-200 rounded-2xl font-mono text-sm resize-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                  placeholder='{ "properties": { "user_id": { "type": "string" } } }'
                  value={externalText}
                  onChange={(e) => setExternalText(e.target.value)}
                />
              </>
            )}
          </div>
        </div>

        {/* Run Comparison */}
        <div className="flex items-center gap-3 p-4 bg-gradient-to-r from-indigo-50 to-emerald-50 rounded-2xl">
          <button
            className="btn btn-primary flex items-center gap-2 px-6 shadow-lg"
            onClick={runComparison}
            disabled={myFields.length === 0 || extFields.length === 0}
          >
            <Play size={16} />
            Run Comparison ({myFields.length} ↔ {extFields.length})
          </button>
          <div className="text-sm text-slate-500">
            Compares field names, types, nested structure
          </div>
        </div>
      </div>

      {/* Step 2: Diff Results */}
      {step === "diff" && diff && (
        <>
          <div>
            {renderLog()}

            <div className="grid grid-cols-4 gap-4 mb-6 p-4 bg-gradient-to-r from-amber-50 to-emerald-50 rounded-2xl border border-slate-200">
              <div className="text-center">
                <div className="text-sm font-semibold text-amber-700">
                  {diff?.missing.length}
                </div>
                <div className="text-xs text-slate-500">Missing</div>
              </div>
              <div className="text-center">
                <div className="text-sm font-semibold text-orange-600">
                  {diff?.mismatched.length}
                </div>
                <div className="text-xs text-slate-500">Type Mismatch</div>
              </div>
              <div className="text-center">
                <div className="text-sm font-semibold text-slate-600">
                  {diff?.extra.length}
                </div>
                <div className="text-xs text-slate-500">Extra</div>
              </div>
              <div className="text-center">
                <div className="text-sm font-semibold text-emerald-600">
                  {diff?.matched.length}
                </div>
                <div className="text-xs text-slate-500">Matched</div>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-200 mb-6">
              {[
                {
                  key: "missing" as const,
                  label: "Missing",
                  count: diff?.missing.length,
                },
                {
                  key: "mismatch" as const,
                  label: "Mismatch",
                  count: diff?.mismatched.length,
                },
                {
                  key: "extra" as const,
                  label: "Extra",
                  count: diff?.extra.length,
                },
                {
                  key: "matched" as const,
                  label: "Matched",
                  count: diff?.matched.length,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  className={clsx(
                    "flex-1 py-3 px-4 border-b-2 text-sm font-medium transition-all",
                    activeTab === tab.key
                      ? "border-blue-500 text-blue-700 bg-blue-50"
                      : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50",
                  )}
                  onClick={() => setActiveTab(tab.key)}
                >
                  {tab.label} <span className="ml-1">({tab.count})</span>
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="space-y-6 mb-6">
              {activeTab === "missing" && (
                <div>
                  <p className="text-sm text-slate-600 mb-4">
                    Internal fields missing from external. Map to source fields:
                  </p>
                  {/* Missing table will be here */}
                  <div className="text-sm text-slate-500">
                    Table rows TBD...
                  </div>
                </div>
              )}
              {activeTab === "extra" && (
                <div className="text-sm text-slate-500">
                  External fields not in internal schema (ignored unless mapped)
                </div>
              )}
            </div>

            {/* FieldMapper Integration */}
            <FieldMapper
              profile={
                {
                  fieldMappings: mappingRows.map((r) => ({
                    ...r,
                    myField: r.internalPath,
                    transform: r.transform || "direct",
                  })),
                } as any
              }
              mySchema={myFields.map((k) => ({
                key: k,
                type: extractFields(parsedInternal)[k]?.type || "string",
              }))}
              extSchema={extFields.map((k) => ({
                key: k,
                type: extractFields(parsedExternal)[k]?.type || "string",
              }))}
              onChange={(mappings) =>
                setMappingRows(
                  mappings.map((m) => ({
                    internalPath: m.myField || "",
                    sourceField: m.sourceField || "",
                    transform: m.transform || "direct",
                    type: "mapped" as any,
                  })),
                )
              }
              onAutoMap={diff ? () => runComparison() : undefined}
            />

            {/* Generated Schema Preview */}
            <div className="p-4 border-2 border-slate-200 rounded-2xl">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-6 h-6 bg-gradient-to-r from-emerald-500 to-teal-500 rounded-lg flex items-center justify-center">
                  <span className="text-xs font-bold text-white">✓</span>
                </div>
                <h4 className="font-semibold text-slate-900">
                  Generated Mapping Schema
                </h4>
              </div>
              <textarea
                readOnly
                className="w-full h-32 p-3 border border-slate-200 rounded-xl font-mono text-sm bg-slate-50 resize-none"
                value={
                  generatePreviewSchema
                    ? JSON.stringify(generatePreviewSchema, null, 2)
                    : "// Complete mappings above to generate"
                }
              />
            </div>
          </div>
        </>
      )}

      {/* Actions */}
      <div className="flex gap-3 pt-4 border-t border-slate-200">
        <button className="btn btn-secondary flex-1" onClick={onClose}>
          <ChevronLeft size={16} className="mr-2" />
          Back
        </button>
        <button
          className="btn btn-primary flex-1"
          onClick={applyMappings}
          disabled={!generatePreviewSchema}
        >
          Apply to {fieldId}
        </button>
      </div>
    </Modal>
  );
}
