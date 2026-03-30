import { Injectable, Logger } from '@nestjs/common';
import mysql from 'mysql2/promise';
import { DbAdapter } from './db-adapter.interface';
import { Connection } from '../../connections/connection.entity';

@Injectable()
export class MysqlAdapter implements DbAdapter {
    private readonly logger = new Logger(MysqlAdapter.name);
    private pool: mysql.Pool | null = null;

    constructor(private conn: Connection) { }

    async connect(): Promise<void> {
        if (this.pool) return;

        if (!this.conn?.dbConnectionString) {
            throw new Error('MySQL connection string required');
        }

        this.pool = mysql.createPool({
            uri: this.conn.dbConnectionString,
        });

        try {
            const connection = await this.pool.getConnection();
            await connection.query('SELECT 1');
            connection.release();

            this.logger.log(`MySQL connected: ${this.conn.name}`);
        } catch (error) {
            this.pool = null;
            throw error;
        }
    }

    async execute(query: string, params: any[] = []): Promise<any[]> {
        if (!this.pool) {
            throw new Error('Adapter not connected');
        }

        const [rows] = await this.pool.execute(query, params);
        return rows as any[];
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

        const [rows]: any = await this.pool.execute('SHOW TABLES');
        return rows.map(row => Object.values(row)[0] as string);
    }

    async disconnect(): Promise<void> {
        if (this.pool) {
            await this.pool.end();
            this.pool = null;

            this.logger.log(`MySQL disconnected: ${this.conn.name}`);
        }
    }
}
