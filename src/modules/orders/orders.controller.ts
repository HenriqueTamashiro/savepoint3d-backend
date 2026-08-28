import { Body, Controller, Get, Headers, Post, Query, UseGuards } from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt/jwt-payload.interface';
import { CurrentUser } from '../auth/user-decorator';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  create(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Body() dto: CreateOrderDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.ordersService.create(authenticatedUser.sub, idempotencyKey, dto);
  }

  @Get('me')
  findMyOrders(@CurrentUser() authenticatedUser: JwtPayload, @Query() pagination: PaginationQueryDto) {
    return this.ordersService.findMyOrders(authenticatedUser.sub, pagination);
  }
}
