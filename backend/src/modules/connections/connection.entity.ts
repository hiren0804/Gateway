import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, OneToMany,
} from 'typeorm';
import { Source } from '../sources/source.entity';

export enum ConnectionType {
  REST_API = 'rest_api',
  GRAPHQL = 'graphql',
  DATABASE = 'database',
  GRPC = 'grpc',
  WEBSOCKET = 'websocket',
}

export enum AuthType {
  NONE = 'none',
  API_KEY = 'api_key',
  BEARER = 'bearer',
  BASIC = 'basic',
  OAUTH2 = 'oauth2',
}

@Entity('connections')
export class Connection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  description: string;

  @Column({ type: 'varchar', default: ConnectionType.REST_API })
  type: ConnectionType;

  @Column({ nullable: true })
  baseUrl: string;

  @Column({ type: 'varchar', default: AuthType.NONE })
  authType: AuthType;

  @Column({ type: 'text', nullable: true })
  authConfig: string; // JSON stored as text (keys, tokens etc)

  @Column({ type: 'text', nullable: true })
  defaultHeaders: string; // JSON

  @Column({ nullable: true })
  dbDriver: string; // postgres | mysql | sqlite | mongodb

  @Column({ nullable: true })
  dbConnectionString: string;

  @Column({ default: true })
  isActive: boolean;

  @Column({ nullable: true })
  color: string;

  @Column({ nullable: true })
  icon: string;

  @OneToMany(() => Source, (source) => source.connection)
  sources: Source[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
