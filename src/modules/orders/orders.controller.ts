import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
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
    return this.ordersService.create(
      authenticatedUser.sub,
      idempotencyKey,
      dto,
    );
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  findMyOrders(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Query() pagination: PaginationQueryDto,
  ) {
    return this.ordersService.findMyOrders(authenticatedUser.sub, pagination);
  }

  // Respostas com dados pessoais (CPF, endereço) usam no-store: nem o navegador
  // nem um proxy/CDN guardam cópia em cache (LGPD art. 46, segurança).
  // Rota declarada depois de 'me' para que GET /orders/me não caia aqui.
  @Get(':orderId')
  @Header('Cache-Control', 'no-store')
  findMyOrder(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.findMyOrder(authenticatedUser.sub, orderId);
  }
}
