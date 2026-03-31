import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  Clock, CheckCircle, XCircle, Loader2, Play, RefreshCw,
  ChevronDown, ChevronRight, Zap, Database, Activity, Copy
} from 'lucide-react';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import { gatewayApi, connectionsApi, Endpoint, Connection, api } from '../api';

// ── Async Job types & API ─────────────────────────────────────────────────────
export type JobStatus = 'pending' | 'running' | 'success' | 'failed';

export interface AsyncJob {
  id: string;
  targetType: 'endpoint' | 'profile';
  targetId: string;
  status: JobStatus;
  latencyMs?: number;
  result?: any;
  error?: string;
  createdAt: string;
  completedAt?: string;
}

const asyncApi = {
  submitEndpoint: (endpointId: string, payload: any) =>
    api.post(`/proxy/async/endpoint/${endpointId}`, payload).then(r => r.data),
  getJob: (jobId: string) =>
    api.get<AsyncJob>(`/proxy/async/job/${jobId}`).then(r => r.data),
  listJobs: (targetId?: string) =>
    api.get<AsyncJob[]>('/proxy/async/jobs', { params: targetId ? { targetId } : {} }).then(r => r.data!.data!),
};

// ── Status badge ─────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: JobStatus }) {
  const map: Record<JobStatus, { label: string; class: string; icon: any }> = {
    pending: { label: 'Pending', class: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock },
    running: { label: 'Running', class: 'bg-blue-50 text-blue-700 border-blue-200', icon: Loader2 },
    success: { label: 'Success', class: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle },
    failed: { label: 'Failed', class: 'bg-red-50 text-red-700 border-red-200', icon: XCircle },
  };
  const cfg = map[status];
  const Icon = cfg.icon;
  return (
    <span className={clsx('inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border', cfg.class)}>
      <Icon size={11} className={status === 'running' ? 'animate-spin' : ''} />
      {cfg.label}
    </span>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function AsyncJobsPage() {
  const [selectedEndpoint, setSelectedEndpoint] = useState('');
  const [body, setBody] = useState('{}');
  const [queryParams, setQueryParams] = useState('{}');
  const [pendingJobId, setPendingJobId] = useState<string | null>(null);
  const [pollResult, setPollResult] = useState<AsyncJob | null>(null);
  const [expandedJob, setExpandedJob] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { data: endpoints = [] } = useQuery<Endpoint[]>({
    queryKey: ['endpoints-all'],
    queryFn: () => api.get('/gateway/endpoints/all').then(r => r.data.data).catch(() => gatewayApi.list()),
  });
  console.log(endpoints);


  const { data: connections = [] } = useQuery<Connection[]>({
    queryKey: ['connections'],
    queryFn: connectionsApi.list,
  });

  const { data: jobs = [], refetch: refetchJobs } = useQuery<AsyncJob[]>({
    queryKey: ['async-jobs'],
    queryFn: () => asyncApi.listJobs(),
    refetchInterval: pendingJobId ? 2000 : false,
  });

  const submitMut = useMutation({
    mutationFn: ({ endpointId, payload }: { endpointId: string; payload: any }) =>
      asyncApi.submitEndpoint(endpointId, payload),
    onSuccess: (data) => {
      toast.success(`Job queued: ${data.jobId.slice(0, 8)}…`);
      setPendingJobId(data.jobId);
      setPollResult(null);
      startPolling(data.jobId);
      refetchJobs();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Failed to submit job'),
  });

  const startPolling = (jobId: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const job = await asyncApi.getJob(jobId);
        setPollResult(job);
        if (job.status === 'success' || job.status === 'failed') {
          clearInterval(pollRef.current!);
          pollRef.current = null;
          setPendingJobId(null);
          refetchJobs();
        }
      } catch { }
    }, 1500);
  };

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const parseJSON = (s: string) => { try { return JSON.parse(s); } catch { return {}; } };

  const handleSubmit = () => {
    if (!selectedEndpoint) return toast.error('Select an endpoint');
    const payload = {
      body: parseJSON(body),
      queryParams: parseJSON(queryParams),
    };
    submitMut.mutate({ endpointId: selectedEndpoint, payload });
  };

  const selectedEp = endpoints?.find(e => e.id === selectedEndpoint);
  const selectedConn = connections?.find(c => c.id === selectedEp?.connectionId);
  const isDb = selectedConn?.type === 'database';

  const copy = (text: string) => { navigator.clipboard.writeText(text); toast.success('Copied!'); };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3 mb-1">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-md shadow-violet-500/20">
          <Activity size={18} className="text-white" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Async Job Queue</h1>
          <p className="text-sm text-slate-500">Submit long-running jobs and poll for results</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-5">
        {/* Submit Panel */}
        <div className="card p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <Play size={14} className="text-violet-600" /> Submit Async Job
          </h2>

          <div>
            <label className="label">Endpoint *</label>
            <select
              className="select"
              value={selectedEndpoint}
              onChange={e => setSelectedEndpoint(e.target.value)}
            >
              <option value="">Select endpoint…</option>
              {endpoints.map(ep => {
                const conn = connections.find(c => c.id === ep.connectionId);
                return (
                  <option key={ep.id} value={ep.id}>
                    {ep.name} ({conn?.name ?? 'unknown'})
                  </option>
                );
              })}
            </select>
            {selectedEp && (
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                {isDb ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    <Database size={10} /> Database
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Zap size={10} /> REST
                  </span>
                )}
                <code className="text-[11px] text-slate-500 font-mono">/{selectedEp.internalPath}</code>
              </div>
            )}
          </div>

          {isDb ? (
            <div>
              <label className="label">Query Params (for :param substitution)</label>
              <textarea
                className="input font-mono text-xs resize-vertical h-20"
                placeholder={'{\n  "id": 1,\n  "status": "active"\n}'}
                value={queryParams}
                onChange={e => setQueryParams(e.target.value)}
              />
              {selectedEp?.databaseQuery && (
                <div className="mt-2 p-2 bg-slate-50 rounded-lg border border-slate-200">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase mb-1">Query Preview</p>
                  <code className="text-[11px] text-slate-600 font-mono whitespace-pre-wrap">{selectedEp.databaseQuery}</code>
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <label className="label">Query Params (JSON)</label>
                <textarea
                  className="input font-mono text-xs resize-vertical h-16"
                  value={queryParams}
                  onChange={e => setQueryParams(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Body (JSON)</label>
                <textarea
                  className="input font-mono text-xs resize-vertical h-20"
                  value={body}
                  onChange={e => setBody(e.target.value)}
                />
              </div>
            </>
          )}

          <button
            className="btn btn-primary w-full"
            onClick={handleSubmit}
            disabled={submitMut.isPending}
          >
            {submitMut.isPending ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            Submit Job
          </button>
        </div>

        {/* Live Polling Panel */}
        <div className="card p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <RefreshCw size={14} className="text-violet-600" /> Live Poll Result
          </h2>

          {!pollResult && !pendingJobId && (
            <div className="flex flex-col items-center justify-center h-48 text-slate-400 text-sm gap-2">
              <Activity size={28} className="text-slate-300" />
              Submit a job to see live polling
            </div>
          )}

          {(pendingJobId && !pollResult) && (
            <div className="flex flex-col items-center justify-center h-48 gap-3">
              <Loader2 size={28} className="animate-spin text-violet-500" />
              <p className="text-sm text-slate-500">Waiting for job to start…</p>
              <code className="text-xs text-slate-400 font-mono">{pendingJobId}</code>
            </div>
          )}

          {pollResult && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <StatusBadge status={pollResult.status} />
                {pollResult.latencyMs && (
                  <span className="text-xs text-slate-400 font-mono">{pollResult.latencyMs}ms</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <code className="text-[11px] text-slate-500 font-mono flex-1 truncate">{pollResult.id}</code>
                <button className="btn btn-ghost py-0.5 px-1.5 text-xs" onClick={() => copy(pollResult.id)}>
                  <Copy size={10} />
                </button>
              </div>

              {pollResult.status === 'failed' && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-mono">
                  {pollResult.error}
                </div>
              )}

              {pollResult.result && (
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Result</p>
                  <pre className="text-[11px] bg-slate-900 text-emerald-400 rounded-lg p-3 overflow-auto max-h-64 font-mono">
                    {JSON.stringify(pollResult.result, null, 2)}
                  </pre>
                </div>
              )}

              {(pollResult.status === 'pending' || pollResult.status === 'running') && (
                <div className="flex items-center gap-2 text-sm text-blue-600">
                  <Loader2 size={14} className="animate-spin" />
                  Polling every 1.5s…
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Job History */}
      <div className="card">
        <div className="flex items-center justify-between p-4 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <Clock size={14} className="text-violet-600" /> Recent Jobs
          </h2>
          <button className="btn btn-ghost text-xs" onClick={() => refetchJobs()}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {jobs.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-sm">No jobs yet</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {jobs.map(job => {
              const ep = endpoints.find(e => e.id === job.targetId);
              const isExpanded = expandedJob === job.id;
              return (
                <div key={job.id}>
                  <div
                    className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 cursor-pointer"
                    onClick={() => setExpandedJob(isExpanded ? null : job.id)}
                  >
                    <StatusBadge status={job.status} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {ep?.name ?? job.targetId.slice(0, 12) + '…'}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {new Date(job.createdAt).toLocaleTimeString()}
                        {job.latencyMs ? ` · ${job.latencyMs}ms` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-mono">
                      {job.targetType}
                    </span>
                    {isExpanded ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4 bg-slate-50 border-t border-slate-100 space-y-2">
                      <div className="flex items-center gap-2 pt-3">
                        <code className="text-[11px] text-slate-500 font-mono">{job.id}</code>
                        <button className="btn btn-ghost py-0.5 px-1.5 text-xs" onClick={() => copy(job.id)}>
                          <Copy size={10} />
                        </button>
                      </div>
                      {job.error && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-mono">
                          {job.error}
                        </div>
                      )}
                      {job.result && (
                        <pre className="text-[11px] bg-slate-900 text-emerald-400 rounded-lg p-3 overflow-auto max-h-48 font-mono">
                          {JSON.stringify(job.result, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}


