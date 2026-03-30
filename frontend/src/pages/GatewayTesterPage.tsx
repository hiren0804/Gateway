import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play, Loader2, CheckCircle, XCircle, Clock, Copy, ChevronDown, ChevronRight, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import { connectionsApi, gatewayApi, Endpoint } from '../api';
import Modal from '../components/Modal';

export default function GatewayTesterPage() {
  const [endpointId, setEndpointId] = useState('');
  const [method, setMethod] = useState('GET');
  const [queryParams, setQueryParams] = useState('{}');
  const [body, setBody] = useState('{}');
  const [extraHeaders, setExtraHeaders] = useState('{}');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [showRequest, setShowRequest] = useState(true);

  const { data: endpoints = [] } = useQuery({ queryKey: ['endpoints'], queryFn: gatewayApi.list });
  const { data: connections = [] } = useQuery({ queryKey: ['connections'], queryFn: connectionsApi.list });

  const parseJSON = (s: string) => {
    try { return JSON.parse(s); } catch { return undefined; }
  };

  const execute = async () => {
    if (!endpointId) {
      toast.error('Select an endpoint');
      return;
    }
    setLoading(true);
    setResult(null);
    try {
      const endpoint = endpoints.find(e => e.id === endpointId);
      if (!endpoint) throw new Error('Endpoint not found');
      const conn = connections.find(c => c.id === endpoint.connectionId);
      if (!conn) throw new Error('Connection not found');
      
      const proxyOptions = {
        pathOverride: endpoint.externalPath,
        queryParams: parseJSON(queryParams),
        body: parseJSON(body),
        headers: parseJSON(extraHeaders),
      };
      
      const response = await fetch(`http://localhost:3001/api/proxy/endpoint/${endpointId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(proxyOptions),
      });
      
      const data = await response.json();
      
      const res = {
        status: data.externalStatus || data.status,
        statusText: 'OK',
        raw: data.raw,
        data: data.mapped || data.raw || data.data,
        endpoint: endpoint.name,
        tookMs: data.latencyMs || 0,
        gatewayUrl: `proxy/endpoint/${endpointId}`,
      };

      
      setResult(res);
      setShowRaw(false);
    } catch (err: any) {
      setResult({ _error: err.message, _ts: Date.now() });
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied!');
  };

  const selectedEndpoint = endpoints.find(e => e.id === endpointId);

  return (
    <div className="p-6 flex gap-5 h-full overflow-hidden">
      <div className="w-96 flex-shrink-0 flex flex-col gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <Zap size={20} className="text-blue-600" />
            Gateway Tester
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">Test your gateway endpoints live</p>
        </div>

        <div className="card p-4 space-y-3">
          <button 
            className="flex items-center gap-2 text-sm font-medium text-slate-700 w-full"
            onClick={() => setShowRequest(!showRequest)}
          >
            {showRequest ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            Request Builder
          </button>
          
          {showRequest && (
            <div className="space-y-3">
              <div>
                <label className="label">Gateway Endpoint</label>
                <select 
                  className="select w-full" 
                  value={endpointId} 
                  onChange={e => {
                    setEndpointId(e.target.value);
                    setMethod(endpoints.find(ep => ep.id === e.target.value)?.method || 'GET');
                  }}
                >
                  <option value="">Select endpoint</option>
                  {endpoints.map(ep => (
                    <option key={ep.id} value={ep.id}>
                      {ep.name} ({ep.method} {ep.internalPath} → {ep.externalPath})
                    </option>
                  ))}
                </select>
              </div>

              {selectedEndpoint && (
                <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Connection:</span>
                    <span className="font-medium">{selectedEndpoint.connection?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Internal:</span>
                    <span className="font-mono">{selectedEndpoint.internalPath}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">External:</span>
                    <span className="font-mono">{selectedEndpoint.externalPath}</span>
                  </div>
                  <div className="border-t pt-1 mt-1 flex justify-between text-xs">
                    <span className="text-slate-400">Gateway URL:</span>
                    <span className="font-mono text-blue-600 break-all">{result?.gatewayUrl || 'See response'}</span>
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <div className="w-24">
                  <label className="label">Method</label>
                  <select className="select" value={method} onChange={e => setMethod(e.target.value as any)}>
                    {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="label">Query Params (JSON)</label>
                <textarea 
                  className="input font-mono text-xs h-16 resize-none" 
                  value={queryParams}
                  onChange={e => setQueryParams(e.target.value)} 
                />
              </div>

              {['POST', 'PUT', 'PATCH'].includes(method) && (
                <div>
                  <label className="label">Request Body (JSON)</label>
                  <textarea 
                    className="input font-mono text-xs h-20 resize-none" 
                    value={body}
                    onChange={e => setBody(e.target.value)} 
                    placeholder='{"name": "test", "email": "test@example.com"}'
                  />
                </div>
              )}

              <div>
                <label className="label">Headers (JSON)</label>
                <textarea 
                  className="input font-mono text-xs h-14 resize-none" 
                  value={extraHeaders}
                  onChange={e => setExtraHeaders(e.target.value)} 
                />
              </div>
            </div>
          )}
        </div>

        <button 
          className="btn btn-primary w-full py-2.5 flex items-center justify-center gap-2" 
          onClick={execute} 
          disabled={loading || !endpointId}
        >
          {loading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Play size={16} />
          )}
          {loading ? 'Testing...' : 'Test Endpoint'}
        </button>
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        {!result ? (
          <div className="flex-1 flex items-center justify-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50">
            <div className="text-center">
              <Zap size={48} className="text-slate-300 mx-auto mb-4" />
              <p className="text-lg font-medium text-slate-600 mb-1">Select endpoint to test</p>
              <p className="text-sm text-slate-500">Send real requests through your gateway mappings</p>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-4 overflow-hidden">
            {result._error ? (
              <div className="card p-4 flex items-center gap-3 bg-red-50 border-red-200">
                <XCircle size={20} className="text-red-500 flex-shrink-0" />
                <div>
                  <p className="font-medium text-red-800">Test Failed</p>
                  <p className="text-sm text-red-700">{result._error}</p>
                </div>
              </div>
            ) : (
              <div className="card p-4 flex items-center gap-4 bg-emerald-50 border-emerald-200">
                <CheckCircle size={20} className="text-emerald-500" />
                <div>
                  <div className="flex items-center gap-4 text-sm">
                    <span className="font-semibold text-emerald-800">{result.status}</span>
                    <div className="flex items-center gap-2 text-emerald-700">
                      <Clock size={14} />
                      <span>{result.tookMs?.toFixed(0) || '—'}ms</span>
                    </div>
                    <span className="font-mono text-xs bg-white px-2 py-0.5 rounded text-emerald-800">
                      {result.endpoint}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {result.data && (
              <div className="card flex-1 flex flex-col overflow-hidden">
                <div className="flex p-3 border-b border-slate-100 bg-slate-50">
                  <button 
                    className={clsx(
                      'px-4 py-2 text-sm font-medium rounded-lg transition-colors',
                      !showRaw ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                    )}
                    onClick={() => setShowRaw(false)}
                  >
                    Mapped Response
                  </button>
                  <button 
                    className={clsx(
                      'px-4 py-2 text-sm font-medium rounded-lg transition-colors ml-2',
                      showRaw ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                    )}
                    onClick={() => setShowRaw(true)}
                  >
                    Raw Data
                  </button>
                  <button 
                    className="btn btn-ghost ml-auto px-3 py-1 text-sm"
                    onClick={() => copyToClipboard(JSON.stringify(showRaw ? result.data : result.data, null, 2))}
                  >
                    <Copy size={14} /> Copy JSON
                  </button>
                </div>
                <div className="flex-1 p-4 overflow-auto">
                  <pre className="text-sm font-mono whitespace-pre-wrap">
                    {typeof result.data === 'string' ? result.data : JSON.stringify(result.data, null, 2)}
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

