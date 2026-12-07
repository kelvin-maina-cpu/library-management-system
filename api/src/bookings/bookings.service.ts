import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';

@Injectable()
export class BookingsService {
  constructor(private prisma: PrismaService) {}

  private readonly include = {
    space: true,
    user: { select: { id: true, email: true, name: true } },
  } satisfies Prisma.BookingInclude;

  async create(userId: number, dto: CreateBookingDto) {
    const startsAt = this.toDateTime(dto.date, dto.startTime);
    const endsAt = this.toDateTime(dto.date, dto.endTime);
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException('endTime must be after startTime');
    }

    const space = await this.prisma.space.findUnique({ where: { id: dto.spaceId } });
    if (!space) throw new NotFoundException(`Space ${dto.spaceId} not found`);

    return this.prisma.$transaction(async (transaction) => {
      // Serialize availability checks for a space so concurrent requests cannot overlap.
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${dto.spaceId}, 0))::text AS lock
      `;

      // Two windows overlap when each one starts before the other ends.
      const clash = await transaction.booking.findFirst({
        where: {
          spaceId: dto.spaceId,
          status: { not: BookingStatus.CANCELLED },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
      });
      if (clash) {
        throw new ConflictException(
          'That space is already booked for the requested time',
        );
      }

      return transaction.booking.create({
        data: { userId, spaceId: dto.spaceId, startsAt, endsAt },
        include: this.include,
      });
    });
  }

  findAll(params: { status?: string; spaceId?: string } = {}) {
    const where: Prisma.BookingWhereInput = {};
    if (params.spaceId) where.spaceId = params.spaceId;
    if (params.status) {
      if (!Object.values(BookingStatus).includes(params.status as BookingStatus)) {
        throw new BadRequestException(
          `status must be one of ${Object.values(BookingStatus).join(', ')}`,
        );
      }
      where.status = params.status as BookingStatus;
    }

    return this.prisma.booking.findMany({
      where,
      orderBy: { startsAt: 'desc' },
      include: this.include,
    });
  }

  findMine(userId: number) {
    return this.prisma.booking.findMany({
      where: { userId },
      orderBy: { startsAt: 'desc' },
      include: this.include,
    });
  }

  async updateStatus(id: number, dto: UpdateBookingStatusDto) {
    const booking = await this.prisma.booking.findUnique({ where: { id } });
    if (!booking) throw new NotFoundException(`Booking ${id} not found`);

    return this.prisma.booking.update({
      where: { id },
      data: { status: dto.status },
      include: this.include,
    });
  }

  private toDateTime(date: string, time: string): Date {
    const value = new Date(`${date}T${time}:00.000Z`);
    if (Number.isNaN(value.getTime())) {
      throw new BadRequestException(`Could not read ${date} ${time} as a date and time`);
    }
    return value;
  }
}
