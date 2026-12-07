import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from './bookings.service';

describe('BookingsService', () => {
  let transaction: {
    $queryRaw: jest.Mock;
    booking: { findFirst: jest.Mock; create: jest.Mock };
  };
  let prisma: { $transaction: jest.Mock; space: { findUnique: jest.Mock } };
  let service: BookingsService;

  beforeEach(() => {
    transaction = {
      $queryRaw: jest.fn().mockResolvedValue([{ pg_advisory_xact_lock: null }]),
      booking: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 1 }),
      },
    };
    prisma = {
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
        callback(transaction),
      ),
      space: { findUnique: jest.fn().mockResolvedValue({ id: 'quiet-booth' }) },
    };
    service = new BookingsService(prisma as unknown as PrismaService);
  });

  const booking = {
    spaceId: 'quiet-booth',
    date: '2030-01-02',
    startTime: '09:00',
    endTime: '10:00',
  };

  it('takes a per-space transaction lock before checking and creating a booking', async () => {
    await service.create(7, booking);

    expect(transaction.$queryRaw).toHaveBeenCalledTimes(1);
    expect(transaction.booking.findFirst).toHaveBeenCalledTimes(1);
    expect(transaction.booking.create).toHaveBeenCalledTimes(1);
    expect(transaction.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      transaction.booking.findFirst.mock.invocationCallOrder[0],
    );
    expect(transaction.booking.findFirst.mock.invocationCallOrder[0]).toBeLessThan(
      transaction.booking.create.mock.invocationCallOrder[0],
    );
  });

  it('returns a conflict when an overlapping booking exists after locking', async () => {
    transaction.booking.findFirst.mockResolvedValue({ id: 2 });

    await expect(service.create(7, booking)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(transaction.booking.create).not.toHaveBeenCalled();
  });
});
