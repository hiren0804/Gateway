import { Module, forwardRef } from '@nestjs/common';
// Removed non-existent PrismaModule
import { AsyncJobService } from './async-job.service';
import { AsyncJobController } from './async-job.controller';
import { AsyncJobWorkerService } from './async-job-worker.service';
import { ProxyModule } from '../proxy/proxy.module';

@Module({
  imports: [
    forwardRef(() => ProxyModule),
  ],
  controllers: [AsyncJobController],
  providers: [AsyncJobService, AsyncJobWorkerService],
  exports: [AsyncJobService],
})
export class AsyncJobModule { }
