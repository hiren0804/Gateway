export interface Endpoint {
  id: string;
  name: string;
  description?: string;
  connectionId: string;
  connection?: Connection;
  internalPath: string;
  externalPath?: string;
  databaseQuery?: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  mode: 'sync';
  requestSchema?: string; // JSON string
  responseSchema?: string; // JSON string
  targetType?: string;
  createdAt: string;
  updatedAt: string;
}

export type GatewayMode = 'sync';

