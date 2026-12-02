import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { JwtPayload } from '../auth/jwt/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { CurrentUser } from '../auth/user-decorator';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentsService } from './payments.service';

@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // POST /api/orders/:orderId/payments  { "method": "PIX" }
  @Post('orders/:orderId/payments')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.paymentsService.create(authenticatedUser.sub, orderId, dto);
  }

  // GET /api/me/cards → [{ id, brand, lastDigits, expMonth, expYear, createdAt }]
  @Get('me/cards')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  listSavedCards(@CurrentUser() authenticatedUser: JwtPayload) {
    return this.paymentsService.listSavedCards(authenticatedUser.sub);
  }

  // DELETE /api/me/cards/:cardId → 204 (sem corpo)
  @Delete('me/cards/:cardId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  deleteSavedCard(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Param('cardId', ParseUUIDPipe) cardId: string,
  ) {
    return this.paymentsService.deleteSavedCard(authenticatedUser.sub, cardId);
  }

  // Só funciona com PAYMENT_PROVIDER=fake fora de produção.
  @Post('payments/:paymentId/simulate-paid')
  @UseGuards(JwtAuthGuard)
  simulatePaid(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ) {
    return this.paymentsService.simulatePaid(authenticatedUser.sub, paymentId);
  }

  // Chamado pelo gateway, não pelo navegador: não usa JWT, e sim a assinatura.
  @Post('payments/webhook')
  @HttpCode(200)
  @SkipThrottle()
  webhook(@Req() request: RawBodyRequest<Request>) {
    return this.paymentsService.handleWebhook({
      headers: request.headers,
      rawBody: request.rawBody,
    });
  }
}
