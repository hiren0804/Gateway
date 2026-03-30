import { Injectable, Logger } from '@nestjs/common';
import { AsyncJobService } from './async-job.service';
import { ProxyService } from '../proxy/proxy.service';
import { AsyncJob } from './async-job.entity';

/**
 * Worker that processes queued async jobs.
 * Runs in the same process (no external queue needed),
 * executing proxy calls and persisting results.
 */
@Injectable()
export class AsyncJobWorkerService {
  private readonly logger = new Logger(AsyncJobWorkerService.name);

  constructor(
    private readonly jobService: AsyncJobService,
    private readonly proxyService: ProxyService,
  ) {}

  async processJob(jobId: string): Promise<void> {
    const job = await this.jobService.getJob(jobId);
    await this.jobService.markRunning(jobId);
    const startTime = Date.now();

    let payload: any = {};
    try {
      payload = job.requestPayload ? JSON.parse(job.requestPayload) : {};
    } catch {}

    try {
      let result: any;

      if (job.targetType === 'endpoint') {
        result = await this.proxyService.executeByEndpoint(job.targetId, payload);
      } else if (job.targetType === 'profile') {
        result = await this.proxyService.executeByProfile(job.targetId, payload);
      } else {
        throw new Error(`Unknown targetType: ${job.targetType}`);
      }

      const latencyMs = Date.now() - startTime;
      await this.jobService.markSuccess(jobId, result, latencyMs);
      this.logger.log(`✅ Job ${jobId} completed in ${latencyMs}ms`);
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      await this.jobService.markFailed(jobId, err.message, latencyMs);
      this.logger.error(`❌ Job ${jobId} failed: ${err.message}`);
    }
  }
}
