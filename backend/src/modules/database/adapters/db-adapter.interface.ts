export interface DbAdapter {
    connect(): Promise<void>;
    execute(query: any, params?: any[]): Promise<any[]>;
    executeRaw(rawQuery: any, params?: Record<string, any>): Promise<any[]>;
    listTables(): Promise<string[]>;
    disconnect(): Promise<void>;
}
