import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, ManyToOne, OneToMany,
} from 'typeorm';
import { Connection } from '../connections/connection.entity';
import { MappingProfile } from '../mappings/mapping-profile.entity';

export enum HttpMethod {
  GET = 'GET', POST = 'POST', PUT = 'PUT', PATCH = 'PATCH', DELETE = 'DELETE',
}

@Entity('sources')
export class Source {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  description: string;

  @Column({ nullable: true })
  path: string; // HTTP path e.g. /api/visitors

  @Column({ type: 'text', nullable: true })
  dbQuery: string; // DB query e.g. "SELECT * FROM users WHERE id = $1"

  @Column({ type: 'varchar', default: HttpMethod.GET, nullable: true })
  method: HttpMethod;

  @Column({ type: 'varchar', nullable: true })
  dbDriver: string; // postgres, mysql, mongodb - inherits from connection

  @Column({ type: 'text', nullable: true })
  headers: string; // extra headers JSON (HTTP only)

  @Column({ type: 'text', nullable: true })
  queryParams: string; // default query params JSON (HTTP only)

  @Column({ type: 'text', nullable: true })
  bodyTemplate: string; // request body template JSON (HTTP only)

  @Column({ type: 'text', nullable: true })
  responseSchema: string; // auto-detected or manually defined field schema JSON

  @Column({ default: false })
  isMiddleware: boolean; // if true, this is YOUR middleware API

  @ManyToOne(() => Connection, (c) => c.sources, { onDelete: 'CASCADE' })
  connection: Connection;

  @Column()
  connectionId: string;

  @OneToMany(() => MappingProfile, (m) => m.mySource)
  mappingProfiles: MappingProfile[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
