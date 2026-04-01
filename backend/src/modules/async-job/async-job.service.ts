import { Injectable, NotFoundException, Logger, forwardRef, Inject } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AsyncJob, JobStatus } from '@prisma/client';

import { ProxyTesterService } from '../proxy/proxy-tester.service';

@Injectable()
export class AsyncJobService {
  private readonly logger = new Logger(AsyncJobService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => ProxyTesterService))
    private readonly proxyService: ProxyTesterService,
  ) { }

  async createJob(targetType: 'endpoint' | 'profile', targetId: string, payload: any): Promise<AsyncJob> {
    return this.prisma.asyncJob.create({
      data: {
        targetType,
        targetId,
        status: JobStatus.PENDING,
        requestPayload: JSON.stringify(payload),
      }
    });
  }

  async getJob(id: string): Promise<AsyncJob> {
    const job = await this.prisma.asyncJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException(`Job ${id} not found`);
    return job;
  }

  async listJobs(targetId?: string): Promise<AsyncJob[]> {
    const where = targetId ? { targetId } : {};
    return this.prisma.asyncJob.findMany({ 
      where, 
      orderBy: { createdAt: 'desc' },
      take: 100 
    });
  }

  async markRunning(id: string): Promise<void> {
    await this.prisma.asyncJob.update({ 
      where: { id },
      data: { status: JobStatus.RUNNING }
    });
  }

  async markSuccess(id: string, result: any, latencyMs: number): Promise<void> {
    await this.prisma.asyncJob.update({ 
      where: { id },
      data: {
        status: JobStatus.SUCCESS,
        result: JSON.stringify(result),
        latencyMs,
      }
    });
  }

  async markFailed(id: string, error: string, latencyMs: number): Promise<void> {
    await this.prisma.asyncJob.update({ 
      where: { id },
      data: {
        status: JobStatus.FAILED,
        error,
        latencyMs,
      }
    });
  }

  /** Parse and return result as object */
  getJobResult(job: AsyncJob): any {
    if (!job.result) return null;
    try { return JSON.parse(job.result); } catch { return job.result; }
  }
}
