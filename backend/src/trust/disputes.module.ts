import { Module } from '@nestjs/common';

import { ContractsModule } from '@/contracts/contracts.module';
import { FilesModule } from '@/files/files.module';
import { DisputesService } from '@/trust/disputes.service';

/** Separate from TrustModule because suspending an account also opens disputes. */
@Module({
  imports: [ContractsModule, FilesModule],
  providers: [DisputesService],
  exports: [DisputesService],
})
export class DisputesModule {}
