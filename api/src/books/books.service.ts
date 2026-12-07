import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookDto } from './dto/create-book.dto';
import { UpdateBookDto } from './dto/update-book.dto';

@Injectable()
export class BooksService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateBookDto) {
    const availableCopies = dto.availableCopies ?? dto.totalCopies;
    if (availableCopies > dto.totalCopies) {
      throw new BadRequestException('availableCopies cannot exceed totalCopies');
    }

    try {
      return await this.prisma.book.create({
        data: { ...dto, availableCopies },
        include: { genre: true },
      });
    } catch (e) {
      this.handleError(e);
    }
  }

  async findAll(params: { genreId?: number; search?: string; page?: number; limit?: number }) {
    const page = Math.max(params.page ?? 1, 1);
    const limit = Math.min(Math.max(params.limit ?? 10, 1), 100);

    const where: Prisma.BookWhereInput = {};
    if (params.genreId) where.genreId = params.genreId;
    if (params.search) {
      where.OR = [
        { title: { contains: params.search, mode: 'insensitive' } },
        { author: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.book.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { title: 'asc' },
        include: { genre: true },
      }),
      this.prisma.book.count({ where }),
    ]);

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: number) {
    const book = await this.prisma.book.findUnique({ where: { id }, include: { genre: true } });
    if (!book) throw new NotFoundException(`Book ${id} not found`);
    return book;
  }

  async update(id: number, dto: UpdateBookDto) {
    const existing = await this.findOne(id);
    const checkedOutCopies = existing.totalCopies - existing.availableCopies;
    const totalCopies = dto.totalCopies ?? existing.totalCopies;
    const availableCopies =
      dto.availableCopies ??
      (dto.totalCopies === undefined ? existing.availableCopies : totalCopies - checkedOutCopies);

    if (totalCopies < checkedOutCopies) {
      throw new BadRequestException('totalCopies cannot be less than copies currently on loan');
    }
    if (availableCopies < 0 || availableCopies > totalCopies) {
      throw new BadRequestException('availableCopies must be between 0 and totalCopies');
    }

    try {
      return await this.prisma.book.update({
        where: { id },
        data: { ...dto, availableCopies },
        include: { genre: true },
      });
    } catch (e) {
      this.handleError(e);
    }
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.book.delete({ where: { id } });
  }

  private handleError(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002') throw new ConflictException('A book with that ISBN already exists');
      if (e.code === 'P2003') throw new BadRequestException('genreId does not match an existing genre');
    }
    throw e;
  }
}
