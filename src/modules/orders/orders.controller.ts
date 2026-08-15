import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt/jwt-payload.interface';
import { CurrentUser } from '../auth/user-decorator';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  create(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.create(authenticatedUser.sub, dto);
  }

  @Get('me')
  findMyOrders(@CurrentUser() authenticatedUser: JwtPayload) {
    return this.ordersService.findMyOrders(authenticatedUser.sub);
  }
}
