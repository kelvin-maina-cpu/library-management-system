import { BadRequestException, ConflictException } from '@nestjs/common';
import { BorrowStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BorrowRequestsService } from './borrow-requests.service';

describe('BorrowRequestsService', () => {
  const request = {
    id: 7,
    userId: 3,
    bookId: 11,
    status: BorrowStatus.BORROWED,
    dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    returnedAt: null,
    fineAmount: 0,
  };
  let transaction: {
    book: { update: jest.Mock; updateMany: jest.Mock };
    borrowRequest: { findUnique: jest.Mock; updateMany: jest.Mock };
  };
  let prisma: { $transaction: jest.Mock };
  let service: BorrowRequestsService;

  beforeEach(() => {
    transaction = {
      book: {
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      borrowRequest: {
        findUnique: jest.fn().mockResolvedValue(request),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    prisma = {
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
        callback(transaction),
      ),
    };
    service = new BorrowRequestsService(prisma as unknown as PrismaService);
  });

  it('rejects invalid status transitions without changing inventory', async () => {
    transaction.borrowRequest.findUnique.mockResolvedValue({
      ...request,
      status: BorrowStatus.REQUESTED,
    });

    await expect(
      service.updateStatus(7, { status: BorrowStatus.RETURNED }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.book.update).not.toHaveBeenCalled();
    expect(transaction.borrowRequest.updateMany).not.toHaveBeenCalled();
  });

  it('reserves an available copy when a request is approved', async () => {
    transaction.borrowRequest.findUnique.mockResolvedValue({
      ...request,
      status: BorrowStatus.REQUESTED,
    });

    await service.updateStatus(7, { status: BorrowStatus.APPROVED });

    expect(transaction.book.updateMany).toHaveBeenCalledWith({
      where: { id: 11, availableCopies: { gt: 0 } },
      data: { availableCopies: { decrement: 1 } },
    });
    expect(transaction.borrowRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7, status: BorrowStatus.REQUESTED },
        data: { status: BorrowStatus.APPROVED },
      }),
    );
  });

  it('rejects approval if the last available copy was already reserved', async () => {
    transaction.borrowRequest.findUnique.mockResolvedValue({
      ...request,
      status: BorrowStatus.REQUESTED,
    });
    transaction.book.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateStatus(7, { status: BorrowStatus.APPROVED }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.borrowRequest.updateMany).not.toHaveBeenCalled();
  });

  it('records a return fine and restores the available copy', async () => {
    await service.updateStatus(7, { status: BorrowStatus.RETURNED });

    const update = transaction.borrowRequest.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: 7, status: BorrowStatus.BORROWED });
    expect(update.data.returnedAt).toBeInstanceOf(Date);
    expect(update.data.fineAmount).toBeGreaterThan(0);
    expect(transaction.book.update).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { availableCopies: { increment: 1 } },
    });
  });
});
