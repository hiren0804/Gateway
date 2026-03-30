import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';

export enum JobStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
}

@Entity('async_jobs')
export class AsyncJob {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Which endpoint or profileId this job is for */
  @Column()
  targetType: 'endpoint' | 'profile';

  @Column()
  targetId: string;

  @Column({ type: 'varchar', default: JobStatus.PENDING })
  status: JobStatus;

  /** Serialized request options (body, queryParams, headers) */
  @Column({ type: 'text', nullable: true })
  requestPayload: string;

  /** The final result JSON once job is done */
  @Column({ type: 'text', nullable: true })
  result: string;

  /** Error message if failed */
  @Column({ type: 'text', nullable: true })
  error: string;

  @Column({ nullable: true })
  latencyMs: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  completedAt: Date;
}
