import { PaymentStatus } from '../../../../generated/prisma/enums';
import {
  CardCharge,
  CardChargeInput,
  GatewayEvent,
  PaymentGateway,
  PixCharge,
  PixChargeInput,
  WebhookRequest,
} from '../payment-gateway';

import { MeliPix, MeliPixResp, MeliStatusKey } from './meli-interfaces';

export class MeliPaymentGateway implements PaymentGateway {
  private readonly statusMap: Partial<Record<MeliStatusKey, PaymentStatus>> = {
    'action_required:waiting_transfer': PaymentStatus.PENDING,
    'processed:accredited': PaymentStatus.PAID,
  };

  private mapPaymentStatus(
    status: string,
    statusDetail: string,
  ): PaymentStatus {
    const key: MeliStatusKey = `${status}:${statusDetail}`;

    const mapped = this.statusMap[key];

    if (mapped === undefined) throw new Error('Status não reconhecido');
    return mapped;
  }

  constructor(readonly name = 'mercadopago') {}

  deleteSavedCard(providerCardId: string): Promise<void> {
    throw new Error('Em breve!');
  }
  async createPixCharge(input: PixChargeInput): Promise<PixCharge> {
    const amount = (input.amountInCents / 100).toFixed(2);
    const payerEmail = process.env.MELI_TEST_PAYER_EMAIL;
    const payerFirstName = process.env.MELI_TEST_PAYER_FIRST_NAME;
    if (!payerEmail?.trim() || !payerFirstName?.trim()) {
      throw new Error('Dados do comprador de teste não configurados');
    }

    const body: MeliPix = {
      type: 'online',
      processing_mode: 'automatic',
      total_amount: amount,
      external_reference: input.paymentId,
      payer: { email: payerEmail.trim(), first_name: payerFirstName.trim() },
      transactions: {
        payments: [
          { amount, payment_method: { id: 'pix', type: 'bank_transfer' } },
        ],
      },
    };

    const response = await fetch('https://api.mercadopago.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.MELI_AT}`,
        'X-Idempotency-Key': input.paymentId,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${response.status}`);

    const data = (await response.json()) as MeliPixResp;
    const expiresAt = new Date(
      data.transactions.payments[0].date_of_expiration,
    );

    const payment = data.transactions.payments[0];
    return {
      providerPaymentId: data.id,
      status: this.mapPaymentStatus(payment.status, payment.status_detail),
      expiresAt: expiresAt,
      copyPaste: data.transactions.payments[0].payment_method.qr_code,
      qrCodeBase64: data.transactions.payments[0].payment_method.qr_code_base64,
    };
  }

  createCardCharge(input: CardChargeInput): Promise<CardCharge> {
    throw new Error('Em breve!');
  }

  parseWebhook(request: WebhookRequest): Promise<GatewayEvent> {
    throw new Error('Em breve!');
  }
}
