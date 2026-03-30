import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import axios from 'axios';
import { Source } from './source.entity';
import { ConnectionsService } from '../connections/connections.service';
import { ConnectionRegistryService } from '../database/connection-registry.service';
import { DatabaseExecutorService } from '../database/database-executor.service';
import { CreateSourceDto, UpdateSourceDto } from './source.dto';
import { ConnectionType } from '../connections/connection.entity';

function flattenKeys(obj: any, prefix = ''): Array<{ key: string; type: string }> {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj).flatMap(([k, v]) => {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      return [{ key: fullKey, type: 'object' }, ...flattenKeys(v, fullKey)];
    }
    if (Array.isArray(v)) {
      const sample = v[0];
      const fields = [{ key: fullKey, type: 'array' }];
      if (sample && typeof sample === 'object') fields.push(...flattenKeys(sample, `${fullKey}[]`));
      return fields;
    }
    return [{ key: fullKey, type: typeof v }];
  });
}

@Injectable()
export class SourcesService {
  constructor(
    @InjectRepository(Source) private readonly repo: Repository<Source>,
    private readonly connectionsService: ConnectionsService,
    private readonly dbExecutor: DatabaseExecutorService,
  ) { }

  async getTables(connectionId: string): Promise<string[]> {
    const conn = await this.connectionsService.findOne(connectionId);
    return this.dbExecutor.listTables(conn.name);
  }

  findAll(connectionId?: string) {
    const where = connectionId ? { connectionId } : {};
    return this.repo.find({ where, relations: ['connection'], order: { createdAt: 'DESC' } });
  }

  async findOne(id: string) {
    const src = await this.repo.findOne({ where: { id }, relations: ['connection'] });
    if (!src) throw new NotFoundException(`Source ${id} not found`);
    return src;
  }

  async create(dto: CreateSourceDto) {
    await this.connectionsService.findOne(dto.connectionId);
    const src = this.repo.create(dto);
    return this.repo.save(src);
  }

  async update(id: string, dto: UpdateSourceDto) {
    await this.findOne(id);
    await this.repo.update(id, dto);
    return this.findOne(id);
  }

  async remove(id: string) {
    const src = await this.findOne(id);
    return this.repo.remove(src);
  }

  /** Execute exact user query and detect schema from actual results */
  async introspect(id: string) {
    const src = await this.findOne(id);
    const conn = src.connection;

    if (conn.type === 'database') {
      if (!src.dbQuery) throw new NotFoundException('dbQuery required for database sources');

      // Execute user's exact query
      const result = await this.dbExecutor.execute(conn.name, src.dbQuery, {});

      // Ensure array format
      const rows = Array.isArray(result) ? result : [result];

      // Schema from first row sample
      const sample = rows.length > 0 ? rows[0] : {};
      const schema = flattenKeys(sample);

      // Persist detected schema
      await this.repo.update(id, { responseSchema: JSON.stringify(schema) });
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
      // HTTP logic (unchanged)
      const url = `${conn.baseUrl}${src.path ?? ''}`;
      const headers = this.connectionsService.buildHeaders(conn);

      let extraHeaders = {};
      try { extraHeaders = src.headers ? JSON.parse(src.headers) : {}; } catch { }

      let params = {};
      try { params = src.queryParams ? JSON.parse(src.queryParams) : {}; } catch { }

      const response = await axios.request({
        method: src.method,
        url,
        headers: { ...headers, ...extraHeaders },
        params,
        timeout: 10000,
      });

      const data = response.data;
      const sample = Array.isArray(data) ? data[0] : data;
      const schema = flattenKeys(sample ?? data);

      await this.repo.update(id, { responseSchema: JSON.stringify(schema) });

      return {
        status: response.status,
        schema,
        sample: Array.isArray(data) ? data.slice(0, 2) : data,
      };
    }
  }
}

