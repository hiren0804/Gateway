import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Loader2, Trash2, Edit2, Search, RefreshCw, ChevronDown, ChevronRight, Code, Database, Play } from 'lucide-react';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import { sourcesApi, connectionsApi, Source, HttpMethod, Connection } from '../api';
import Modal from '../components/Modal';
import { SchemaField, SourceExtended } from '../types/schema';

declare module '../api' {
  interface Source extends SourceExtended { }
}

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

const EMPTY: Partial<Source> = {
  name: '', path: '', method: 'GET' as HttpMethod, isMiddleware: false,
};

export default function SourcesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Source | null>(null);
  const [form, setForm] = useState<Partial<Source>>(EMPTY);
  const [introspecting, setIntrospecting] = useState<string | null>(null);
  const [schemaOpen, setSchemaOpen] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterConn, setFilterConn] = useState('');

  const { data: sources = [], isLoading } = useQuery({ queryKey: ['sources'], queryFn: () => sourcesApi.list() });
  const { data: connections = [] as Connection[] } = useQuery({ queryKey: ['connections'], queryFn: () => connectionsApi.list() as Promise<Connection[]> });

  const createMut = useMutation({
    mutationFn: sourcesApi.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sources'] }); toast.success('Source created'); closeModal(); },
    onError: () => toast.error('Failed to create source'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: any) => sourcesApi.update(id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sources'] }); toast.success('Updated'); closeModal(); },
  });

  const deleteMut = useMutation({
    mutationFn: sourcesApi.delete,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sources'] }); toast.success('Deleted'); },
  });

  const openCreate = () => { setEditing(null); setForm(EMPTY); setOpen(true); };
  const openEdit = (s: Source) => { setEditing(s); setForm(s); setOpen(true); };
  const closeModal = () => { setOpen(false); setEditing(null); setForm(EMPTY); };

  const selectedConnection = connections.find(c => c.id === form.connectionId);
  const isDbConnection = selectedConnection?.type === 'database';

  const tryParse = (s?: string) => {
    try { return s ? JSON.parse(s) : {}; } catch { return {}; }
  };

  const authFields: Record<string, JSX.Element | null> = {
    'none': null,
    'bearer': (
      <div>
        <label className="label opacity-70">Bearer Token (from connection)</label>
        <input className="input bg-slate-50" value={tryParse(selectedConnection?.authConfig)?.token ?? ''} readOnly />
      </div>
    ),
    'api_key': (
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label opacity-70">Header (from connection)</label>
          <input className="input bg-slate-50" value={tryParse(selectedConnection?.authConfig)?.headerName ?? ''} readOnly />
        </div>
        <div>
          <label className="label opacity-70">Key (from connection)</label>
          <input className="input bg-slate-50" value={tryParse(selectedConnection?.authConfig)?.key ?? ''} readOnly />
        </div>
      </div>
    ),
    'basic': (
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label opacity-70">Username (from connection)</label>
          <input className="input bg-slate-50" value={tryParse(selectedConnection?.authConfig)?.username ?? ''} readOnly />
        </div>
        <div>
          <label className="label opacity-70">Password (from connection)</label>
          <input type="password" className="input bg-slate-50" value="***" readOnly />
        </div>
      </div>
    ),
    'oauth2': (
      <div>
        <label className="label opacity-70">Token (from connection)</label>
        <input className="input bg-slate-50" value={(tryParse(selectedConnection?.authConfig)?.token ?? '')?.substring(0, 20) + '...'} readOnly />
      </div>
    ),
  } as const;

  const showAuthSection = !!selectedConnection && selectedConnection.authType && selectedConnection.authType !== 'none';
  const { data: tables = [] } = useQuery({
    queryKey: ['tables', form.connectionId],
    queryFn: () => sourcesApi.getTables(form.connectionId!),
    enabled: !!form.connectionId && isDbConnection,
  });
  console.log(tables);


  const handleSubmit = () => {
    if (!form.name?.trim()) return toast.error('Name required');
    if (!form.connectionId) return toast.error('Connection required');
    if (isDbConnection && !form.dbQuery?.trim()) return toast.error('DB Query required');
    if (!isDbConnection && !form.path?.trim()) return toast.error('Path required');
    if (editing) updateMut.mutate({ id: editing.id, data: form });
    else createMut.mutate(form);
  };

  const handleIntrospect = async (s: Source) => {
    setIntrospecting(s.id);
    try {
      const result = await sourcesApi.introspect(s.id);
      qc.invalidateQueries({ queryKey: ['sources'] });
      setSchemaOpen(s.id);
      toast.success(`Detected ${result.schema.length} fields`);
    } catch (err: any) {
      toast.error(err.response?.data?.message ?? 'Introspection failed');
    } finally { setIntrospecting(null); }
  };

  const filtered = sources.filter(s => {
    if (search && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterConn && s.connectionId !== filterConn) return false;
    return true;
  });

  // Extend Source interface for dbQuery (fix TS)
  interface SourceWithQuery extends Source {
    dbQuery?: string;
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Sources</h1>
          <p className="text-sm text-slate-500 mt-0.5">API endpoints and queries within your connections</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={15} /> New Source</button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-5">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-8" placeholder="Search sources..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="select max-w-[200px]" value={filterConn} onChange={e => setFilterConn(e.target.value)}>
          <option value="">All connections</option>
          {connections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40"><Loader2 className="animate-spin text-slate-400" size={20} /></div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <Code size={32} className="text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500">No sources yet</p>
          <button className="btn btn-primary mt-4 mx-auto" onClick={openCreate}><Plus size={15} /> New Source</button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(src => {
            const schema: SchemaField[] = src.responseSchema ? JSON.parse(src.responseSchema) : [];
            const isSchemaOpen = schemaOpen === src.id;
            const connType = src.connection?.type;
            const icon = connType === 'database' ? Database : Code;
            const label = connType === 'database' ? 'DB' : src.method;
            return (
              <div key={src.id} className="card">
                <div className="flex items-center gap-3 p-4">
                  <span className={clsx('badge text-[11px] font-mono font-semibold p-1.5 rounded-lg',
                    connType === 'database' ? 'bg-gradient-to-r from-blue-500 to-indigo-600 text-white shadow-lg' : `method-${src.method}`)}>
                    {connType === 'database' ? <Database size={12} /> : label}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{src.name}</p>
                      {src.isMiddleware && <span className="badge badge-purple text-[10px]">middleware</span>}
                    </div>
                    <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">
                      {connType === 'database' ? src.dbQuery?.substring(0, 50) + '...' : `${src.connection?.baseUrl || ''}${src.path}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {schema.length > 0 && (
                      <button className="btn btn-ghost text-xs py-1 px-2"
                        onClick={() => setSchemaOpen(isSchemaOpen ? null : src.id)}>
                        <Code size={12} /> {schema.length} fields
                        {isSchemaOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      </button>
                    )}
                    <button className="btn btn-ghost text-xs py-1 px-2" onClick={() => handleIntrospect(src)}
                      disabled={introspecting === src.id}>
                      {introspecting === src.id
                        ? <Loader2 size={12} className="animate-spin" />
                        : <RefreshCw size={12} />}
                      Introspect
                    </button>
                    <button className="btn btn-ghost text-xs py-1 px-2" onClick={() => openEdit(src)}>
                      <Edit2 size={12} />
                    </button>
                    <button className="btn btn-danger text-xs py-1 px-2"
                      onClick={() => { if (confirm('Delete source?')) deleteMut.mutate(src.id); }}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Schema panel */}
                {isSchemaOpen && schema.length > 0 && (
                  <div className="border-t border-slate-100 px-4 py-3 bg-slate-50">
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2">Detected Schema</p>
                    <div className="flex flex-wrap gap-1.5">
                      {schema.map((f: SchemaField) => (
                        <span key={f.key} className="field-chip field-chip-ext">
                          {f.key}
                          <span className="text-[9px] opacity-60 ml-1">{f.type}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={closeModal} title={editing ? 'Edit Source' : 'New Source'} size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="label">Name *</label>
              <input className="input" placeholder="Users Query / Visitors Endpoint" value={form.name ?? ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div>
              <label className="label">Connection *</label>
              <select className="select" value={form.connectionId ?? ''} onChange={e => {
                const connId = e.target.value;
                setForm(f => ({ ...f, connectionId: connId, path: '', dbQuery: '', method: 'GET' as HttpMethod }));
              }}>
                <option value="">Select connection</option>
                {connections.map((c: Connection) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type.replace('_', ' ')})
                  </option>
                ))}
              </select>
            </div>
            {!isDbConnection && (
              <div>
                <label className="label">HTTP Method</label>
                <select className="select" value={form.method || 'GET'} onChange={e => setForm(f => ({ ...f, method: e.target.value as HttpMethod }))}>
                  {METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            )}
            {!isDbConnection ? (
              <div className="col-span-2">
                <label className="label">Path</label>
                <input className="input font-mono text-sm" placeholder="/api/visitors" value={form.path ?? ''} onChange={e => setForm(f => ({ ...f, path: e.target.value }))} />
              </div>
            ) : (
              <div className="col-span-2">
                <label className="label flex items-center gap-2">
                  <Database size={14} className="text-blue-500" />
                  DB Query *
                </label>
                <select className="select mb-3" value="" onChange={e => {
                  const table = e.target.value;
                  if (table) {
                    setForm(f => ({ ...f, dbQuery: `SELECT * FROM \`${table}\` WHERE 1=1`, dbDriver: selectedConnection?.dbDriver }));
                  }
                }}>
                  <option value="">Select table to auto-generate query</option>
                  {tables.map(table => <option key={table} value={table}>{table}</option>)}
                </select>
                <textarea className="input font-mono text-sm resize-vertical h-24"
                  placeholder="SELECT * FROM users WHERE status = :status ORDER BY created_at DESC"
                  value={form.dbQuery ?? ''} onChange={e => setForm(f => ({ ...f, dbDriver: selectedConnection?.dbDriver, dbQuery: e.target.value }))} />
                <p className="text-xs text-slate-500 mt-1">Use <code className="bg-slate-100 px-1 rounded font-mono text-[11px]">:</code> for named params (e.g. <code>:status</code>)</p>
              </div>
            )}
            {isDbConnection && selectedConnection && (
              <div className="col-span-2">
                <label className="label">DB Driver</label>
                <input className="input bg-slate-50" value={form.dbDriver || selectedConnection.dbDriver || ''} disabled />
                <p className="text-xs text-slate-500 mt-1">Inherited from connection</p>
              </div>
            )}
          </div>

          {!isDbConnection && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Extra Headers (JSON)</label>
                <textarea className="input font-mono text-xs" rows={3} placeholder='{"X-Custom": "value"}'
                  value={form.headers ?? ''} onChange={e => setForm(f => ({ ...f, headers: e.target.value }))} />
              </div>
              <div>
                <label className="label">Default Query Params (JSON)</label>
                <textarea className="input font-mono text-xs" rows={3} placeholder='{"page": 1, "limit": 100}'
                  value={form.queryParams ?? ''} onChange={e => setForm(f => ({ ...f, queryParams: e.target.value }))} />
              </div>
            </div>
          )}

          {!isDbConnection && ['POST', 'PUT', 'PATCH'].includes(form.method ?? '') && (
            <div>
              <label className="label">Body Template (JSON)</label>
              <textarea className="input font-mono text-xs" rows={4} placeholder='{"key": "value"}'
                value={form.bodyTemplate ?? ''} onChange={e => setForm(f => ({ ...f, bodyTemplate: e.target.value }))} />
            </div>
          )}

          <div>
            <label className="label">Description</label>
            <input className="input" value={form.description ?? ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>

          <div className="flex items-center gap-2">
            <input type="checkbox" id="mw" checked={form.isMiddleware ?? false} onChange={e => setForm(f => ({ ...f, isMiddleware: e.target.checked }))} />
            <label htmlFor="mw" className="text-sm text-slate-700">This is my middleware API (keep its field names intact)</label>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-slate-100">
          <button className="btn btn-secondary" onClick={closeModal}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={createMut.isPending || updateMut.isPending}>
            {(createMut.isPending || updateMut.isPending) && <Loader2 size={14} className="animate-spin" />}
            {editing ? 'Save Changes' : 'Create Source'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

