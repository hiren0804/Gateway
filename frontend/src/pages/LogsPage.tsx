import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, CheckCircle, XCircle, Clock, RefreshCw, Loader2, Filter } from 'lucide-react';
import clsx from 'clsx';
import { proxyApi, profilesApi, ProxyLog } from '../api';

export default function LogsPage() {
  const [profileFilter, setProfileFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'error'>('all');

  const { data: logs = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ['logs', profileFilter],
    queryFn: () => proxyApi.logs(profileFilter || undefined),
    refetchInterval: 10_000,
  });

  const { data: profiles = [] } = useQuery({ queryKey: ['profiles'], queryFn: profilesApi.list });

  const filtered = logs.filter(l => {
    if (statusFilter === 'success' && !l.success) return false;
    if (statusFilter === 'error' && l.success) return false;
    return true;
  });

  const successCount = logs.filter(l => l.success).length;
  const errorCount = logs.filter(l => !l.success).length;
  const avgLatency = logs.length
    ? Math.round(logs.reduce((s, l) => s + l.latencyMs, 0) / logs.length)
    : 0;

  const statusColor = (s: number) => {
    if (s >= 500) return 'text-red-600';
    if (s >= 400) return 'text-amber-600';
    if (s >= 200) return 'text-green-600';
    return 'text-slate-400';
  };

  const profileName = (id?: string) => profiles.find(p => p.id === id)?.name ?? id?.slice(0, 8) ?? '—';

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Proxy Logs</h1>
          <p className="text-sm text-slate-500 mt-0.5">Last 100 proxy executions</p>
        </div>
        <button className="btn btn-secondary" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total requests', value: logs.length, icon: Activity, color: 'text-slate-700' },
          { label: 'Successful', value: successCount, icon: CheckCircle, color: 'text-green-600' },
          { label: 'Errors', value: errorCount, icon: XCircle, color: 'text-red-600' },
          { label: 'Avg latency', value: `${avgLatency}ms`, icon: Clock, color: 'text-blue-600' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="card p-4">
            <div className="flex items-center gap-2 mb-1">
              <Icon size={14} className={color} />
              <span className="text-xs text-slate-500">{label}</span>
            </div>
            <p className={clsx('text-2xl font-semibold', color)}>{value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <div className="flex items-center gap-1.5 text-sm text-slate-500 hidden sm:flex">
          <Filter size={14} />
        </div>
        <select className="select w-full sm:max-w-[200px]" value={profileFilter} onChange={e => setProfileFilter(e.target.value)}>
          <option value="">All profiles</option>
          {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="flex flex-wrap items-center gap-1">
          {(['all', 'success', 'error'] as const).map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={clsx('px-3 py-1.5 text-xs rounded-lg font-medium transition-all capitalize border',
                statusFilter === s
                  ? s === 'success' ? 'bg-green-600 text-white border-green-600'
                    : s === 'error' ? 'bg-red-600 text-white border-red-600'
                      : 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50')}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Log table */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={20} className="animate-spin text-slate-300" /></div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <Activity size={32} className="text-slate-200 mx-auto mb-3" />
          <p className="text-slate-400">No log entries yet</p>
          <p className="text-sm text-slate-300 mt-1">Run proxy requests to see them here</p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Profile</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Method</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">URL</th>
                <th className="text-right px-4 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">HTTP</th>
                <th className="text-right px-4 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Latency</th>
                <th className="text-right px-4 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((log: ProxyLog) => (
                <tr key={log.id} className="hover:bg-slate-50 transition-colors group">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {log.success
                        ? <CheckCircle size={14} className="text-green-500 flex-shrink-0" />
                        : <XCircle size={14} className="text-red-500 flex-shrink-0" />}
                      {log.error && (
                        <span className="text-xs text-red-500 truncate max-w-[120px]" title={log.error}>
                          {log.error}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-medium text-slate-700">
                      {profileName(log.profileId)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={clsx('badge text-[11px] font-mono font-semibold', `method-${log.method ?? 'GET'}`)}>
                      {log.method ?? 'GET'}
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-[220px]">
                    <span className="text-xs text-slate-400 font-mono truncate block" title={log.url}>
                      {log.url}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className={clsx('text-sm font-semibold', statusColor(log.externalStatus))}>
                      {log.externalStatus || '—'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className={clsx('text-xs font-medium',
                      log.latencyMs > 1000 ? 'text-red-500' : log.latencyMs > 500 ? 'text-amber-500' : 'text-green-600')}>
                      {log.latencyMs}ms
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="text-xs text-slate-400">
                      {new Date(log.createdAt).toLocaleTimeString()}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
