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
  header?: string;
}

@Injectable()
export class ProxyAuthMiddleware {
  private readonly logger = new Logger(ProxyAuthMiddleware.name);

  enhancedAuthHeaders(
    conn: Connection,
    clientHeaders: Record<string, string> = {},
  ): { headers: Record<string, string | string[]>; decisions: AuthDecision[] } {
    const decisions: AuthDecision[] = [];
    let headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (conn.defaultHeaders) {
      try {
        const defaults = JSON.parse(conn.defaultHeaders);
        Object.assign(headers, defaults);
        decisions.push({ type: 'added_default', details: 'defaultHeaders parsed' });
      } catch (e) {
        this.logger.warn(`Invalid defaultHeaders JSON for conn ${conn.id}: ${e.message}`);
      }
    }

    const priority = (conn as any).authPriority || AuthPriority.MANUAL_FIRST;
    const manualAuthHeaders = this.buildManualAuthHeaders(conn);

    const expectedApiKeyHeader: string | undefined = (manualAuthHeaders as any).__expectedApiKeyHeader;
    delete (manualAuthHeaders as any).__expectedApiKeyHeader;

    const clientAuthHeaders = this.extractClientAuthHeaders(clientHeaders, expectedApiKeyHeader);

    const authTypeSetButNoValue =
      conn.authType &&
      conn.authType !== 'none' &&
      Object.keys(manualAuthHeaders).length === 0;

    if (authTypeSetButNoValue) {
      this.logger.debug(`[Auth] authType="${conn.authType}" configured but no value set — falling back to client headers`);
      decisions.push({
        type: 'used_client',
        details: `authType "${conn.authType}" has no manual value, using client-provided auth`,
      });
      Object.assign(headers, clientAuthHeaders);
      return { headers, decisions };
    }

    if (Object.keys(manualAuthHeaders).length > 0) {
      decisions.push({ type: 'used_manual', details: Object.keys(manualAuthHeaders).join(', ') });
    }
    if (Object.keys(clientAuthHeaders).length > 0) {
      decisions.push({ type: 'used_client', details: Object.keys(clientAuthHeaders).join(', ') });
    }

    switch (priority) {
      case AuthPriority.MANUAL:
        Object.assign(headers, manualAuthHeaders);
        if (Object.keys(clientAuthHeaders).length > 0) {
          decisions.push({ type: 'ignored_client', details: 'manual priority ignores client auth' });
        }
        break;

      case AuthPriority.CLIENT:
        Object.assign(headers, clientAuthHeaders);
        if (Object.keys(manualAuthHeaders).length > 0) {
          decisions.push({ type: 'ignored_manual', details: 'client priority ignores manual auth' });
        }
        break;

      case AuthPriority.MANUAL_FIRST:
        Object.assign(headers, manualAuthHeaders);
        Object.assign(headers, clientAuthHeaders); // client overrides manual
        decisions.push({ type: 'validated', details: 'manual_first: client auth overrides manual' });
        break;

      case AuthPriority.CLIENT_FIRST:
        Object.assign(headers, clientAuthHeaders);
        const nonConflictManual = Object.fromEntries(
          Object.entries(manualAuthHeaders).filter(([k]) => !(k in clientAuthHeaders))
        );
        Object.assign(headers, nonConflictManual);
        decisions.push({ type: 'validated', details: 'client_first: manual non-conflicting added' });
        break;

      default:
        Object.assign(headers, manualAuthHeaders, clientAuthHeaders);
    }

    this.logger.debug(`Auth decisions for conn ${conn.name}: ${JSON.stringify(decisions.map(d => d.details))}`);
    return { headers, decisions };
  }

  private buildManualAuthHeaders(conn: Connection): Record<string, string> {
    if (!conn.authConfig || conn.authType === 'none') return {};

    try {
      const auth = JSON.parse(conn.authConfig);
      const manual: Record<string, string> = {};

      switch (conn.authType) {
        case AuthType.bearer:
          // ✅ Only set if token actually exists
          if (auth.token) {
            manual['Authorization'] = `Bearer ${auth.token}`;
          }
          // If no token, signal that client should provide it
          // by NOT setting the header — client passthrough will handle it
          break;

        case AuthType.api_key:
          // ✅ Only set if key actually exists
          if (auth.key) {
            manual[auth.headerName ?? 'X-API-Key'] = auth.key;
          }
          // Store the expected header name so client passthrough knows which header to look for
          else if (auth.headerName) {
            (manual as any).__expectedApiKeyHeader = auth.headerName;
          }
          break;

        case AuthType.basic:
          if (auth.username && auth.password) {
            const encoded = Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
            manual['Authorization'] = `Basic ${encoded}`;
          }
          break;

        case AuthType.oauth2:
          if (auth.access_token) {
            manual['Authorization'] = `Bearer ${auth.access_token}`;
          }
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
    expectedApiKeyHeader?: string  // ✅ new param
  ): Record<string, string> {
    const authHeaders: Record<string, string> = {};
    const keys = Object.keys(headers);

    // Authorization header
    const authHeader = keys.find(k => k.toLowerCase() === 'authorization');
    if (authHeader) {
      const val = headers[authHeader];
      if (this.validateAuthHeader(authHeader, val)) {
        authHeaders[authHeader] = val;
      }
    }

    // ✅ Check the specific expected header name first (e.g. "X-Custom-Api-Key")
    if (expectedApiKeyHeader) {
      const match = keys.find(k => k.toLowerCase() === expectedApiKeyHeader.toLowerCase());
      if (match && headers[match]?.length > 0) {
        authHeaders[match] = headers[match];
      }
    }

    // Fallback: generic API key header detection
    const apiKeyHeader = keys.find(k =>
      k.toLowerCase().match(/^x?-?api[-_]?key$/) ||
      k.toLowerCase().includes('api_key')
    );
    if (apiKeyHeader && headers[apiKeyHeader]?.length > 0) {
      authHeaders[apiKeyHeader] = headers[apiKeyHeader];
    }

    return authHeaders;
  }

  private validateAuthHeader(key: string, value: string): boolean {
    if (!value || value.length < 5) return false;

    // Bearer: "Bearer [token]"
    if (key.toLowerCase() === 'authorization' && value.startsWith('Bearer ')) return true;

    // Basic: "Basic [base64]"
    if (value.startsWith('Basic ') && /^[A-Za-z0-9+/]*={0,2}$/.test(value.slice(6))) return true;

    // API Key: non-empty
    return true;
  }
}

