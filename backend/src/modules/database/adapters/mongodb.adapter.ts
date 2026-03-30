import { Injectable, Logger } from '@nestjs/common';
import { MongoClient, Db } from 'mongodb';
import { DbAdapter } from './db-adapter.interface';
import { Connection } from '../../connections/connection.entity';

@Injectable()
export class MongoAdapter implements DbAdapter {
    private readonly logger = new Logger(MongoAdapter.name);
    private client: MongoClient | null = null;
    private db: Db | null = null;

    constructor(private conn: Connection) { }

    async connect(): Promise<void> {
        if (this.client) return;

        if (!this.conn?.dbConnectionString) {
            throw new Error('MongoDB connection string required');
        }

        this.client = new MongoClient(this.conn.dbConnectionString);

        try {
            await this.client.connect();
            this.db = this.client.db();

            await this.db.command({ ping: 1 });

            this.logger.log(`MongoDB connected: ${this.conn.name}`);
        } catch (error) {
            this.client = null;
            this.db = null;
            throw error;
        }
    }

    async execute(query: any): Promise<any> {
        // this.logger.debug('Mongo execute', JSON.parse(query));
        if (!this.db) {
            throw new Error('Adapter not connected');
        }

        const { collection, operation = "find", filter = {}, data = {}, pipeline = [] } = JSON.parse(query);

        if (!collection) {
            throw new Error("MongoDB collection is required");
        }
        if (operation !== "find") {
            this.logger.warn("Schema introspection should use find queries");
        }
        const col = this.db.collection(collection);

        switch (operation) {

            case "find":
                return await col.find(filter).toArray();

            case "insertOne":
                const r1 = await col.insertOne(data);
                return [r1];

            case "insertMany":
                const r2 = await col.insertMany(data);
                return [r2];

            case "updateOne":
                const r3 = await col.updateOne(filter, { $set: data });
                return [r3];

            case "deleteOne":
                const r4 = await col.deleteOne(filter);
                return [r4];

            case "aggregate":
                return await col.aggregate(pipeline).toArray();

            default:
                throw new Error(`Unsupported MongoDB operation: ${operation}`);
        }
    }
    async executeRaw(rawQuery: string | object, params: Record<string, any> = {}): Promise<any[]> {
        if (!this.db) {
            throw new Error('Adapter not connected');
        }

        let cmd: any;
        if (typeof rawQuery === 'string') {
            try {
                cmd = JSON.parse(rawQuery);
            } catch {
                throw new Error('Raw Mongo query must be valid JSON string');
            }
        } else {
            cmd = rawQuery;
        }

        // Simple param interpolation for Mongo ops
        cmd = JSON.parse(JSON.stringify(cmd).replace(/\$(\w+)/g, (match, key) => {
            const val = params[key];
            return val !== undefined ? JSON.stringify(val) : match;
        }));

        // Extract collection & operation
        const collectionName = cmd.collection || cmd.find?.collection || Object.keys(cmd)[0];
        const collection = this.db.collection(collectionName as string);

        if (cmd.find) {
            // Find operation
            return await collection.find(cmd.filter || {}).toArray();
        } else if (cmd.aggregate) {
            // Aggregate pipeline (params in pipeline)
            return await collection.aggregate(cmd.aggregate).toArray();
        } else if (cmd.countDocuments) {
            return [await collection.countDocuments(cmd.filter || {})];
        }

        // Default: command
        const result = await this.db.command(cmd);
        return result.cursor ? await collection.find().limit(100).toArray() : [result];
    }

    async listTables(): Promise<string[]> {
        if (!this.db) {
            throw new Error('Adapter not connected');
        }

        const collections = await this.db.listCollections().toArray();
        return collections.map(col => col.name);
    }

    async disconnect(): Promise<void> {
        if (this.client) {
            await this.client.close();
            this.client = null;
            this.db = null;

            this.logger.log(`MongoDB disconnected: ${this.conn.name}`);
        }
    }
}
