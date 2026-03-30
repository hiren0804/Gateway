import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('proxy_logs')
export class ProxyLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  profileId: string;

  @Column({ nullable: true })
  url: string;

  @Column({ nullable: true })
  method: string;

  @Column({ default: 0 })
  externalStatus: number;

  @Column({ default: 0 })
  latencyMs: number;

  @Column({ default: true })
  success: boolean;

  @Column({ nullable: true })
  endpointId: string;

  @Column({ nullable: true })
  error: string;

  @CreateDateColumn()
  createdAt: Date;
}
