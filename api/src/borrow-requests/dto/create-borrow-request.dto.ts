import { IsInt, IsISO8601, IsOptional, Min } from 'class-validator';

export class CreateBorrowRequestDto {
  @IsInt()
  @Min(1)
  bookId: number;

  @IsOptional()
  @IsISO8601()
  dueDate?: string;
}
