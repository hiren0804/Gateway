import { Injectable, Logger } from '@nestjs/common';
import { AuthType } from '@prisma/client';
import { Connection } from '@prisma/client';

export enum AuthPriority {
  MANUAL = 'manual',
  CLIENT = 'client',
  MANUAL_FIRST = 'manual_first',
  CLIENT_FIRST = 'client_first',
}

export interface AuthDecision {
  type: 'used_manual' | 'used_client' | 'ignored_manual' | 'ignored_client' | 'added_default' | 'validated';
  details: string;
}

export interface ProxyRequestContext {
  headers: Record<string, string>;
  body?: any;
  queryParams?: Record<string, any>;
  pathParams?: Record<string, any>;
}

export interface ResolvedProxyRequest {
  headers: Record<string, string>;
  body?: any;
  queryParams?: Record<string, any>;
  pathParams?: Record<string, any>;
  decisions: AuthDecision[];
  callerType: 'dashboard' | 'external_client';
}

@Injectable()
export class ProxyAuthMiddleware {
  private readonly logger = new Logger(ProxyAuthMiddleware.name);

  resolveRequest(
    conn: Connection,
    clientContext: ProxyRequestContext,
  ): ResolvedProxyRequest {
    const decisions: AuthDecision[] = [];

    const callerType = this.detectCallerType(clientContext.headers, conn);

    let headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (conn.defaultHeaders) {
      try {
        Object.assign(headers, JSON.parse(conn.defaultHeaders));
        decisions.push({ type: 'added_default', details: 'defaultHeaders applied' });
      } catch {
        this.logger.warn(`Invalid defaultHeaders JSON for conn ${conn.id}`);
      }
    }

    if (callerType === 'external_client') {
      const clientAuthHeaders = this.extractClientAuthHeaders(
        clientContext.headers,
        this.getExpectedApiKeyHeader(conn),
      );
      Object.assign(headers, clientAuthHeaders);
      decisions.push({
        type: 'used_client',
        details: `External client — forwarding client auth: ${Object.keys(clientAuthHeaders).join(', ') || 'none'}`,
      });
    } else {
      const manualHeaders = this.buildManualAuthHeaders(conn);

      if (Object.keys(manualHeaders).length > 0) {
        Object.assign(headers, manualHeaders);
        decisions.push({
          type: 'used_manual',
          details: `Dashboard user — using stored auth: ${Object.keys(manualHeaders).join(', ')}`,
        });
      } else if (conn.authType && conn.authType !== 'none') {
        // Auth type set but no value stored → still try client headers as fallback
        const clientAuthHeaders = this.extractClientAuthHeaders(clientContext.headers);
        Object.assign(headers, clientAuthHeaders);
        decisions.push({
          type: 'used_client',
          details: `Dashboard user — no stored value for authType "${conn.authType}", falling back to client auth`,
        });
      }
    }

    return {
      headers,
      body: clientContext.body,
      queryParams: clientContext.queryParams,
      pathParams: clientContext.pathParams,
      decisions,
      callerType,
    };
  }

  enhancedAuthHeaders(
    conn: Connection,
    clientHeaders: Record<string, string> = {},
  ): { headers: Record<string, string>; decisions: AuthDecision[] } {
    const resolved = this.resolveRequest(conn, { headers: clientHeaders });
    return { headers: resolved.headers, decisions: resolved.decisions };
  }

  private detectCallerType(
    clientHeaders: Record<string, string>,
    conn: Connection,
  ): 'dashboard' | 'external_client' {
    const keys = Object.keys(clientHeaders).map(k => k.toLowerCase());

    if (keys.includes('authorization')) return 'external_client';

    // Has API key header → external client
    const expectedApiKeyHeader = this.getExpectedApiKeyHeader(conn);
    if (expectedApiKeyHeader && keys.includes(expectedApiKeyHeader.toLowerCase())) {
      return 'external_client';
    }

    // Generic API key header patterns
    const hasApiKeyHeader = keys.some(k =>
      k.match(/^x?-?api[-_]?key$/) || k.includes('api_key')
    );
    if (hasApiKeyHeader) return 'external_client';

    // Has X-Client-Type header explicitly set
    const clientType = clientHeaders['x-client-type']?.toLowerCase();
    if (clientType === 'external') return 'external_client';
    if (clientType === 'dashboard') return 'dashboard';

    return 'dashboard'; // default → dashboard
  }
  
  private buildManualAuthHeaders(conn: Connection): Record<string, string> {
    if (!conn.authConfig || conn.authType === 'none') return {};

    try {
      const auth = JSON.parse(conn.authConfig);
      const manual: Record<string, string> = {};

      switch (conn.authType) {
        case AuthType.bearer:
          if (auth.token) manual['Authorization'] = `Bearer ${auth.token}`;
          break;
        case AuthType.api_key:
          if (auth.key) manual[auth.headerName ?? 'X-API-Key'] = auth.key;
          break;
        case AuthType.basic:
          if (auth.username && auth.password) {
            const encoded = Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
            manual['Authorization'] = `Basic ${encoded}`;
          }
          break;
        case AuthType.oauth2:
          if (auth.access_token) manual['Authorization'] = `Bearer ${auth.access_token}`;
          break;
      }

      return manual;
    } catch (e) {
      this.logger.error(`Failed to parse authConfig for ${conn.name}: ${e.message}`);
      return {};
    }
  }

  private extractClientAuthHeaders(
    headers: Record<string, string>,
    expectedApiKeyHeader?: string,
  ): Record<string, string> {
    const authHeaders: Record<string, string> = {};
    const keys = Object.keys(headers);

    const authHeader = keys.find(k => k.toLowerCase() === 'authorization');
    if (authHeader && this.validateAuthHeader(authHeader, headers[authHeader])) {
      authHeaders[authHeader] = headers[authHeader];
    }

    if (expectedApiKeyHeader) {
      const match = keys.find(k => k.toLowerCase() === expectedApiKeyHeader.toLowerCase());
      if (match && headers[match]?.length > 0) {
        authHeaders[match] = headers[match];
      }
    }

    const apiKeyHeader = keys.find(k =>
      k.toLowerCase().match(/^x?-?api[-_]?key$/) ||
      k.toLowerCase().includes('api_key')
    );
    
    if (apiKeyHeader && headers[apiKeyHeader]?.length > 0) {
      authHeaders[apiKeyHeader] = headers[apiKeyHeader];
    }

    return authHeaders;
  }

  private getExpectedApiKeyHeader(conn: Connection): string | undefined {
    if (conn.authType !== AuthType.api_key || !conn.authConfig) return undefined;
    try {
      const auth = JSON.parse(conn.authConfig);
      return auth.headerName ?? undefined;
    } catch {
      return undefined;
    }
  }

  private validateAuthHeader(key: string, value: string): boolean {
    if (!value || value.length < 5) return false;
    if (key.toLowerCase() === 'authorization' && value.startsWith('Bearer ')) return true;
    if (value.startsWith('Basic ') && /^[A-Za-z0-9+/]*={0,2}$/.test(value.slice(6))) return true;
    return true;
  }
}