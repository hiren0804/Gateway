import { Injectable, NotFoundException, Logger, forwardRef, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AsyncJob, JobStatus } from './async-job.entity';
import { ProxyTesterService } from '../proxy/proxy-tester.service';

@Injectable()
export class AsyncJobService {
  private readonly logger = new Logger(AsyncJobService.name);

  constructor(
    @InjectRepository(AsyncJob)
    private readonly jobRepo: Repository<AsyncJob>,

    @Inject(forwardRef(() => ProxyTesterService))
    private readonly proxyService: ProxyTesterService,
  ) { }

  async createJob(targetType: 'endpoint' | 'profile', targetId: string, payload: any): Promise<AsyncJob> {
    const job = this.jobRepo.create({
      targetType,
      targetId,
      status: JobStatus.PENDING,
      requestPayload: JSON.stringify(payload),
    });
    return this.jobRepo.save(job);
  }

  async getJob(id: string): Promise<AsyncJob> {
    const job = await this.jobRepo.findOne({ where: { id } });
    if (!job) throw new NotFoundException(`Job ${id} not found`);
    return job;
  }

  async listJobs(targetId?: string): Promise<AsyncJob[]> {
    const where = targetId ? { targetId } : {};
    return this.jobRepo.find({ where, order: { createdAt: 'DESC' }, take: 100 });
  }

  async markRunning(id: string): Promise<void> {
    await this.jobRepo.update(id, { status: JobStatus.RUNNING });
  }

  async markSuccess(id: string, result: any, latencyMs: number): Promise<void> {
    await this.jobRepo.update(id, {
      status: JobStatus.SUCCESS,
      result: JSON.stringify(result),
      latencyMs,
    });
  }

  async markFailed(id: string, error: string, latencyMs: number): Promise<void> {
    await this.jobRepo.update(id, {
      status: JobStatus.FAILED,
      error,
      latencyMs,
    });
  }

  /** Parse and return result as object */
  getJobResult(job: AsyncJob): any {
    if (!job.result) return null;
    try { return JSON.parse(job.result); } catch { return job.result; }
  }
}
