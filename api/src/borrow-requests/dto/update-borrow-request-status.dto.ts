import { BorrowStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateBorrowRequestStatusDto {
  @IsEnum(BorrowStatus)
  status: BorrowStatus;
}
