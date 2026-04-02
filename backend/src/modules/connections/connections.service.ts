import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Connection, ConnectionType, AuthType } from '@prisma/client';
import axios from 'axios';
import { CreateConnectionDto, UpdateConnectionDto } from './connection.dto';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { ProxyAuthMiddleware, AuthDecision, ProxyRequestContext, ResolvedProxyRequest } from '../proxy/proxy-auth.middleware';

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dbRegistry: ConnectionRegistryService,
    private readonly proxyAuthMiddleware: ProxyAuthMiddleware,
  ) { }

  async findAll() {
    return this.prisma.connection.findMany({
      orderBy: { createdAt: 'desc' }
    });
  }

  async findOne(id: string) {
    const conn = await this.prisma.connection.findUnique({
      where: { id },
      include: { sources: true }
    });
    if (!conn) throw new NotFoundException(`Connection ${id} not found`);
    return conn;
  }

  async create(dto: CreateConnectionDto) {
    console.log(dto);

    const conn = await this.prisma.connection.create({
      data: dto
    });
    // Auto-register DB connections in the registry
    if (conn.type === ConnectionType.database) {
      await this.dbRegistry.registerConnection(conn);
    }
    return conn;
  }

  async update(id: string, dto: UpdateConnectionDto) {
    await this.findOne(id);
    const updated = await this.prisma.connection.update({
      where: { id },
      data: dto
    });
    // Re-register if it's a DB connection (connection string may have changed)
    if (updated.type === ConnectionType.database) {
      await this.dbRegistry.registerConnection(updated);
    }
    return updated;
  }

  async remove(id: string) {
    await this.prisma.connection.delete({ where: { id } });
    return { id };
  }

  async testConnection(id: string, endpoint?: string) {
    const conn = await this.findOne(id);
    const startTime = Date.now();

    if (conn.type === ConnectionType.database) {
      try {
        // Ensure adapter is registered/connected
        await this.dbRegistry.registerConnection(conn);
        this.dbRegistry.resolve(conn.name);
        return {
          success: true,
          message: `${conn.dbDriver} connection '${conn.name}' is healthy`,
          latencyMs: Date.now() - startTime,
        };
      } catch (err) {
        return {
          success: false,
          error: err.message,
          latencyMs: Date.now() - startTime,
        };
      }
    }

    // HTTP test
    const url = endpoint ? `${conn.baseUrl}${endpoint}` : conn.baseUrl;
    const authResult = this.buildHeaders(conn);
    const headers = authResult.headers;

    try {
      const response = await axios.get(url, { headers, timeout: 8000 });
      return {
        success: true,
        status: response.status,
        latencyMs: Date.now() - startTime,
        sample: JSON.stringify(response.data).slice(0, 500),
      };
    } catch (err) {
      return {
        success: false,
        status: (err as any).response?.status ?? 0,
        latencyMs: Date.now() - startTime,
        error: (err as any).message,
      };
    }
  }

  buildHeaders(
    conn: Connection,
    clientContext: ProxyRequestContext = { headers: {} },
  ): ResolvedProxyRequest {
    return this.proxyAuthMiddleware.resolveRequest(conn, clientContext);
  }
}
