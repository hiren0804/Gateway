import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AsyncJob } from './async-job.entity';
import { AsyncJobService } from './async-job.service';
import { AsyncJobController } from './async-job.controller';
import { AsyncJobWorkerService } from './async-job-worker.service';
import { ProxyModule } from '../proxy/proxy.module';

@Module({
  imports: [
    forwardRef(() => ProxyModule),   // ✅ FIX
    TypeOrmModule.forFeature([AsyncJob]),
  ],
  controllers: [AsyncJobController],
  providers: [AsyncJobService, AsyncJobWorkerService],
  exports: [AsyncJobService],
})
export class AsyncJobModule {}