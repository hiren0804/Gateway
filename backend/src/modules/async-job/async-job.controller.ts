import {
  Controller, Get, Post, Param, Body, Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { AsyncJobService } from './async-job.service';
import { AsyncJobWorkerService } from './async-job-worker.service';
import type { ApiResponse } from '../../common/response.dto';
import { successResponse } from '../../common/response.util';

@ApiTags('async-jobs')
@Controller('proxy/async')
export class AsyncJobController {
  constructor(
    private readonly jobService: AsyncJobService,
    private readonly worker: AsyncJobWorkerService,
  ) {}

  /** Submit an async job for an endpoint */
  @Post('endpoint/:endpointId')
  @ApiOperation({ summary: 'Queue an async job for a gateway endpoint' })
  async submitEndpointJob(
    @Param('endpointId') endpointId: string,
    @Body() body: any,
  ) {
    const job = await this.jobService.createJob('endpoint', endpointId, body);
    // Fire-and-forget worker
    this.worker.processJob(job.id).catch(err =>
      console.error(`Async job ${job.id} failed:`, err) // TODO: Replace with structured logger
    );
    return successResponse({
      jobId: job.id,
      status: job.status,
      message: 'Job queued. Poll GET /proxy/async/job/:id for results.',
    });
  }

  /** Submit an async job for a mapping profile */
  @Post('profile/:profileId')
  @ApiOperation({ summary: 'Queue an async job for a mapping profile' })
  async submitProfileJob(
    @Param('profileId') profileId: string,
    @Body() body: any,
  ) {
    const job = await this.jobService.createJob('profile', profileId, body);
    this.worker.processJob(job.id).catch(err =>
      console.error(`Async job ${job.id} failed:`, err) // TODO: Replace with structured logger
    );
    return successResponse({
      jobId: job.id,
      status: job.status,
      message: 'Job queued. Poll GET /proxy/async/job/:id for results.',
    });
  }

  /** Poll job status */
  @Get('job/:id')
  @ApiOperation({ summary: 'Get async job status and result' })
  async getJob(@Param('id') id: string): Promise<ApiResponse<any>> {
    const job = await this.jobService.getJob(id);
    return successResponse({
      id: job.id,
      targetType: job.targetType,
      targetId: job.targetId,
      status: job.status,
      latencyMs: job.latencyMs,
      result: this.jobService.getJobResult(job),
      error: job.error,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    });
  }

  /** List recent jobs */
  @Get('jobs')
  @ApiOperation({ summary: 'List recent async jobs' })
  async listJobs(@Query('targetId') targetId?: string): Promise<ApiResponse<any>> {
    return successResponse(await this.jobService.listJobs(targetId));
  }
}
