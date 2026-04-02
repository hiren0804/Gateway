import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Plug, Trash2, Edit2, TestTube, CheckCircle, XCircle, Loader2, Database, Globe, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import { connectionsApi, Connection, ConnectionType, AuthType } from '../api';
import Modal from '../components/Modal';
import clsx from 'clsx';

const TYPE_ICONS: Record<string, any> = {
  rest_api: Globe, graphql: Zap, database: Database,
  grpc: Plug, websocket: Plug,
};

const TYPE_COLORS: Record<string, string> = {
  rest_api: 'badge-green', graphql: 'badge-purple',
  database: 'badge-amber', grpc: 'badge-blue', websocket: 'badge-blue',
};

const EMPTY: Partial<Connection> = {
  name: '', type: 'rest_api', authType: 'none',
  baseUrl: '', isActive: true, color: '#3b82f6',
};

export default function ConnectionsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [form, setForm] = useState<Partial<Connection>>(EMPTY);
  const [testResults, setTestResults] = useState<Record<string, any>>({});
  const [testing, setTesting] = useState<string | null>(null);

  const { data: connections = [], isLoading } = useQuery({
    queryKey: ['connections'], queryFn: connectionsApi.list,
  });

  const createMutation = useMutation({
    mutationFn: connectionsApi.create,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['connections'] }); toast.success('Connection created'); closeModal(); },
    onError: () => toast.error('Failed to create connection'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: any) => connectionsApi.update(id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['connections'] }); toast.success('Connection updated'); closeModal(); },
    onError: () => toast.error('Failed to update'),
  });

  const deleteMutation = useMutation({
    mutationFn: connectionsApi.delete,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['connections'] }); toast.success('Deleted'); },
  });

  const openCreate = () => { setEditing(null); setForm(EMPTY); setOpen(true); };
  const openEdit = (c: Connection) => { setEditing(c); setForm(c); setOpen(true); };
  const closeModal = () => { setOpen(false); setEditing(null); setForm(EMPTY); };

  const handleSubmit = () => {
    console.log(form);

    if (!form.name?.trim()) return toast.error('Name is required');
    if (editing) updateMutation.mutate({ id: editing.id, data: form });
    else createMutation.mutate(form);
  };

  const handleTest = async (c: Connection) => {
    setTesting(c.id);
    try {
      const result = await connectionsApi.test(c.id);
      setTestResults(prev => ({ ...prev, [c.id]: result }));
    } catch {
      setTestResults(prev => ({ ...prev, [c.id]: { success: false, error: 'Request failed' } }));
    } finally { setTesting(null); }
  };

  const authFields: Record<AuthType, JSX.Element | null> = {
    none: null,
    bearer: (
      <div>
        <label className="label">Bearer Token</label>
        <input className="input" placeholder="eyJhbGci..." value={tryParse(form.authConfig)?.token ?? ''}
          onChange={e => setForm(f => ({ ...f, authConfig: JSON.stringify({ token: e.target.value }) }))} />
      </div>
    ),
    api_key: (
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">Header Name</label>
          <input className="input" placeholder="X-API-Key" value={tryParse(form.authConfig)?.headerName ?? ''}
            onChange={e => setForm(f => ({ ...f, authConfig: JSON.stringify({ ...tryParse(f.authConfig), headerName: e.target.value }) }))} /></div>
        <div><label className="label">API Key</label>
          <input className="input" placeholder="sk-..." value={tryParse(form.authConfig)?.key ?? ''}
            onChange={e => setForm(f => ({ ...f, authConfig: JSON.stringify({ ...tryParse(f.authConfig), key: e.target.value }) }))} /></div>
      </div>
    ),
    basic: (
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">Username</label>
          <input className="input" value={tryParse(form.authConfig)?.username ?? ''}
            onChange={e => setForm(f => ({ ...f, authConfig: JSON.stringify({ ...tryParse(f.authConfig), username: e.target.value }) }))} /></div>
        <div><label className="label">Password</label>
          <input type="password" className="input" value={tryParse(form.authConfig)?.password ?? ''}
            onChange={e => setForm(f => ({ ...f, authConfig: JSON.stringify({ ...tryParse(f.authConfig), password: e.target.value }) }))} /></div>
      </div>
    ),
    oauth2: <div><label className="label">Access Token</label>
      <input className="input" placeholder="OAuth2 token..." value={tryParse(form.authConfig)?.token ?? ''}
        onChange={e => setForm(f => ({ ...f, authConfig: JSON.stringify({ token: e.target.value }) }))} /></div>,
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Connections</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage your API, database, and service connections</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}>
          <Plus size={15} /> New Connection
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40"><Loader2 size={20} className="animate-spin text-slate-400" /></div>
      ) : connections?.length === 0 ? (
        <div className="card p-12 text-center">
          <Plug size={32} className="text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium">No connections yet</p>
          <p className="text-sm text-slate-400 mt-1">Create your first connection to get started</p>
          <button className="btn btn-primary mt-4 mx-auto" onClick={openCreate}><Plus size={15} /> New Connection</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {connections?.map(conn => {
            const Icon = TYPE_ICONS[conn.type] ?? Plug;
            const test = testResults[conn.id];
            return (
              <div key={conn.id} className="card p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: `${conn.color ?? '#3b82f6'}20` }}>
                      <Icon size={16} style={{ color: conn.color ?? '#3b82f6' }} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{conn.name}</p>
                      <span className={clsx('badge text-[10px] mt-0.5', TYPE_COLORS[conn.type])}>
                        {conn.type.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className={clsx('w-2 h-2 rounded-full', conn.isActive ? 'bg-green-500' : 'bg-slate-300')} />
                  </div>
                </div>

                {conn.baseUrl && (
                  <p className="text-xs text-slate-400 font-mono truncate mb-3 px-1">{conn.baseUrl}</p>
                )}

                {test && (
                  <div className={clsx('flex items-center gap-2 p-2 rounded-lg text-xs mb-3',
                    test.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700')}>
                    {test.success
                      ? <><CheckCircle size={12} /> Status {test.status} · {test.latencyMs}ms</>
                      : <><XCircle size={12} /> {test.error ?? `Status ${test.status}`}</>}
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                  <button className="btn btn-ghost text-xs py-1 px-2" onClick={() => handleTest(conn)} disabled={testing === conn.id}>
                    {testing === conn.id ? <Loader2 size={12} className="animate-spin" /> : <TestTube size={12} />}
                    Test
                  </button>
                  <button className="btn btn-ghost text-xs py-1 px-2" onClick={() => openEdit(conn)}>
                    <Edit2 size={12} /> Edit
                  </button>
                  <button className="btn btn-danger text-xs py-1 px-2 ml-auto" onClick={() => {
                    if (confirm('Delete this connection?')) deleteMutation.mutate(conn.id);
                  }}>
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={closeModal} title={editing ? 'Edit Connection' : 'New Connection'} size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="label">Name *</label>
              <input className="input" placeholder="My API" value={form.name ?? ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div>
              <label className="label">Type</label>
              <select className="select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as ConnectionType }))}>
                <option value="rest_api">REST_API</option>
                <option value="graphql">GRAPHQL</option>
                <option value="database">DATABASE</option>
                <option value="grpc">GRPC</option>
                <option value="websocket">WEBSOCKET</option>
              </select>
            </div>
            <div>
              <label className="label">Color</label>
              <div className="flex gap-2">
                <input type="color" className="h-9 w-12 border border-slate-200 rounded-lg cursor-pointer p-1"
                  value={form.color ?? '#3b82f6'} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} />
                <input className="input" value={form.color ?? '#3b82f6'} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} />
              </div>
            </div>
          </div>

          {form.type !== 'database' ? (
            <>
              <div>
                <label className="label">Base URL</label>
                <input className="input" placeholder="https://api.example.com" value={form.baseUrl ?? ''} onChange={e => setForm(f => ({ ...f, baseUrl: e.target.value }))} />
              </div>
              <div>
                <label className="label">Authentication</label>
                <select className="select mb-3" value={form.authType} onChange={e => setForm(f => ({ ...f, authType: e.target.value as AuthType, authConfig: '' }))}>
                  <option value="none">No Auth</option>
                  <option value="bearer">Bearer Token</option>
                  <option value="api_key">API Key</option>
                  <option value="basic">Basic Auth</option>
                  <option value="oauth2">OAuth2</option>
                </select>
                {authFields[(form.authType ?? 'none') as AuthType]}
              </div>
              <div>
                <label className="label">Default Headers (JSON)</label>
                <textarea className="input font-mono text-xs" rows={2} placeholder='{"Accept": "application/json"}'
                  value={form.defaultHeaders ?? ''} onChange={e => setForm(f => ({ ...f, defaultHeaders: e.target.value }))} />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="label">DB Driver</label>
                <select className="select" value={form.dbDriver ?? ''} onChange={e => setForm(f => ({ ...f, dbDriver: e.target.value }))}>
                  <option value="">Select driver</option>
                  <option value="postgres">PostgreSQL</option>
                  <option value="mysql">MySQL</option>
                  <option value="sqlite">SQLite</option>
                  <option value="mongodb">MongoDB</option>
                </select>
              </div>
              <div>
                <label className="label">Connection String</label>
                <input className="input font-mono text-xs" placeholder="postgresql://user:pass@localhost:5432/dbname"
                  value={form.dbConnectionString ?? ''} onChange={e => setForm(f => ({ ...f, dbConnectionString: e.target.value }))} />
              </div>
            </>
          )}

          <div>
            <label className="label">Description</label>
            <input className="input" placeholder="Optional description" value={form.description ?? ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>

          <div className="flex items-center gap-2">
            <input type="checkbox" id="active" checked={form.isActive ?? true} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} />
            <label htmlFor="active" className="text-sm text-slate-700">Active</label>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-slate-100">
          <button className="btn btn-secondary" onClick={closeModal}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={createMutation.isPending || updateMutation.isPending}>
            {(createMutation.isPending || updateMutation.isPending) && <Loader2 size={14} className="animate-spin" />}
            {editing ? 'Save Changes' : 'Create Connection'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

function tryParse(s?: string): any {
  try { return s ? JSON.parse(s) : {}; } catch { return {}; }
}
