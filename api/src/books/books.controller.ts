import {
  Body, Controller, DefaultValuePipe, Delete, Get, Param,
  ParseIntPipe, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { BooksService } from './books.service';
import { CreateBookDto } from './dto/create-book.dto';
import { UpdateBookDto } from './dto/update-book.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseOptionalIntPipe } from '../common/pipes/parse-optional-int.pipe';

@Controller('books')
export class BooksController {
  constructor(private books: BooksService) {}

  @Get()
  findAll(
    @Query('genreId', new ParseOptionalIntPipe()) genreId?: number | string,
    @Query('search') search?: string,
    @Query('page', new DefaultValuePipe('1'), new ParseOptionalIntPipe())
    page?: number | string,
    @Query('limit', new DefaultValuePipe('10'), new ParseOptionalIntPipe())
    limit?: number | string,
  ) {
    return this.books.findAll({
      genreId: typeof genreId === 'number' ? genreId : undefined,
      search,
      page: typeof page === 'number' ? page : undefined,
      limit: typeof limit === 'number' ? limit : undefined,
    });
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.books.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  @Post()
  create(@Body() dto: CreateBookDto) {
    return this.books.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateBookDto) {
    return this.books.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.books.remove(id);
  }
}
