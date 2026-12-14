import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FakePaymentGateway } from './gateway/fake-payment.gateway';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './gateway/payment-gateway';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { MeliPaymentGateway } from './gateway/meli/meli-payment.gateway';

// Escolhe a implementação do gateway pelo .env. Ao integrar um gateway real,
// acrescente um "case" aqui (ex.: 'mercadopago') com a classe nova.
function createPaymentGateway(): PaymentGateway {
  const provider = process.env.PAYMENT_PROVIDER ?? 'fake';
  switch (provider) {
    case 'mercadopago':
      return new MeliPaymentGateway();

    case 'fake':
      return new FakePaymentGateway(process.env.PAYMENT_WEBHOOK_SECRET);
    default:
      throw new Error(`PAYMENT_PROVIDER desconhecido: ${provider}`);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    { provide: PAYMENT_GATEWAY, useFactory: createPaymentGateway },
  ],
})
export class PaymentsModule {}
