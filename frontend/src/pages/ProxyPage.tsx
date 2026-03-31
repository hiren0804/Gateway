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
  TestTube,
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

  const [testResults, setTestResults] = useState<Record<string, any>>({});
  const [testing, setTesting] = useState<string | null>(null);



  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles"],
    queryFn: profilesApi.list,
  })
  console.log(profiles);

  const { data: connections = [] } = useQuery({
    queryKey: ["connections"],
    queryFn: connectionsApi.list,
  });
  const { data: endpoints = [] } = useQuery({
    queryKey: ["endpoints"],
    queryFn: gatewayApi.list,
  });

  const handleTest = async (type: 'profile' | 'endpoint' | 'connection', id: string, name: string) => {
    setTesting(id);
    try {
      const opts = type === 'connection' ? { path: '/' } : {};
      const result = await proxyApi.test(type, id, opts);
      setTestResults(prev => ({ ...prev, [`${type}:${id}`]: result }));
      toast.success(`Tested ${name}`);
    } catch (err: any) {
      setTestResults(prev => ({ ...prev, [`${type}:${id}`]: { success: false, error: 'Test failed' } }));
    } finally {
      setTesting(null);
    }
  };

  const parseJSON = (s: string) => {
    try {
      return JSON.parse(s);
    } catch {
      return undefined;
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
        console.log("res from profile", res);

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
        console.log("res fromendpoint", res);

        // console.log("res frontend", res);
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
  // const selectedConnection = connections?.find((c) => c.id === connectionId);

  return (
    <>
      <div className="p-6 border-b border-slate-100 bg-slate-50">
        <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Terminal size={20} />
          Quick Proxy Tests
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {profiles.slice(0, 6).map((p) => {
            const test = testResults[`profile:${p.id}`];
            const testKey = `profile:${p.id}`;
            return (
              <div key={p.id} className="card p-4 hover:shadow-md">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-medium text-slate-900">{p.name}</h3>
                    <p className="text-xs text-slate-500">{p.fieldMappings?.length || 0} mappings</p>
                  </div>
                  <div className="w-2 h-2 rounded-full bg-blue-500" />
                </div>
                {test && (
                  <div className={clsx('flex items-center gap-2 p-2 rounded-lg text-xs mb-3',
                    test.success ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200')}>
                    {test.success ? (
                      <>
                        <CheckCircle size={12} />
                        Status {test.status} · {test.latencyMs}ms
                      </>
                    ) : (
                      <>
                        <XCircle size={12} />
                        {test.error ?? `Status ${test.status}`}
                      </>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    className="btn btn-ghost text-xs py-1 px-2"
                    onClick={() => handleTest('profile', p.id, p.name)}
                    disabled={testing === p.id}
                  >
                    {testing === p.id ? <Loader2 size={12} className="animate-spin" /> : <TestTube size={12} />}
                    Test
                  </button>
                </div>
              </div>
            );
          })}
          {endpoints.slice(0, 6).map((e) => {
            const test = testResults[`endpoint:${e.id}`];
            return (
              <div key={e.id} className="card p-4 hover:shadow-md">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-medium text-slate-900">{e.name}</h3>
                    <span className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">{e.method} {e.internalPath}</span>
                  </div>
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                </div>
                {test && (
                  <div className={clsx('flex items-center gap-2 p-2 rounded-lg text-xs mb-3',
                    test.success ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200')}>
                    {test.success ? (
                      <>
                        <CheckCircle size={12} />
                        Status {test.status} · {test.latencyMs}ms
                      </>
                    ) : (
                      <>
                        <XCircle size={12} />
                        {test.error ?? `Status ${test.status}`}
                      </>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    className="btn btn-ghost text-xs py-1 px-2"
                    onClick={() => handleTest('endpoint', e.id, e.name)}
                    disabled={testing === e.id}
                  >
                    {testing === e.id ? <Loader2 size={12} className="animate-spin" /> : <TestTube size={12} />}
                    Test
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="p-6 flex gap-5 h-full overflow-hidden flex-1">
        {/* Left - request builder */}
        <div className="w-96 flex-shrink-0 flex flex-col gap-4">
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
          <div className="card p-4 space-y-3">
            <button
              className="flex items-center gap-2 text-sm font-medium text-slate-700 w-full"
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
              <div className="space-y-3">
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
                            {ep.name} ({ep.method} {ep.internalPath} →{" "}
                            {ep.externalPath})
                          </option>
                        ))}
                      </select>
                    </div>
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
                        {connections?.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <div className="w-24">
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
                    className="input font-mono text-xs h-16 resize-none"
                    value={queryParams}
                    onChange={(e) => setQueryParams(e.target.value)}
                  />
                </div>

                {((mode === "raw" && ["POST", "PUT", "PATCH"].includes(method)) ||
                  (mode === "profile" &&
                    selectedProfile &&
                    ["POST", "PUT", "PATCH"].includes(
                      selectedProfile.externalSource?.method || "",
                    ))) && (
                    <div>
                      <label className="label">Request body (JSON)</label>
                      <textarea
                        className="input font-mono text-xs h-20 resize-none"
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                      />
                    </div>
                  )}

                <div>
                  <label className="label">Extra headers (JSON)</label>
                  <textarea
                    className="input font-mono text-xs h-14 resize-none"
                    value={extraHeaders}
                    onChange={(e) => setExtraHeaders(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          <button
            className="btn btn-primary w-full justify-center py-2.5"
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

        {/* Right - response */}
        <div className="flex-1 flex flex-col min-w-0">
          {!result ? (
            <div className="flex-1 flex items-center justify-center border border-dashed border-slate-200 rounded-2xl">
              <div className="text-center">
                <Terminal size={36} className="text-slate-200 mx-auto mb-3" />
                <p className="text-slate-400">
                  Send a request to see the response
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-3 overflow-hidden">
              {/* Status bar */}
              {!result._error && (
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
                  {result.latencyMs != null && (
                    <div className="flex items-center gap-1.5 text-sm text-slate-500">
                      <Clock size={14} />
                      {result.latencyMs}ms
                    </div>
                  )}
                  {result.profile && (
                    <div className="text-xs text-slate-400">
                      Profile:{" "}
                      <span className="font-medium text-slate-600">
                        {result.profile}
                      </span>
                    </div>
                  )}
                  {result.endpoint && (
                    <div className="text-xs text-slate-400">
                      Endpoint:{" "}
                      <span className="font-medium text-slate-600">
                        {result.endpoint}
                      </span>
                    </div>
                  )}
                  {result.mappingError && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-600 ml-auto">
                      <XCircle size={13} />
                      Mapping error: {result.mappingError}
                    </div>
                  )}
                </div>
              )}

              {result._error && (
                <div className="card p-3 flex items-center gap-2 border-red-200 bg-red-50">
                  <XCircle size={16} className="text-red-500 flex-shrink-0" />
                  <p className="text-sm text-red-700">{result._error}</p>
                </div>
              )}

              {/* Response tabs */}
              {!result._error && (result.mapped || result.raw || result.data) && (
                <div className="flex-1 flex flex-col overflow-hidden card">
                  <div className="flex items-center gap-1 p-2 border-b border-slate-100">
                    {result.mapped && (
                      <button
                        onClick={() => setShowRaw(false)}
                        className={clsx(
                          "px-3 py-1.5 text-xs rounded-lg font-medium transition-all",
                          !showRaw
                            ? "bg-blue-600 text-white"
                            : "text-slate-500 hover:bg-slate-100",
                        )}
                      >
                        Mapped response
                      </button>
                    )}
                    {(result.raw || result.data || result.raw) && (
                      <button
                        onClick={() => setShowRaw(true)}
                        className={clsx(
                          "px-3 py-1.5 text-xs rounded-lg font-medium transition-all",
                          showRaw
                            ? "bg-slate-700 text-white"
                            : "text-slate-500 hover:bg-slate-100",
                        )}
                      >
                        Raw response
                      </button>
                    )}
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
                  <div className="flex-1 overflow-auto p-4">
                    <pre className="text-xs font-mono text-slate-700 leading-relaxed whitespace-pre-wrap break-all">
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
    </>
  );
}
