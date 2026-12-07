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
const DEFAULT_MAX_ACTIVE_BORROWS = 5;
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const ACTIVE_STATUSES = [
  BorrowStatus.REQUESTED,
  BorrowStatus.APPROVED,
  BorrowStatus.BORROWED,
];

@Injectable()
export class BorrowRequestsService {
  constructor(private prisma: PrismaService) {}

  private readonly include = {
    book: { select: { id: true, title: true, author: true } },
    user: { select: { id: true, email: true, name: true } },
  } satisfies Prisma.BorrowRequestInclude;

  async create(userId: number, dto: CreateBorrowRequestDto) {
    try {
      return await this.prisma.$transaction(
        async (transaction) => {
          const book = await transaction.book.findUnique({ where: { id: dto.bookId } });
          if (!book) throw new NotFoundException(`Book ${dto.bookId} not found`);
          if (book.availableCopies < 1) {
            throw new ConflictException('This book is currently unavailable');
          }

          const [open, activeCount] = await Promise.all([
            transaction.borrowRequest.findFirst({
              where: { userId, bookId: dto.bookId, status: { in: ACTIVE_STATUSES } },
            }),
            transaction.borrowRequest.count({
              where: { userId, status: { in: ACTIVE_STATUSES } },
            }),
          ]);
          if (open) {
            throw new ConflictException('You already have an active request for this book');
          }
          if (activeCount >= this.maxActiveBorrows()) {
            throw new ConflictException('You have reached the active borrowing limit');
          }

          return transaction.borrowRequest.create({
            data: {
              userId,
              bookId: dto.bookId,
              dueDate: this.dueDateFrom(new Date()),
            },
            include: this.include,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      this.handleTransactionError(error);
    }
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
    try {
      return await this.prisma.$transaction(
        async (transaction) => {
          const request = await transaction.borrowRequest.findUnique({ where: { id } });
          if (!request) throw new NotFoundException(`Borrow request ${id} not found`);

          const allowed: Record<BorrowStatus, BorrowStatus[]> = {
            [BorrowStatus.REQUESTED]: [BorrowStatus.APPROVED, BorrowStatus.REJECTED],
            [BorrowStatus.APPROVED]: [BorrowStatus.BORROWED, BorrowStatus.REJECTED],
            [BorrowStatus.REJECTED]: [],
            [BorrowStatus.BORROWED]: [BorrowStatus.RETURNED],
            [BorrowStatus.RETURNED]: [],
          };
          if (!allowed[request.status].includes(dto.status)) {
            throw new BadRequestException(
              `Cannot change a ${request.status} request to ${dto.status}`,
            );
          }

          const data: Prisma.BorrowRequestUpdateInput = { status: dto.status };
          if (dto.status === BorrowStatus.APPROVED) {
            const inventory = await transaction.book.updateMany({
              where: { id: request.bookId, availableCopies: { gt: 0 } },
              data: { availableCopies: { decrement: 1 } },
            });
            if (inventory.count !== 1) {
              throw new ConflictException('This book is no longer available');
            }
          }

          if (
            dto.status === BorrowStatus.REJECTED &&
            request.status === BorrowStatus.APPROVED
          ) {
            await transaction.book.update({
              where: { id: request.bookId },
              data: { availableCopies: { increment: 1 } },
            });
          }

          if (dto.status === BorrowStatus.BORROWED) {
            data.dueDate = this.dueDateFrom(new Date());
          }

          if (dto.status === BorrowStatus.RETURNED) {
            const returnedAt = new Date();
            data.returnedAt = returnedAt;
            data.fineAmount = calculateFine(
              request.dueDate,
              returnedAt,
              this.ratePerDay(),
            );
            await transaction.book.update({
              where: { id: request.bookId },
              data: { availableCopies: { increment: 1 } },
            });
          }

          const updated = await transaction.borrowRequest.updateMany({
            where: { id, status: request.status },
            data,
          });
          if (updated.count !== 1) {
            throw new ConflictException('Borrow request status changed; reload and try again');
          }

          return transaction.borrowRequest.findUnique({
            where: { id },
            include: this.include,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      this.handleTransactionError(error);
    }
  }

  private dueDateFrom(start: Date): Date {
    return new Date(start.getTime() + this.loanPeriodDays() * DAY_IN_MS);
  }

  private loanPeriodDays(): number {
    return this.positiveIntegerConfig('LOAN_PERIOD_DAYS', DEFAULT_LOAN_DAYS);
  }

  private maxActiveBorrows(): number {
    return this.positiveIntegerConfig(
      'MAX_ACTIVE_BORROWS',
      DEFAULT_MAX_ACTIVE_BORROWS,
    );
  }

  private positiveIntegerConfig(name: string, defaultValue: number): number {
    const raw = process.env[name];
    if (raw === undefined) return defaultValue;

    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new Error(`${name} must be a positive integer`);
    }
    return value;
  }

  private ratePerDay(): number {
    const raw = process.env.FINE_RATE_PER_DAY;
    if (raw === undefined) return DEFAULT_RATE_PER_DAY;

    const rate = Number(raw);
    if (!Number.isFinite(rate) || rate < 0) {
      throw new Error('FINE_RATE_PER_DAY must be a non-negative number');
    }
    return rate;
  }

  private handleTransactionError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ConflictException('A concurrent borrowing update occurred; retry the request');
    }
    throw error;
  }
}
