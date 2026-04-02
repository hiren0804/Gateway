import { Injectable, Logger } from '@nestjs/common';
import { Pool } from 'pg';
import { DbAdapter } from './db-adapter.interface';
import { Connection } from '@prisma/client';

@Injectable()
export class PostgresAdapter implements DbAdapter {
    private readonly logger = new Logger(PostgresAdapter.name);
    private pool: Pool | null = null;

    constructor(private conn: Connection) { }

    async connect(): Promise<void> {
        if (this.pool) return;

        if (!this.conn?.dbConnectionString) {
            throw new Error('PostgreSQL connection string required');
        }

        this.pool = new Pool({
            connectionString: this.conn.dbConnectionString,
        });

        try {
            const client = await this.pool.connect();
            await client.query('SELECT 1');
            client.release();

            this.logger.log(`PostgreSQL connected: ${this.conn.name}`);
        } catch (error) {
            this.pool = null;
            throw error;
        }
    }

    async execute(query: string, params: any[] = []): Promise<any[]> {
        if (!this.pool) {
            throw new Error('Adapter not connected');
        }
        this.logger.debug(`PG execute: ${query}`, params);
        const result = await this.pool.query(query, params);
        return result.rows;
    }

    async executeRaw(rawQuery: string | object, params: Record<string, any> = {}): Promise<any[]> {
        if (!this.pool) {
            throw new Error('Adapter not connected');
        }
        const queryStr = typeof rawQuery === 'string' ? rawQuery : JSON.stringify(rawQuery);
        const values = Object.values(params);
        return this.execute(queryStr, values);
    }

    async listTables(): Promise<string[]> {
        if (!this.pool) {
            throw new Error('Adapter not connected');
        }

        const result = await this.pool.query(`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            ORDER BY table_name
        `);
        return result.rows.map(row => row.table_name);
    }

    async disconnect(): Promise<void> {
        if (this.pool) {
            await this.pool.end();
            this.pool = null;

            this.logger.log(`PostgreSQL disconnected: ${this.conn.name}`);
        }
    }
}
