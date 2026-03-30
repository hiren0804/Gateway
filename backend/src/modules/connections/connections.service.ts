import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import axios from 'axios';
import { Connection, AuthType, ConnectionType } from './connection.entity';
import { CreateConnectionDto, UpdateConnectionDto } from './connection.dto';
import { ConnectionRegistryService } from '../database/connection-registry.service';

@Injectable()
export class ConnectionsService {
  constructor(
    @InjectRepository(Connection)
    private readonly repo: Repository<Connection>,
    private readonly dbRegistry: ConnectionRegistryService,
  ) {}

  findAll() {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: string) {
    const conn = await this.repo.findOne({ where: { id }, relations: ['sources'] });
    if (!conn) throw new NotFoundException(`Connection ${id} not found`);
    return conn;
  }

  async create(dto: CreateConnectionDto) {
    const conn = this.repo.create(dto);
    const saved = await this.repo.save(conn);
    // Auto-register DB connections in the registry
    if (saved.type === ConnectionType.DATABASE) {
      await this.dbRegistry.registerConnection(saved);
    }
    return saved;
  }

  async update(id: string, dto: UpdateConnectionDto) {
    await this.findOne(id);
    await this.repo.update(id, dto);
    const updated = await this.findOne(id);
    // Re-register if it's a DB connection (connection string may have changed)
    if (updated.type === ConnectionType.DATABASE) {
      await this.dbRegistry.registerConnection(updated);
    }
    return updated;
  }

  async remove(id: string) {
    const conn = await this.findOne(id);
    return this.repo.remove(conn);
  }

  async testConnection(id: string, endpoint?: string) {
    const conn = await this.findOne(id);
    const startTime = Date.now();

    if (conn.type === ConnectionType.DATABASE) {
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
    const headers = this.buildHeaders(conn);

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
        status: err.response?.status ?? 0,
        latencyMs: Date.now() - startTime,
        error: err.message,
      };
    }
  }

  buildHeaders(conn: Connection): Record<string, string> {
    let headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (conn.defaultHeaders) {
      try { headers = { ...headers, ...JSON.parse(conn.defaultHeaders) }; } catch {}
    }

    if (conn.authConfig) {
      try {
        const auth = JSON.parse(conn.authConfig);
        if (conn.authType === AuthType.BEARER) {
          headers['Authorization'] = `Bearer ${auth.token}`;
        } else if (conn.authType === AuthType.API_KEY) {
          headers[auth.headerName ?? 'X-API-Key'] = auth.key;
        } else if (conn.authType === AuthType.BASIC) {
          const encoded = Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
          headers['Authorization'] = `Basic ${encoded}`;
        }
      } catch {}
    }

    return headers;
  }
}
