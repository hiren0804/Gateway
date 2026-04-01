import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import axios from 'axios';
import { ConnectionsService } from '../connections/connections.service';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { CreateSourceDto, UpdateSourceDto } from './source.dto';
import { SchemaField, flattenKeys, inferRequestSchema, generateBodyTemplate } from '../../common/schema.utils';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';


@Injectable()
export class SourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionsService: ConnectionsService,
    private readonly dbExecutor: DatabaseExecutorService,
  ) { }

  async getTables(connectionId: string): Promise<string[]> {
    const conn = await this.connectionsService.findOne(connectionId);
    return this.dbExecutor.listTables(conn.name);
  }

  async findAll(connectionId?: string) {
    const where = connectionId ? { connectionId } : {};
    return this.prisma.source.findMany({ 
      where,
      include: { connection: true },
      orderBy: { createdAt: 'desc' }
    });
  }

  async findOne(id: string) {
    const src = await this.prisma.source.findUnique({ 
      where: { id },
      include: { connection: true }
    });
    if (!src) throw new NotFoundException(`Source ${id} not found`);
    return src;
  }

  async create(dto: CreateSourceDto) {
    await this.connectionsService.findOne(dto.connectionId);
    return this.prisma.source.create({
      data: dto,
      include: { connection: true }
    });
  }

  async update(id: string, dto: UpdateSourceDto) {
    await this.findOne(id);
    return this.prisma.source.update({
      where: { id },
      data: dto,
      include: { connection: true }
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.source.delete({ where: { id } });
  }

  /** Execute exact user query and detect schema from actual results */
  async introspect(id: string, clientHeadersStr?: string) {
    const src = await this.findOne(id);
    const conn = src.connection;

    let clientHeaders: Record<string, string> = {};
    if (clientHeadersStr) {
      try {
        clientHeaders = JSON.parse(clientHeadersStr);
      } catch (e) {
        console.warn('Invalid clientHeaders JSON:', clientHeadersStr);
      }
    }

    if (conn.type === 'database') {
      if (!src.dbQuery) throw new NotFoundException('dbQuery required for database sources');

      // Execute user's exact query
      const result = await this.dbExecutor.execute(conn.name, src.dbQuery, {});

      // Ensure array format
      const rows = Array.isArray(result) ? result : [result];

      // Schema from first row sample
      const sample = rows.length > 0 ? rows[0] : {};
      const schema = flattenKeys(sample) as SchemaField[];

      // Persist detected schema
      await this.prisma.source.update({
        where: { id },
        data: { responseSchema: JSON.stringify(schema) }
      });
      console.log({
        type: 'database',
        schema,
        sample: rows.slice(0, 2),
        rowCount: rows.length,
      })
      return {
        type: 'database',
        schema,
        sample: rows.slice(0, 2),
        rowCount: rows.length,
        info: `Executed query ✓ Schema from ${Object.keys(sample).length} fields (${rows.length} rows)`,
      };
    } else {
      // HTTP logic WITH client headers support
      const url = `${conn.baseUrl}${src.path ?? ''}`;
      const authResult = this.connectionsService.buildHeaders(conn, clientHeaders);
      const headers = authResult.headers;

      let extraHeaders: Record<string, any> = {};
      try { extraHeaders = src.headers ? JSON.parse(src.headers) : {}; } catch { }

      let params: Record<string, any> = {};
      try { params = src.queryParams ? JSON.parse(src.queryParams) : {}; } catch { }

      const response = await axios.request({
        method: src.method || 'GET',
        url,
        headers: { ...headers, ...extraHeaders } as any,
        params,
        timeout: 10000,
      });

      const data = response.data;
      const sample = Array.isArray(data) ? data[0] : data;
      const schema = flattenKeys(sample) as SchemaField[];

      await this.prisma.source.update({
        where: { id },
        data: { responseSchema: JSON.stringify(schema) }
      });

      return {
        status: response.status,
        schema,
        sample: Array.isArray(data) ? data.slice(0, 2) : data,
        usedClientHeaders: Object.keys(clientHeaders).length > 0,
      };
    }
  }

  /**
   * Auto-detect request schema from sample request body JSON
   * For POST/PUT/PATCH sources - stores detected schema in requestSchema field
   */
  async introspectRequest(id: string, sampleRequestStr?: string) {
    const src = await this.findOne(id);
    
    if (!['POST', 'PUT', 'PATCH'].includes(src.method || '')) {
      throw new NotFoundException('Request introspection only supported for POST/PUT/PATCH methods');
    }

    let sampleRequest: any = {};
    if (sampleRequestStr) {
      try {
        sampleRequest = JSON.parse(sampleRequestStr);
      } catch (e) {
        throw new NotFoundException('Invalid sampleRequest JSON');
      }
    }

    if (Object.keys(sampleRequest).length === 0) {
      throw new NotFoundException('Provide sample request body JSON for schema detection');
    }

    const schema = inferRequestSchema(sampleRequest);
    
    // Persist detected request schema
    const updated = await this.prisma.source.update({
      where: { id },
      data: { 
        requestSchema: JSON.stringify(schema),
        sampleRequest: sampleRequestStr
      },
      include: { connection: true }
    });

    return {
      type: 'request',
      method: src.method,
      schema,
      sampleRequest,
      fieldCount: schema.length,
      info: `Request schema detected ✓ ${schema.length} fields from sample`,
      updatedSource: updated
    };
  }

  /**
   * Generate default request body template from detected schema
   */
  async generateTemplate(id: string, method: HttpMethod = 'POST'): Promise<string> {
    const src = await this.findOne(id);
    
    if (!src.requestSchema) {
      throw new NotFoundException('No requestSchema found - run introspectRequest() first');
    }

    let schema: SchemaField[];
    try {
      schema = JSON.parse(src.requestSchema);
    } catch {
      throw new NotFoundException('Invalid requestSchema JSON');
    }

    const template = generateBodyTemplate(schema, method as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE');
    
    // Persist template
    await this.prisma.source.update({
      where: { id },
      data: { bodyTemplate: template }
    });

    return template;
  }
}
