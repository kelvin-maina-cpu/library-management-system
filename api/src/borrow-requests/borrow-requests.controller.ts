import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { BorrowRequestsService } from './borrow-requests.service';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';
import { UpdateBorrowRequestStatusDto } from './dto/update-borrow-request-status.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseOptionalIntPipe } from '../common/pipes/parse-optional-int.pipe';

type AuthedRequest = { user: { userId: number; email: string; role: string } };

@Controller('borrow-requests')
export class BorrowRequestsController {
  constructor(private borrowRequests: BorrowRequestsService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: CreateBorrowRequestDto) {
    return this.borrowRequests.create(req.user.userId, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  findMine(@Req() req: AuthedRequest) {
    return this.borrowRequests.findMine(req.user.userId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  @Get()
  findAll(
    @Query('status') status?: string,
    @Query('userId', new ParseOptionalIntPipe()) userId?: number | string,
  ) {
    return this.borrowRequests.findAll({
      status,
      userId: typeof userId === 'number' ? userId : undefined,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.borrowRequests.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  @Patch(':id')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBorrowRequestStatusDto,
  ) {
    return this.borrowRequests.updateStatus(id, dto);
  }
}
