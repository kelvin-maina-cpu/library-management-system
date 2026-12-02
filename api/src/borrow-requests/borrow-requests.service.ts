import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BorrowStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { calculateFine } from './fine-calculator';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';
import { UpdateBorrowRequestStatusDto } from './dto/update-borrow-request-status.dto';

const DEFAULT_LOAN_DAYS = 14;
const DEFAULT_RATE_PER_DAY = 5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class BorrowRequestsService {
  constructor(private prisma: PrismaService) {}

  private readonly include = {
    book: { select: { id: true, title: true, author: true } },
    user: { select: { id: true, email: true, name: true } },
  } satisfies Prisma.BorrowRequestInclude;

  async create(userId: number, dto: CreateBorrowRequestDto) {
    const book = await this.prisma.book.findUnique({ where: { id: dto.bookId } });
    if (!book) throw new NotFoundException(`Book ${dto.bookId} not found`);

    const open = await this.prisma.borrowRequest.findFirst({
      where: {
        userId,
        bookId: dto.bookId,
        status: { in: [BorrowStatus.PENDING, BorrowStatus.APPROVED] },
      },
    });
    if (open) throw new ConflictException('You already have an open request for this book');

    const dueDate = dto.dueDate
      ? new Date(dto.dueDate)
      : new Date(Date.now() + DEFAULT_LOAN_DAYS * MS_PER_DAY);
    if (Number.isNaN(dueDate.getTime())) {
      throw new BadRequestException('dueDate is not a valid date');
    }

    return this.prisma.borrowRequest.create({
      data: { userId, bookId: dto.bookId, dueDate },
      include: this.include,
    });
  }

  findAll(params: { status?: string; userId?: number }) {
    const where: Prisma.BorrowRequestWhereInput = {};
    if (params.userId) where.userId = params.userId;
    if (params.status) {
      if (!Object.values(BorrowStatus).includes(params.status as BorrowStatus)) {
        throw new BadRequestException(
          `status must be one of ${Object.values(BorrowStatus).join(', ')}`,
        );
      }
      where.status = params.status as BorrowStatus;
    }

    return this.prisma.borrowRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: this.include,
    });
  }

  findMine(userId: number) {
    return this.prisma.borrowRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: this.include,
    });
  }

  async findOne(id: number) {
    const request = await this.prisma.borrowRequest.findUnique({
      where: { id },
      include: this.include,
    });
    if (!request) throw new NotFoundException(`Borrow request ${id} not found`);
    return request;
  }

  async updateStatus(id: number, dto: UpdateBorrowRequestStatusDto) {
    const request = await this.findOne(id);

    const data: Prisma.BorrowRequestUpdateInput = { status: dto.status };

    if (dto.status === BorrowStatus.RETURNED) {
      // Charge the fine once, against the first recorded return date.
      const returnedAt = request.returnedAt ?? new Date();
      data.returnedAt = returnedAt;
      if (!request.returnedAt) {
        data.fineAmount = calculateFine(request.dueDate, returnedAt, this.ratePerDay());
      }
    }

    return this.prisma.borrowRequest.update({ where: { id }, data, include: this.include });
  }

  private ratePerDay(): number {
    const rate = Number(process.env.FINE_RATE_PER_DAY ?? DEFAULT_RATE_PER_DAY);
    return Number.isFinite(rate) && rate >= 0 ? rate : DEFAULT_RATE_PER_DAY;
  }
}
