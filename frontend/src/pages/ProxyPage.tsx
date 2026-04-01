import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Play,
  Loader2,
  CheckCircle,
  XCircle,
  Clock,
  Copy,
  ChevronDown,
  ChevronRight,
  Terminal,
} from "lucide-react";
import toast from "react-hot-toast";
import clsx from "clsx";
import {
  profilesApi,
  connectionsApi,
  proxyApi,
  gatewayApi,
  Endpoint,
} from "../api";

type Mode = "profile" | "endpoint" | "raw";

export default function ProxyPage() {
  const [mode, setMode] = useState<Mode>("endpoint");
  const [endpointId, setEndpointId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [connectionId, setConnectionId] = useState("");
  const [path, setPath] = useState("");
  const [method, setMethod] = useState("GET");
  const [queryParams, setQueryParams] = useState("{}");
  const [body, setBody] = useState("{}");
  const [extraHeaders, setExtraHeaders] = useState("{}");
  const [skipMapping, setSkipMapping] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [showRequest, setShowRequest] = useState(true);

  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles"],
    queryFn: profilesApi.list,
  });

  const { data: connections = [] } = useQuery({
    queryKey: ["connections"],
    queryFn: connectionsApi.list,
  });

  const { data: endpoints = [] } = useQuery({
    queryKey: ["endpoints"],
    queryFn: gatewayApi.list,
  });

  const parseJSON = (s: string) => {
    try {
      return JSON.parse(s);
    } catch {
      return undefined;
    }
  };

  const [schemaLoading, setSchemaLoading] = useState(false);

  const generateHeuristicBody = () => {
    const sample: Record<string, any> = {};
    if (mode === "profile" && selectedProfile?.fieldMappings?.length) {
      // Required fields first
      selectedProfile.fieldMappings.filter(fm => fm.required).forEach(fm => {
        if (fm.myField) sample[fm.myField] = getFieldSample(fm.myField);
      });
      // All fields
      selectedProfile.fieldMappings.forEach((fm) => {
        if (fm.myField && !sample[fm.myField]) sample[fm.myField] = getFieldSample(fm.myField);
      });
    } else if (mode === "endpoint" && selectedEndpoint) {
      const last = selectedEndpoint.internalPath.split('/').pop();
      sample[last || "data"] = getFieldSample(last || "data");
    } else {
      sample.data = getFieldSample("data");
    }
    setBody(JSON.stringify(sample, null, 2));
    toast.success(`Heuristic sample generated (${Object.keys(sample).length} fields)`);
  };

  const getFieldSample = (fieldName: string): any => {
    const lower = fieldName.toLowerCase();
    if (lower.includes('id') || lower.includes('uuid')) return '123e4567-e89b-12d3-a456-426614174000';
    if (lower.includes('name')) return 'John Doe';
    if (lower.includes('email')) return 'john.doe@example.com';
    if (lower.includes('date') || lower.includes('fromdate') || lower.includes('todate') || lower.includes('startdate') || lower.includes('enddate')) 
      return '2024-10-08T10:00:00Z';
    if (lower.includes('type') || lower.includes('status')) return lower.includes('active') ? 'ACTIVE' : 'APPROVED';
    if (lower.includes('reason') || lower.includes('desc')) return 'Sample description text';
    if (lower.includes('active') || lower.includes('is_')) return true;
    if (lower.includes('amount') || lower.includes('price') || lower.includes('salary')) return 1250.75;
    if (lower.includes('count') || lower.includes('qty') || lower.includes('days')) return 3;
    if (lower.includes('priority')) return 'HIGH';
    return 'sample';
  };



  // ✅ ENHANCED: Schema generation + body template population
  const fetchSchemaAndGenerate = async () => {
    if (schemaLoading || !endpointId) {
      toast.error('Select endpoint first');
      return;
    }
    setSchemaLoading(true);

    try {
      const result = await proxyApi.generateSchema({
        type: 'endpoint',
        id: endpointId,
      });

      if (!result.success || !result.flatSchema?.length) {
        toast.error("No schema detected - using heuristics");
        generateHeuristicBody();
        return;
      }

      // Prioritize requestTemplate, fallback to schema-derived sample
      if (result.requestTemplate) {
        setBody(result.requestTemplate);
        toast.success(`✅ Request template loaded (${result.fieldCount} fields)`);
      } else {
        const sample: Record<string, any> = {};
        result.flatSchema.slice(0, 10).forEach(({ key, type }: any) => {
          const fieldName = key.split('.').pop() || key;
          sample[fieldName] = getFieldSample(fieldName);
        });
        setBody(JSON.stringify(sample, null, 2));
        toast.success(`✅ Schema sample generated (${result.fieldCount} fields)`);
      }

      console.log('Endpoint schema:', result);
    } catch (err: any) {
      console.error('Schema error:', err);
      toast.error(`Schema gen failed: ${err.message}`);
      generateHeuristicBody();
    } finally {
      setSchemaLoading(false);
    }
  };

  const execute = async () => {
    setLoading(true);
    setResult(null);
    try {
      let res: any;

      if (mode === "profile") {
        if (!profileId) {
          toast.error("Select a profile");
          setLoading(false);
          return;
        }
        res = await proxyApi.execute(profileId, {
          queryParams: parseJSON(queryParams),
          body: parseJSON(body),
          headers: parseJSON(extraHeaders),
          skipMapping,
        });
      } else if (mode === "endpoint") {
        if (!endpointId) {
          toast.error("Select an endpoint");
          setLoading(false);
          return;
        }
        res = await proxyApi.executeEndpoint(endpointId, {
          queryParams: parseJSON(queryParams),
          body: parseJSON(body),
          headers: parseJSON(extraHeaders),
        });
      } else if (mode === "raw") {
        if (!connectionId) {
          toast.error("Select a connection");
          setLoading(false);
          return;
        }
        if (!path.trim()) {
          toast.error("Enter a path");
          setLoading(false);
          return;
        }
        res = await proxyApi.executeRaw(connectionId, {
          path,
          method,
          queryParams: parseJSON(queryParams),
          body: parseJSON(body),
          headers: parseJSON(extraHeaders),
        });
      }
      setResult({ ...res, _ts: Date.now() });
      if (!res.mapped || Object.keys(res.mapped).length === 0) {
        setShowRaw(true);
      } else {
        setShowRaw(false);
      }
    } catch (err: any) {
      setResult({
        _error: err.response?.data?.message ?? err.message,
        _ts: Date.now(),
      });
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied");
  };

  const selectedProfile = profiles?.find((p) => p.id === profileId);
  const selectedEndpoint = endpoints?.find((e) => e.id === endpointId);

  const getCurrentMethod = () => {
    if (mode === "raw") return method;
    if (mode === "endpoint" && selectedEndpoint) return selectedEndpoint.method ?? "GET";
    if (mode === "profile" && selectedProfile) return selectedProfile.externalSource?.method || "GET";
    return "GET";
  };

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-gray-50 overflow-hidden">
      {/* Left sidebar */}
      <div className="w-full lg:w-96 flex-shrink-0 flex flex-col gap-4 p-4 lg:p-6 max-h-screen overflow-y-auto">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Proxy Tester</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Test your mapped proxy calls live
          </p>
        </div>

        {/* Mode toggle */}
        <div className="card p-1 flex gap-1">
          {(["profile", "endpoint", "raw"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={clsx(
                "flex-1 py-1.5 text-sm rounded-lg transition-all font-medium capitalize",
                mode === m
                  ? "bg-blue-600 text-white"
                  : "text-slate-500 hover:text-slate-700",
              )}
            >
              {m === "profile"
                ? "Profile"
                : m === "endpoint"
                  ? "Gateway Endpoint"
                  : "Raw Conn"}
            </button>
          ))}
        </div>

        {/* Request config */}
        <div className="card p-4 space-y-3 flex-1 flex flex-col  overflow-y-scroll">
          <button
            className="flex items-center gap-2 text-sm font-medium text-slate-700 w-full lg:hidden mb-2"
            onClick={() => setShowRequest(!showRequest)}
          >
            {showRequest ? (
              <ChevronDown size={15} />
            ) : (
              <ChevronRight size={15} />
            )}
            Request
          </button>

          {showRequest && (
            <div className="space-y-3 flex-1">
              {mode === "profile" ? (
                <>
                  <div>
                    <label className="label">Mapping Profile</label>
                    <select
                      className="select"
                      value={profileId}
                      onChange={(e) => setProfileId(e.target.value)}
                    >
                      <option value="">Select profile</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedProfile && (
                    <div className="bg-slate-50 rounded-lg p-2.5 text-xs space-y-1">
                      <div className="flex justify-between text-slate-500">
                        <span>My source</span>
                        <span className="text-teal-600 font-medium">
                          {selectedProfile.mySource?.name ?? "—"}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-500">
                        <span>External</span>
                        <span className="text-blue-600 font-medium">
                          {selectedProfile.externalSource?.name ?? "—"}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-500">
                        <span>Field mappings</span>
                        <span className="font-medium">
                          {selectedProfile.fieldMappings?.length ?? 0}
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="skipMap"
                      checked={skipMapping}
                      onChange={(e) => setSkipMapping(e.target.checked)}
                    />
                    <label htmlFor="skipMap" className="text-xs text-slate-600">
                      Skip mapping (return raw)
                    </label>
                  </div>
                </>
              ) : mode === "endpoint" ? (
                <>
                  <div>
                    <label className="label">Gateway Endpoint</label>
                    <select
                      className="select"
                      value={endpointId}
                      onChange={(e) => setEndpointId(e.target.value)}
                    >
                      <option value="">Select endpoint</option>
                      {endpoints.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          {ep.name} ({ep.method} /{ep.internalPath} →{" "}
                          {ep.externalPath})
                        </option>
                      ))}
                    </select>
                  </div>
                  
                  {/* Path for gateway endpoints with params */}
                  {selectedEndpoint && selectedEndpoint.pathParams && (
                    <div>
                      <label className="label">Test Path <span className="text-slate-400">(replace :params)</span></label>
                      <input
                        className="input font-mono text-xs"
                        placeholder={`/${selectedEndpoint.internalPath.replace(/:[^\/]+/g, 'TEST')}`}
                        value={path}
                        onChange={(e) => setPath(e.target.value)}
                      />
                      <p className="text-xs text-slate-400 mt-1 font-mono">
                        Use: /{selectedEndpoint.internalPath.replace(/:[^\/]+/g, '123')}
                      </p>
                    </div>
                  )}
                  {selectedEndpoint && (
                    <div className="bg-slate-50 rounded-lg p-2.5 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Connection:</span>
                        <span className="font-medium">
                          {selectedEndpoint.connection?.name}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Internal:</span>
                        <span className="font-mono text-blue-600">
                          /{selectedEndpoint.internalPath}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Path Params:</span>
                        <span className="font-mono text-purple-600">
                          {Array.isArray(selectedEndpoint.pathParams) 
                            ? selectedEndpoint.pathParams.join(', ') 
                            : selectedEndpoint.pathParams || 'none'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Method:</span>
                        <span className="font-medium">{selectedEndpoint.method ?? "GET"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">External:</span>
                        <span className="font-mono">
                          {selectedEndpoint.externalPath}
                        </span>
                      </div>
                    </div>
                  )}
                  {selectedEndpoint && (
                    <div className="bg-slate-50 rounded-lg p-2.5 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Connection:</span>
                        <span className="font-medium">
                          {selectedEndpoint.connection?.name}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Internal:</span>
                        <span className="font-mono">
                          {selectedEndpoint.internalPath}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Method:</span>
                        <span className="font-medium">{selectedEndpoint.method ?? "GET"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Internal:</span>
                        <span className="font-mono">
                          {selectedEndpoint.internalPath}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">External:</span>
                        <span className="font-mono">
                          {selectedEndpoint.externalPath}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <label className="label">Raw Connection</label>
                    <select
                      className="select"
                      value={connectionId}
                      onChange={(e) => setConnectionId(e.target.value)}
                    >
                      <option value="">Select connection</option>
                      {(connections ?? []).map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <div className="w-24 flex-shrink-0">
                      <label className="label">Method</label>
                      <select
                        className="select"
                        value={method}
                        onChange={(e) => setMethod(e.target.value)}
                      >
                        {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1">
                      <label className="label">Path</label>
                      <input
                        className="input font-mono text-xs"
                        placeholder="/api/visitors"
                        value={path}
                        onChange={(e) => setPath(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="label">Query params (JSON)</label>
                <textarea
                  className="input font-mono text-xs h-20 lg:h-16 resize-none"
                  value={queryParams}
                  onChange={(e) => setQueryParams(e.target.value)}
                />
              </div>

{['POST', 'PUT', 'PATCH'].includes(getCurrentMethod()) && (
                <div>
                  <label className="label flex justify-between items-center">
                    <span>Request body (JSON)</span>
                    <div className="flex gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={generateHeuristicBody}
                        className="btn btn-xs bg-blue-50 hover:bg-blue-100 text-xs h-6 px-2"
                        title="Quick heuristic sample"
                      >
                        Quick
                      </button>
                      {mode === 'endpoint' && endpointId && (
                        <>
                          <button
                            type="button"
                            onClick={fetchSchemaAndGenerate}
                            disabled={schemaLoading}
                            className="btn btn-xs bg-indigo-50 hover:bg-indigo-100 text-xs h-6 px-2 text-indigo-700 border-indigo-200"
                            title="Generate schema template from endpoint"
                          >
                            {schemaLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Schema'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!selectedEndpoint?.requestSchema) {
                                toast.error('No request schema - generate first');
                                return;
                              }
                              try {
                                await gatewayApi.update(endpointId, { 
                                  requestSchema: selectedEndpoint.requestSchema 
                                });
                                toast.success('✅ Request schema saved to endpoint');
                              } catch {
                                toast.error('Save failed');
                              }
                            }}
                            className="btn btn-xs bg-teal-50 hover:bg-teal-100 text-xs h-6 px-2 text-teal-700"
                            title="Save current request schema to endpoint"
                          >
                            Save Schema
                          </button>
                        </>
                      )}
                    </div>
                  </label>
                  <textarea
                    className="input font-mono text-xs h-24 lg:h-20 resize-none"
                    placeholder='{"key": "value"}'
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </div>
              )}

              <div>
                <label className="label">Extra headers (JSON)</label>
                <textarea
                  className="input font-mono text-xs h-20 lg:h-14 resize-none"
                  value={extraHeaders}
                  onChange={(e) => setExtraHeaders(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>

        <button
          className="btn btn-primary w-full justify-center py-2.5 mt-auto"
          onClick={execute}
          disabled={loading}
        >
          {loading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Play size={16} />
          )}
          {loading ? "Executing…" : "Send Request"}
        </button>
      </div>

      {/* Right response area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden lg:border-l border-slate-200">
        {!result ? (
          <div className="flex-1 flex items-center justify-center border border-dashed border-slate-200 rounded-2xl p-8 lg:p-12">
            <div className="text-center">
              <Terminal size={36} className="text-slate-200 mx-auto mb-3" />
              <p className="text-slate-400 text-sm lg:text-base">
                Send a request to see the response
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-3 overflow-hidden card">
            {/* Status bar */}
            {!result._error && result.externalStatus !== undefined && (
              <div className="card p-3 flex items-center gap-4">
                <div
                  className={clsx(
                    "flex items-center gap-2 text-sm font-medium",
                    result.externalStatus < 400
                      ? "text-green-600"
                      : "text-red-600",
                  )}
                >
                  {result.externalStatus < 400 ? (
                    <CheckCircle size={16} />
                  ) : (
                    <XCircle size={16} />
                  )}
                  {result.externalStatus}
                </div>
              </div>
            )}

            {result._error && (
              <div className="card p-3 flex items-center gap-2 border-red-200 bg-red-50">
                <XCircle size={16} className="text-red-500 flex-shrink-0" />
                <p className="text-sm text-red-700">{result._error}</p>
              </div>
            )}

            {/* Response */}
            {!result._error && (result.mapped || result.raw || result.data) && (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex items-center gap-1 p-2 border-b border-slate-100">
                  <button
                    className="btn btn-ghost text-xs py-1 px-2 ml-auto"
                    onClick={() =>
                      copyToClipboard(
                        JSON.stringify(
                          showRaw ? (result.raw ?? result.data) : result.mapped,
                          null,
                          2,
                        ),
                      )
                    }
                  >
                    <Copy size={12} /> Copy
                  </button>
                </div>
                <div className="flex-1 overflow-auto p-3 lg:p-4">
                  <pre className="text-xs lg:text-sm font-mono text-slate-700 leading-relaxed whitespace-pre-wrap break-all">
                    {JSON.stringify(
                      showRaw ? (result.raw ?? result.data) : result.mapped,
                      null,
                      2,
                    )}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
