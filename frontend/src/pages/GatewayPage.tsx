import { useState, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Loader2, Trash2, Edit2, Share, Code, RefreshCw,
  ChevronDown, ChevronRight, Search, Zap, Database, Clock,
  Play, Wand2, CheckCircle, XCircle, ArrowRight, Copy,
} from "lucide-react";
import toast from "react-hot-toast";
import clsx from "clsx";
import { connectionsApi, gatewayApi, Endpoint, Connection, sourcesApi, api } from "../api";
import Modal from "../components/Modal";
import type { HttpMethod } from "../api";

const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

const EMPTY: Partial<Endpoint> = {
  name: "", internalPath: "", externalPath: "",
  method: "GET" as HttpMethod, mode: "sync",
};

// ── Inline DB-aware Schema Compare & Map ─────────────────────────────────────
interface MappingRow { myField: string; sourceField: string; transform: string; }

interface SchemaMapPanelProps {
  endpoint: Partial<Endpoint>;
  connection: Connection | undefined;
  fieldId: "requestSchema" | "responseSchema";
  currentSchema: string;
  onApply: (schema: string) => void;
}

function SchemaMapPanel({ endpoint, connection, fieldId, currentSchema, onApply }: SchemaMapPanelProps) {
  const isDb = connection?.type === "database";
  const [introspecting, setIntrospecting] = useState(false);
  const [autoMapping, setAutoMapping] = useState(false);
  const [sourceSchema, setSourceSchema] = useState<Array<{ key: string; type: string }>>([]);
  const [mappingRows, setMappingRows] = useState<MappingRow[]>([]);
  const [previewSchema, setPreviewSchema] = useState<any>(null);
  const [introspectDone, setIntrospectDone] = useState(false);
  const [sampleData, setSampleData] = useState<any>(null);

  // Parse current schema to get target fields
  const getTargetFields = (): string[] => {
    if (!currentSchema?.trim()) return [];
    try {
      const parsed = JSON.parse(currentSchema);
      if (Array.isArray(parsed)) return parsed.map((f: any) => f.key ?? f.myField ?? f).filter(Boolean);
      if (parsed?.properties) return Object.keys(parsed.properties);
      return [];
    } catch { return []; }
  };

  const runIntrospect = async () => {
    if (!connection) return toast.error("Select a connection first");
    setIntrospecting(true);
    try {
      const payload: any = { connectionId: connection.id };
      if (isDb) {
        if (!endpoint.databaseQuery?.trim()) return toast.error("Enter a DB query first");
        payload.databaseQuery = endpoint.databaseQuery;
        payload.queryParams = {};
      } else {
        if (!endpoint.externalPath?.trim()) return toast.error("Enter external path first");
        payload.externalPath = endpoint.externalPath;
        payload.method = endpoint.method ?? "GET";
      }
      const result = await api.post("/gateway/endpoints/introspect", payload).then(r => r.data.data);
      console.log("auto run",result);
      
      setSourceSchema(result.schema ?? []);
      setSampleData(result.sample);
      setIntrospectDone(true);
      toast.success(`${result.info ?? `${result.schema?.length} fields detected`}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Introspect failed");
    } finally {
      setIntrospecting(false);
    }
  };

  const runAutoMap = () => {
    const targets = getTargetFields();
    const normalize = (s: string) => s.toLowerCase().replace(/[_\-.\s]/g, "");
    const fuzzyScore = (a: string, b: string) => {
      const na = normalize(a), nb = normalize(b);
      if (na === nb) return 1;
      if (na.includes(nb) || nb.includes(na)) return 0.8;
      let common = 0;
      for (let i = 0; i < Math.min(na.length, nb.length); i++) {
        if (na[i] !== nb[i]) break; common++;
      }
      return common / Math.max(na.length, nb.length);
    };
    const srcKeys = sourceSchema.map(f => f.key);
    // Use target fields if set, otherwise identity-map source fields
    const workTargets = targets.length > 0 ? targets : srcKeys;
    const rows: MappingRow[] = workTargets.map(target => {
      let best = target; let bestScore = 0;
      for (const src of srcKeys) {
        const s = fuzzyScore(target, src);
        if (s > bestScore) { bestScore = s; best = src; }
      }
      return { myField: target, sourceField: bestScore >= 0.5 ? best : "", transform: "rename" };
    });
    setMappingRows(rows);
    buildPreview(rows);
    toast.success(`Auto-mapped ${rows.filter(r => r.sourceField).length}/${rows.length} fields`);
  };

  const buildPreview = (rows: MappingRow[]) => {
    const properties: Record<string, any> = {};
    for (const r of rows) {
      if (r.myField && r.sourceField) {
        properties[r.myField] = { source: r.sourceField };
      }
    }
    setPreviewSchema(Object.keys(properties).length ? { properties } : null);
  };

  const updateRow = (i: number, patch: Partial<MappingRow>) => {
    const next = mappingRows.map((r, idx) => idx === i ? { ...r, ...patch } : r);
    setMappingRows(next);
    buildPreview(next);
  };

  const addRow = () => {
    const next = [...mappingRows, { myField: "", sourceField: "", transform: "rename" }];
    setMappingRows(next);
    buildPreview(next);
  };

  const removeRow = (i: number) => {
    const next = mappingRows.filter((_, idx) => idx !== i);
    setMappingRows(next);
    buildPreview(next);
  };

  const handleApply = () => {
    if (!previewSchema) return toast.error("No mappings to apply");
    onApply(JSON.stringify(previewSchema, null, 2));
    toast.success("Schema applied!");
  };

  return (
    <div className="space-y-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <ArrowRight size={14} className="text-blue-500" />
          {fieldId === "responseSchema" ? "Response" : "Request"} Schema Mapper
          {isDb && <span className="text-[10px] px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-full border border-blue-200 font-semibold flex items-center gap-1"><Database size={9} />DB Mode</span>}
        </h4>
        <button
          className="btn btn-ghost text-xs py-1 px-3 flex items-center gap-1.5"
          onClick={runIntrospect}
          disabled={introspecting}
        >
          {introspecting ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
          {isDb ? "Run Query & Detect Fields" : "Fetch & Detect Fields"}
        </button>
      </div>

      {introspectDone && (
        <>
          {/* Source schema chips */}
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              {isDb ? "DB Column" : "API"} Fields ({sourceSchema.length})
            </p>
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
              {sourceSchema.map(f => (
                <span key={f.key} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 bg-white border border-blue-200 text-blue-700 rounded-full font-mono">
                  {f.key}
                  <span className="text-[9px] opacity-50">{f.type}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Sample data */}
          {sampleData && (
            <details className="text-xs">
              <summary className="cursor-pointer text-slate-500 font-medium">Sample data</summary>
              <pre className="mt-2 p-2 bg-slate-900 text-emerald-400 rounded-lg text-[11px] overflow-auto max-h-32 font-mono">
                {JSON.stringify(Array.isArray(sampleData) ? sampleData[0] : sampleData, null, 2)}
              </pre>
            </details>
          )}

          {/* Auto-map button */}
          <button
            className="btn btn-primary text-xs py-1.5 w-full flex items-center justify-center gap-2"
            onClick={runAutoMap}
          >
            <Wand2 size={13} /> Auto-Map Fields (Fuzzy Match)
          </button>
        </>
      )}

      {/* Mapping rows */}
      {mappingRows.length > 0 && (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_20px_1fr_32px] gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1">
            <span>Your Field (target)</span><span /><span>Source Field</span><span />
          </div>
          {mappingRows.map((row, i) => (
            <div key={i} className="grid grid-cols-[1fr_20px_1fr_32px] gap-2 items-center">
              <input
                className="input text-xs font-mono py-1"
                value={row.myField}
                onChange={e => updateRow(i, { myField: e.target.value })}
                placeholder="output_field"
              />
              <ArrowRight size={14} className="text-slate-300 mx-auto" />
              <select
                className="select text-xs py-1 font-mono"
                value={row.sourceField}
                onChange={e => updateRow(i, { sourceField: e.target.value })}
              >
                <option value="">— unmapped —</option>
                {sourceSchema.map(f => (
                  <option key={f.key} value={f.key}>{f.key}</option>
                ))}
              </select>
              <button className="btn btn-ghost p-1 text-red-400 hover:text-red-600" onClick={() => removeRow(i)}>
                <XCircle size={14} />
              </button>
            </div>
          ))}
          <button className="btn btn-ghost text-xs py-1 w-full" onClick={addRow}>
            <Plus size={12} /> Add Row
          </button>
        </div>
      )}

      {/* Preview + Apply */}
      {previewSchema && (
        <div className="space-y-2">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Generated Schema</p>
          <pre className="text-[11px] bg-slate-900 text-emerald-400 rounded-lg p-3 overflow-auto max-h-40 font-mono">
            {JSON.stringify(previewSchema, null, 2)}
          </pre>
          <button className="btn btn-primary text-xs py-1.5 w-full flex items-center justify-center gap-2" onClick={handleApply}>
            <CheckCircle size={13} /> Apply Schema to Endpoint
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main GatewayPage ──────────────────────────────────────────────────────────
export default function GatewayPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Endpoint | null>(null);
  const [form, setForm] = useState<Partial<Endpoint>>(EMPTY);
  const [schemaOpen, setSchemaOpen] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterConn, setFilterConn] = useState("");
  const [activeSchemaPanel, setActiveSchemaPanel] = useState<"requestSchema" | "responseSchema" | null>(null);

  const { data: endpoints = [], isLoading } = useQuery({
    queryKey: ["endpoints"],
    queryFn: () => gatewayApi.list(),
  });
  const { data: connections = [] } = useQuery({
    queryKey: ["connections"],
    queryFn: connectionsApi.list,
  });
  console.log(connections);

  const selectedConnection = connections.find((c: Connection) => c.id === form.connectionId);
  const isDbConnection = selectedConnection?.type === "database";

  const { data: tables = [] } = useQuery({
    queryKey: ["tables", form.connectionId],
    queryFn: () => sourcesApi.getTables(form.connectionId!),
    enabled: !!form.connectionId && isDbConnection,
  });

  const createMut = useMutation({
    mutationFn: gatewayApi.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["endpoints"] }); toast.success("Endpoint created"); closeModal(); },
    onError: (err: any) => toast.error(err.response?.data?.message || "Failed to create endpoint"),
  });
  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Endpoint> }) => gatewayApi.update(id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["endpoints"] }); toast.success("Endpoint updated"); closeModal(); },
    onError: (err: any) => toast.error(err.response?.data?.message || "Failed to update"),
  });
  const deleteMut = useMutation({
    mutationFn: gatewayApi.delete,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["endpoints"] }); toast.success("Deleted"); },
  });

  const openCreate = () => { setEditing(null); setForm(EMPTY); setActiveSchemaPanel(null); setOpen(true); };
  const openEdit = (ep: Endpoint) => { setEditing(ep); setForm(ep); setActiveSchemaPanel(null); setOpen(true); };
  const closeModal = () => { setOpen(false); setEditing(null); setForm(EMPTY); setActiveSchemaPanel(null); };

  const handleSubmit = () => {
    if (!form.name?.trim()) return toast.error("Name required");
    if (!form.connectionId) return toast.error("Connection required");
    if (!form.internalPath?.trim()) return toast.error("Internal path required");
    if (isDbConnection) {
      if (!form.databaseQuery?.trim()) return toast.error("DB Query required");
    } else {
      if (!form.externalPath?.trim()) return toast.error("External path required");
    }
    const payload = { ...form };
    if (isDbConnection) {
      // Ensure externalPath is set to something for DB (not used but entity may require)
      payload.externalPath = payload.externalPath || form.internalPath;
    }
    if (editing) {
      updateMut.mutate({ id: editing.id, data: payload });
    } else {
      createMut.mutate(payload as any);
    }
  };

  const filtered = endpoints?.filter((ep) => {
    if (search && !ep.name.toLowerCase().includes(search.toLowerCase()) && !ep.internalPath.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterConn && ep.connectionId !== filterConn) return false;
    return true;
  });

  const parseSchema = (v?: string): any[] => {
    if (!v) return [];
    try { const p = JSON.parse(v); return Array.isArray(p) ? p : Object.keys(p?.properties ?? p ?? {}); } catch { return []; }
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <Zap size={20} className="text-blue-600" /> Gateway Endpoints
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">Custom API routes — REST or Database — with schema mapping</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={15} /> New Endpoint</button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-5">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-8" placeholder="Search endpoints…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="select max-w-[200px]" value={filterConn} onChange={e => setFilterConn(e.target.value)}>
          <option value="">All connections</option>
          {connections.map((c: Connection) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40"><Loader2 className="animate-spin text-slate-400" size={20} /></div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <Share size={32} className="text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500">No gateway endpoints configured</p>
          <button className="btn btn-primary mt-4 mx-auto" onClick={openCreate}><Plus size={15} /> Create First Endpoint</button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(ep => {
            const reqFields = parseSchema(ep.requestSchema);
            const resFields = parseSchema(ep.responseSchema);
            const isSchemaOpen = schemaOpen === ep.id;
            const conn = connections.find((c: Connection) => c.id === ep.connectionId);
            const isDb = conn?.type === "database";
            const pathParams = Array.isArray(ep.pathParams) ? ep.pathParams.join(', ') : ep.pathParams;
            const displayUrl = isDb ? `db://${conn?.name ?? ep.connectionId}` : `${conn?.baseUrl ?? ""}${ep.externalPath ?? ""}` + (pathParams ? ` [:${pathParams}]` : ''); 

            return (
              <div key={ep.id} className="card">
                <div className="flex items-start gap-3 p-4">
                  {isDb ? (
                    <span className="badge text-[11px] font-mono font-semibold mt-0.5 bg-blue-100 text-blue-700 border-blue-200">SQL</span>
                  ) : (
                    <span className={clsx("badge text-[11px] font-mono font-semibold mt-0.5", `method-${(ep.method ?? "get").toLowerCase()}`)}>
                      {ep.method}
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-slate-900">{ep.name}</p>
                      <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full font-mono">/{ep.internalPath}</span>
                      {isDb && <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-200"><Database size={9} />DB</span>}
                      {ep.mode === "async" && <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-600 border border-violet-200"><Clock size={9} />Async</span>}
                    </div>
                    <p className="text-xs text-slate-400 font-mono mt-1 truncate max-w-md">→ {displayUrl}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{conn?.name ?? "Unknown connection"}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {(reqFields.length > 0 || resFields.length > 0) && (
                      <button className="btn btn-ghost text-xs py-1 px-2" onClick={() => setSchemaOpen(isSchemaOpen ? null : ep.id)}>
                        <Code size={12} /> Schema ({reqFields.length + resFields.length})
                        {isSchemaOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      </button>
                    )}
                    <button className="btn btn-ghost text-xs py-1 px-2" onClick={() => openEdit(ep)}><Edit2 size={12} /></button>
                    <button className="btn btn-danger text-xs py-1 px-2" onClick={() => { if (confirm("Delete?")) deleteMut.mutate(ep.id); }}><Trash2 size={12} /></button>
                  </div>
                </div>

                {isSchemaOpen && (reqFields.length > 0 || resFields.length > 0) && (
                  <div className="border-t border-slate-100 p-4 bg-slate-50">
                    {reqFields.length > 0 && (
                      <div className="mb-3">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Request Schema</p>
                        <div className="flex flex-wrap gap-1">
                          {reqFields.slice(0, 12).map((f: any, i: number) => (
                            <span key={i} className="field-chip field-chip-ext text-[11px]">{typeof f === "string" ? f : f.key}</span>
                          ))}
                          {reqFields.length > 12 && <span className="field-chip text-[11px]">+{reqFields.length - 12} more</span>}
                        </div>
                      </div>
                    )}
                    {resFields.length > 0 && (
                      <div>
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Response Schema</p>
                        <div className="flex flex-wrap gap-1">
                          {resFields.slice(0, 12).map((f: any, i: number) => (
                            <span key={i} className="field-chip field-chip-ext text-[11px]">{typeof f === "string" ? f : f.key}</span>
                          ))}
                          {resFields.length > 12 && <span className="field-chip text-[11px]">+{resFields.length - 12} more</span>}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal open={open} onClose={closeModal} title={editing ? "Edit Endpoint" : "New Endpoint"} size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {/* Name */}
            <div className="col-span-2">
              <label className="label">Name *</label>
              <input className="input" placeholder="Get Customers" value={form.name ?? ""} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>

            {/* Connection */}
            <div>
              <label className="label">Connection *</label>
              <select className="select" value={form.connectionId ?? ""} onChange={e => setForm(f => ({ ...f, connectionId: e.target.value }))}>
                <option value="">Select connection</option>
                {connections.map((c: Connection) => (
                  <option key={c.id} value={c.id}>{c.name} {c.type === "database" ? "🗄️" : "🌐"}</option>
                ))}
              </select>
            </div>

            {/* Execution mode */}
            <div>
              <label className="label">Mode</label>
              <select className="select" value={form.mode ?? "sync"} onChange={e => setForm(f => ({ ...f, mode: e.target.value as any }))}>
                <option value="sync">Sync</option>
                <option value="async">Async (queue)</option>
              </select>
            </div>

            {/* HTTP Method (only for REST) */}
            {!isDbConnection && (
              <div>
                <label className="label">HTTP Method</label>
                <select className="select" value={form.method ?? "GET"} onChange={e => setForm(f => ({ ...f, method: e.target.value as HttpMethod }))}>
                  {METHODS.map(m => <option key={m}>{m}</option>)}
                </select>
              </div>
            )}

            {/* Internal path */}
            <div>
              <label className="label">Internal Path * <span className="text-slate-400 font-normal">(your exposed route, use :id for params)</span></label>
              <input className="input font-mono" placeholder="leave/:id/status" value={form.internalPath ?? ""} onChange={e => setForm(f => ({ ...f, internalPath: e.target.value }))} />
            </div>
            
            {/* Path Params */}
            <div>
              <label className="label">Path Params <span className="text-slate-400 font-normal">(comma separated, from internal path)</span></label>
              <input className="input font-mono text-xs" placeholder="id,status" value={form.pathParams ?? ""} onChange={e => setForm(f => ({ ...f, pathParams: e.target.value }))} />
              <p className="text-xs text-slate-400 mt-1 font-mono">e.g. `id` for `/leave/:id/status` → extracts id from URL</p>
            </div>

            {/* DB query */}
            {isDbConnection ? (
              <div className="col-span-2">
                <label className="label flex items-center gap-2"><Database size={14} className="text-blue-500" /> DB Query *</label>
                {tables.length > 0 && (
                  <select className="select mb-2" onChange={e => { if (e.target.value) setForm(f => ({ ...f, databaseQuery: `SELECT * FROM \`${e.target.value}\` LIMIT 50` })); }}>
                    <option value="">Quick-fill from table…</option>
                    {tables.map((t: string) => <option key={t} value={t}>{t}</option>)}
                  </select>
                )}
                <textarea
                  className="input font-mono text-sm resize-vertical h-24"
                  placeholder={"SELECT id, name, email FROM users WHERE status = :status"}
                  value={form.databaseQuery ?? ""}
                  onChange={e => setForm(f => ({ ...f, databaseQuery: e.target.value }))}
                />
                <p className="text-xs text-slate-400 mt-1">Use <code className="bg-slate-100 px-1 rounded">:param</code> for named params  e.g. <code>:id</code>, <code>:status</code></p>
              </div>
            ) : (
              <div className="col-span-2">
                <label className="label">External Path *</label>
                <input className="input font-mono" placeholder="/v1/customers" value={form.externalPath ?? ""} onChange={e => setForm(f => ({ ...f, externalPath: e.target.value }))} />
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="label">Description</label>
            <input className="input" value={form.description ?? ""} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>

          {/* Schema mapping accordion */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex">
              {(["responseSchema", "requestSchema"] as const).map(fid => (
                <button
                  key={fid}
                  className={clsx(
                    "flex-1 py-2.5 text-xs font-semibold border-b-2 transition-all flex items-center justify-center gap-1.5",
                    activeSchemaPanel === fid
                      ? "border-blue-500 text-blue-700 bg-blue-50"
                      : "border-transparent text-slate-500 hover:bg-slate-50"
                  )}
                  onClick={() => setActiveSchemaPanel(activeSchemaPanel === fid ? null : fid)}
                >
                  <Code size={12} />
                  {fid === "responseSchema" ? "Response" : "Request"} Schema
                  {form[fid] && <CheckCircle size={11} className="text-emerald-500" />}
                  {activeSchemaPanel === fid ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
              ))}
            </div>

            {activeSchemaPanel && (
              <div className="p-3 space-y-3">
                {/* Raw JSON editor */}
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Raw JSON (optional — use mapper below)</label>
                  <textarea
                    className="input font-mono text-xs resize-vertical h-20"
                    placeholder={activeSchemaPanel === "responseSchema"
                      ? '{"properties": {"id": {"source": "user_id"}, "name": {"source": "full_name"}}}'
                      : '[{"key": "userId", "type": "string"}]'}
                    value={form[activeSchemaPanel] ?? ""}
                    onChange={e => setForm(f => ({ ...f, [activeSchemaPanel]: e.target.value }))}
                  />
                </div>

                {/* Smart mapper panel */}
                {form.connectionId && (
                  <SchemaMapPanel
                    endpoint={form}
                    connection={selectedConnection}
                    fieldId={activeSchemaPanel}
                    currentSchema={form[activeSchemaPanel] ?? ""}
                    onApply={schema => setForm(f => ({ ...f, [activeSchemaPanel]: schema }))}
                  />
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-slate-100">
          <button className="btn btn-secondary" onClick={closeModal}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={createMut.isPending || updateMut.isPending}>
            {(createMut.isPending || updateMut.isPending) && <Loader2 size={14} className="animate-spin mr-1" />}
            {editing ? "Update Endpoint" : "Create Endpoint"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
