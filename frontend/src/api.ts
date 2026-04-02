import axios from 'axios';
export const api = axios.create({ baseURL: 'http://localhost:3001/api' });

api.interceptors.response.use(
  (response) => {
    // ✅ Backend returned 2xx but success: false in body
    // e.g. { success: false, data: { statusCode: 400, message: '...' } }
    if (response.data?.success === false) {
      const payload = response.data?.data;

      // ✅ Extract message from nested data or top-level
      let message =
        payload?.message ||
        response.data?.message ||
        'Request failed';

      // ✅ Handle array messages (class-validator)
      if (Array.isArray(message)) message = message.join(', ');

      const error: any = new Error(message);
      error.statusCode = payload?.statusCode ?? response.status;
      error.errors = payload?.errors ?? [];   // validation errors array
      error.response = response;
      return Promise.reject(error);
    }

    return response;
  },
  (error) => {
    // ✅ HTTP error (4xx, 5xx) or network failure
    const responseData = error.response?.data;

    // Check nested data first, then top-level
    // Handles: { success, data: { message } } and { success, message }
    let message =
      responseData?.data?.message ||
      responseData?.message ||
      error.message ||
      'Something went wrong';

    // ✅ Handle array messages
    if (Array.isArray(message)) message = message.join(', ');

    // ✅ Specific network/timeout messages
    if (!error.response) {
      if (error.code === 'ECONNABORTED') {
        message = 'Request timed out. Please try again.';
      } else {
        message = 'Network error. Please check your connection.';
      }
    }

    // ✅ Normalize error object so all catch blocks get same shape
    error.message = message;
    error.statusCode = responseData?.data?.statusCode ?? responseData?.statusCode ?? error.response?.status ?? 0;
    error.errors = responseData?.data?.errors ?? responseData?.errors ?? [];

    if (responseData) {
      responseData.message = message;
    }

    console.error(`API Error [${error.statusCode}]:`, message);
    return Promise.reject(error);
  }
);

export type ConnectionType = 'rest_api' | 'graphql' | 'database' | 'grpc' | 'websocket';
export type AuthType = 'none' | 'api_key' | 'bearer' | 'basic' | 'oauth2';
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type TransformType = 'direct' | 'rename' | 'static' | 'template' | 'js_expression' | 'date_format' | 'number_format';

export interface Connection {
  id: string; name: string; description?: string;
  type: ConnectionType; baseUrl?: string;
  authType: AuthType; authConfig?: string; defaultHeaders?: string;
  dbDriver?: string; dbConnectionString?: string;
  isActive: boolean; color?: string; icon?: string;
  createdAt: string; updatedAt: string;
}

export interface SchemaField { key: string; type: string; }

export interface Source {
  id: string; name: string; description?: string;
  path?: string; method: HttpMethod;
  headers?: string; queryParams?: string; bodyTemplate?: string;
  responseSchema?: string; isMiddleware: boolean;
  connectionId: string; connection?: Connection;
  createdAt: string; updatedAt: string;
}

export interface FieldMapping {
  id: string; myField: string; sourceField?: string;
  transform: TransformType; transformConfig?: string;
  required: boolean; defaultValue?: string; order: number;
  profileId: string; createdAt: string;
}

export interface MappingProfile {
  id: string; name: string; description?: string; internalPath?: string;
  mySourceId?: string; mySource?: Source;
  externalSourceId?: string; externalSource?: Source;
  responseRootPath?: string;
  myResponseRootPath?: string;
  fieldMappings: FieldMapping[];
  isActive: boolean; createdAt: string; updatedAt: string;
}

export interface ProxyLog {
  id: string; profileId?: string; url?: string; method?: string;
  externalStatus: number; latencyMs: number; success: boolean;
  error?: string; createdAt: string;
}

// ── Types ────────────────────────────────────────────────────────────────────

// ... existing types ...

export type GatewayMode = 'sync';

export interface Endpoint {
  id: string;
  name: string;
  description?: string;
  connectionId: string;
  connection?: Connection;
  internalPath: string;
  externalPath?: string;
  databaseQuery?: string;
  pathParams?: string[] | string;
  method?: HttpMethod;
  mode: GatewayMode;
  requestSchema?: string;
  responseSchema?: string;
  targetType?: string;
  createdAt: string;
  updatedAt: string;
}

// ── API calls ────────────────────────────────────────────────────────────────

// Connections
import type { ApiResponse } from './types/api';

export const connectionsApi = {
  list: () => api.get<ApiResponse<Connection>>(`/connections`).then(r => r.data!.data!),
  get: (id: string) => api.get<ApiResponse<Connection>>(`/connections/${id}`).then(r => r.data!),
  create: (data: Partial<Connection>) => api.post<ApiResponse<Connection>>('/connections', data).then(r => r.data!.data!),
  update: (id: string, data: Partial<Connection>) => api.put<ApiResponse<Connection>>(`/connections/${id}`, data).then(r => r.data!.data!),
  delete: (id: string) => api.delete<ApiResponse<void>>(`/connections/${id}`).then(r => r.data!.data!),
  test: (id: string, endpoint?: string) => api.post(`/connections/${id}/test`, { endpoint }).then(r => r.data!.data!),
};

// Sources
export const sourcesApi = {
  list: (connectionId?: string) =>
    api.get<ApiResponse<Source[]>>('/sources', { params: connectionId ? { connectionId } : {} }).then(r => r.data!.data!),
  get: (id: string) => api.get<ApiResponse<Source>>(`/sources/${id}`).then(r => r.data!.data!),
  create: (data: Partial<Source>) => {
    const sourceData = {
      name: data.name,
      description: data.description,
      path: data.path,
      method: data.method,
      headers: data.headers,
      queryParams: data.queryParams,
      bodyTemplate: data.bodyTemplate,
      responseSchema: data.responseSchema,
      isMiddleware: data.isMiddleware,
      connectionId: data.connectionId,
      dbQuery: data.dbQuery,
      dbDriver: data.dbDriver,
    };
    return api.post<ApiResponse<Source>>('/sources', sourceData).then(r => r.data!.data!);
  },
  update: (id: string, data: Partial<Source>) => {
    const sourceData = {
      name: data.name,
      description: data.description,
      path: data.path,
      method: data.method,
      headers: data.headers,
      queryParams: data.queryParams,
      bodyTemplate: data.bodyTemplate,
      responseSchema: data.responseSchema,
      isMiddleware: data.isMiddleware,
      connectionId: data.connectionId,
      dbQuery: data.dbQuery,
      dbDriver: data.dbDriver,
    };
    return api.put<ApiResponse<Source>>(`/sources/${id}`, sourceData).then(r => r.data!.data!);
  },
  delete: (id: string) => api.delete<ApiResponse<void>>(`/sources/${id}`).then(r => r.data!.data!),
  introspect: (id: string) => api.post<ApiResponse<any>>(`/sources/${id}/introspect`).then(r => r.data!.data!),
  getTables: (connectionId: string) => api.get<ApiResponse<string[]>>(`/sources/tables/${connectionId}`).then(r => r.data!.data!),
};

// Mapping profiles
export const profilesApi = {
  list: () => api.get<ApiResponse<MappingProfile[]>>('/mappings/profiles').then(r => r.data!.data!),
  get: (id: string) => api.get<ApiResponse<MappingProfile>>(`/mappings/profiles/${id}`).then(r => r.data!.data!),
  create: (data: Partial<MappingProfile>) => api.post<ApiResponse<MappingProfile>>('/mappings/profiles', data).then(r => r.data!.data!),
  update: (id: string, data: Partial<MappingProfile>) => api.put<ApiResponse<MappingProfile>>(`/mappings/profiles/${id}`, data).then(r => r.data!.data!),
  delete: (id: string) => api.delete<ApiResponse<void>>(`/mappings/profiles/${id}`).then(r => r.data!.data!),
  bulkUpsertMappings: (id: string, mappings: Partial<FieldMapping>[]) => {
    // Strip frontend-only or entity-only fields (like id, createdAt, profileId) to satisfy 
    // the strict strict validation (forbidNonWhitelisted: true) in NestJS server
    const cleanMappings = mappings.map(({ myField, sourceField, transform, transformConfig, required, defaultValue, order }) => ({
      myField, sourceField, transform, transformConfig, required, defaultValue, order
    }));
    return api.post<ApiResponse<any>>(`/mappings/profiles/${id}/field-mappings/bulk`, { mappings: cleanMappings }).then(r => r.data!.data!);
  },
  deleteMappingField: (id: string, fmId: string) =>
    api.delete<ApiResponse<void>>(`/mappings/profiles/${id}/field-mappings/${fmId}`).then(r => r.data!.data!),
  autoMap: (id: string, strategy: 'exact' | 'fuzzy' = 'fuzzy') =>
    api.post<ApiResponse<any>>(`/mappings/profiles/${id}/auto-map`, { strategy }).then(r => r.data!.data!),
  preview: (id: string, data: any) =>
    api.post<ApiResponse<any>>(`/mappings/profiles/${id}/preview`, { data }).then(r => r.data!.data!),
};


// Proxy
export const proxyApi = {
  execute: (profileId: string, opts: any = {}) =>
    api.post(`/proxy/profile/${profileId}`, opts).then(r => r.data!.data!),
  executeRaw: (connectionId: string, opts: any) =>
    api.post(`/proxy/connection/${connectionId}`, opts).then(r => r.data!.data!),
  executeEndpoint: (endpointId: string, opts: any = {}) =>
    api.post(`/proxy/endpoint/${endpointId}`, opts).then(r => r.data!),
  test: (type: string, id: string, opts: any = {}) =>
    api.post(`/proxy/test/${type}/${id}`, opts).then(r => r.data!.data!),

  // ✅ NEW: Schema generation from proxy test
  generateSchema: (params: { type: string, id: string, method?: string, path?: string }) =>
    api.post('/proxy/generate-schema', params).then(r => r.data!.data!),
  logs: (profileId?: string) =>
    api.get<ApiResponse<ProxyLog[]>>('/proxy/logs', { params: profileId ? { profileId } : {} }).then(r => r.data!.data!),
};


// Gateway
export const gatewayApi = {
  list: () => api.get<ApiResponse<Endpoint[]>>('/gateway/endpoints').then(r => r.data!.data!),
  listAll: () => api.get<ApiResponse<Endpoint[]>>('/gateway/endpoints/all').then(r => r.data!.data!),
  get: (id: string) => api.get<ApiResponse<Endpoint>>(`/gateway/endpoints/${id}`).then(r => r.data!.data!),
  create: (data: Partial<Endpoint>) => api.post<ApiResponse<Endpoint>>('/gateway/endpoints', data).then(r => r.data!.data!),
  update: (id: string, data: Partial<Endpoint>) => api.put<ApiResponse<Endpoint>>(`/gateway/endpoints/${id}`, data).then(r => r.data!.data!),
  delete: (id: string) => api.delete<ApiResponse<void>>(`/gateway/endpoints/${id}`).then(r => r.data!.data!),
  /** Works for REST and DB — pass databaseQuery for DB connections */
  introspect: (payload: {
    connectionId: string;
    externalPath?: string;
    method?: string;
    body?: string;
    databaseQuery?: string;
    queryParams?: Record<string, any>;
  }) => api.post<ApiResponse<any>>('/gateway/endpoints/introspect', payload).then(r => r.data!.data!),
  /** Auto-map source → target fields for an existing endpoint */
  autoMap: (endpointId: string, targetFields?: string[]) =>
    api.post<ApiResponse<any>>(`/gateway/endpoints/${endpointId}/auto-map`, { targetFields }).then(r => r.data!.data!),
};



// Async Jobs
export type JobStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED';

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

export const asyncJobsApi = {
  submitEndpoint: (endpointId: string, payload: any) =>
    api.post<ApiResponse<any>>(`/proxy/async/endpoint/${endpointId}`, payload).then(r => r.data!.data!),
  submitProfile: (profileId: string, payload: any) =>
    api.post<ApiResponse<any>>(`/proxy/async/profile/${profileId}`, payload).then(r => r.data!.data!),
  getJob: (jobId: string) =>
    api.get<ApiResponse<AsyncJob>>(`/proxy/async/job/${jobId}`).then(r => r.data!.data!),
  listJobs: (targetId?: string) =>
    api.get<ApiResponse<AsyncJob[]>>('/proxy/async/jobs', { params: targetId ? { targetId } : {} }).then(r => r.data!.data!),
};

