import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne,
  CreateDateColumn, UpdateDateColumn, JoinColumn
} from 'typeorm';
import { Connection } from '../connections/connection.entity';

@Entity('endpoints')
export class Endpoint {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string; // Internal identifier for frontend ease

  @Column()
  connectionId: string;

  @ManyToOne(() => Connection, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'connectionId' })
  connection: Connection;

  @Column()
  internalPath: string; // User's requested custom middleware routing path

  @Column()
  externalPath: string; // The URL path added exactly to the connection baseUrl

  @Column({ default: 'GET' })
  method: string;

  @Column({ default: 'sync' })
  mode: string;


  @Column({ type: 'simple-json', nullable: true })
  requestSchema: any;

  @Column({ type: 'simple-json', nullable: true })
  responseSchema: any;

@Column({ nullable: true })
  targetType: string;

  @Column({ type: 'text', nullable: true })
  databaseQuery: string; // "SELECT * FROM users WHERE status = :status"

  @CreateDateColumn()
  createdAt: Date;

@UpdateDateColumn()
  updatedAt: Date;

  /** Strip all unmapped fields from response (default: true) */
@Column({ default: true })
  strictOutput: boolean;

  /** Skip gateway envelope wrapper (default: false) */
  @Column({ default: false })
  noEnvelope: boolean;
}


