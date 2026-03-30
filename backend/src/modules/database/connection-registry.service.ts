import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Connection, ConnectionType } from '../connections/connection.entity';
import { DbAdapter } from './adapters/db-adapter.interface';

import { GatewayException } from '../exceptions/gateway.exception';
import { ErrorCode } from '../exceptions/error-codes.enum';
import { PostgresAdapter } from './adapters/postgres.adapter';
import { MysqlAdapter } from './adapters/mysql.adapter';
import { MongoAdapter } from './adapters/mongodb.adapter';

@Injectable()
export class ConnectionRegistryService implements OnModuleInit {
  private readonly logger = new Logger(ConnectionRegistryService.name);
  private adapters = new Map<string, DbAdapter | null>();

  constructor(
    @InjectRepository(Connection)
    private connectionRepository: Repository<Connection>,
  ) {}

  async onModuleInit() {
    const dbConnections = await this.connectionRepository.find({
      where: { type: ConnectionType.DATABASE, isActive: true },
    });

    for (const conn of dbConnections) {
      await this.initializeAdapter(conn);
    }

    this.logger.log(`DB Registry ready. Active connections: ${Array.from(this.adapters.keys()).length}`);
  }

  /** Register or re-register a connection dynamically (called when connection is created/updated) */
  async registerConnection(conn: Connection): Promise<void> {
    // Disconnect existing adapter if present
    const existing = this.adapters.get(conn.name);
    if (existing) {
      try { await existing.disconnect(); } catch {}
    }
    await this.initializeAdapter(conn);
  }

  private async initializeAdapter(conn: Connection): Promise<void> {
    try {
      const adapter = this.createAdapter(conn);
      await adapter.connect();
      this.adapters.set(conn.name, adapter);
      this.logger.log(`✅ DB adapter initialized: ${conn.name} (${conn.dbDriver})`);
    } catch (error) {
      this.logger.error(`❌ Failed to initialize DB ${conn.name}: ${error.message}`);
      this.adapters.set(conn.name, null);
    }
  }

  resolve(connectionName: string): DbAdapter {
    const adapter = this.adapters.get(connectionName);
    if (adapter === undefined) {
      throw new GatewayException(
        ErrorCode.DB_CONNECTION_NOT_FOUND,
        `DB connection '${connectionName}' not registered. Available: ${Array.from(this.adapters.keys()).join(', ') || '(none)'}`
      );
    }
    if (adapter === null) {
      throw new GatewayException(
        ErrorCode.DB_CONNECTION_FAILED,
        `DB connection '${connectionName}' failed to initialize. Check the connection string and DB credentials.`
      );
    }
    return adapter;
  }

  getDbType(connectionName: string): 'postgres' | 'mysql' | 'mongodb' {
    // Find the cached adapter's connection type based on name
    const conn = this.getConnectionMeta(connectionName);
    const driver = conn?.dbDriver?.toLowerCase() ?? '';
    if (driver.includes('mysql')) return 'mysql';
    if (driver.includes('mongo')) return 'mongodb';
    return 'postgres';
  }

  private connMeta = new Map<string, Connection>();

  private getConnectionMeta(name: string): Connection | undefined {
    return this.connMeta.get(name);
  }

  private createAdapter(conn: Connection): DbAdapter {
    this.connMeta.set(conn.name, conn);
    const driver = conn.dbDriver?.toLowerCase();

    switch (driver) {
      case 'postgres':
      case 'postgresql':
        return new PostgresAdapter(conn);
      case 'mysql':
        return new MysqlAdapter(conn);
      case 'mongodb':
      case 'mongo':
        return new MongoAdapter(conn);
      default:
        throw new Error(`Unsupported dbDriver: ${driver}`);
    }
  }

  getStatus(): { [name: string]: string } {
    return Object.fromEntries(
      Array.from(this.adapters.entries()).map(([name, adapter]) => [
        name,
        adapter ? 'active' : 'failed',
      ])
    );
  }
}
