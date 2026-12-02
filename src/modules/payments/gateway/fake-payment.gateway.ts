import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { PaymentStatus } from '../../../generated/prisma/enums';
import type {
  CardCharge,
  CardChargeInput,
  GatewayEvent,
  PaymentGateway,
  PixCharge,
  PixChargeInput,
  WebhookRequest,
} from './payment-gateway';

const PIX_TTL_MS = 30 * 60 * 1000;
// Formato do token gerado pelo tokenizador fake do frontend:
// fake_tok.<approved|declined>.<bandeira>.<4 últimos dígitos>[.<MM>.<AA>]
const FAKE_TOKEN =
  /^fake_tok\.(approved|declined)\.([a-z]{2,12})\.(\d{4})(?:\.(\d{2})\.(\d{2}))?$/;
// Referência de um cartão "guardado" no cofre fake.
const FAKE_SAVED = /^fake_saved\.([a-z]{2,12})\.(\d{4})\.[0-9a-f-]{36}$/;

// Gateway de mentira para desenvolver sem conta em nenhum provedor.
// Nunca movimenta dinheiro. Em produção, só roda com PAYMENT_ALLOW_FAKE=true.
export class FakePaymentGateway implements PaymentGateway {
  readonly name = 'fake';

  constructor(private readonly webhookSecret: string | undefined) {}

  createPixCharge(input: PixChargeInput): Promise<PixCharge> {
    const id = `fake_pix_${randomUUID()}`;
    return Promise.resolve({
      providerPaymentId: id,
      status: PaymentStatus.PENDING,
      copyPaste: `PIX-DE-TESTE|SAVEPOINT3D|${input.paymentId}|${(input.amountInCents / 100).toFixed(2)}`,
      qrCodeBase64: null,
      expiresAt: new Date(Date.now() + PIX_TTL_MS),
    });
  }

  createCardCharge(input: CardChargeInput): Promise<CardCharge> {
    const id = `fake_card_${randomUUID()}`;
    const declined = (failureReason: string): Promise<CardCharge> =>
      Promise.resolve({
        providerPaymentId: id,
        status: PaymentStatus.FAILED,
        brand: null,
        lastDigits: null,
        failureReason,
        savedCard: null,
      });

    // Cartão salvo: no cofre fake, sempre aprovado.
    if ('providerCardId' in input.card) {
      const saved = FAKE_SAVED.exec(input.card.providerCardId);
      if (!saved) return declined('Cartão salvo inválido');
      return Promise.resolve({
        providerPaymentId: id,
        status: PaymentStatus.PAID,
        brand: saved[1],
        lastDigits: saved[2],
        failureReason: null,
        savedCard: null,
      });
    }

    const match = FAKE_TOKEN.exec(input.card.token);
    if (!match) return declined('Token de cartão inválido');
    const [, outcome, brand, lastDigits, month, year] = match;
    if (outcome !== 'approved')
      return declined('Pagamento recusado pelo emissor do cartão');
    const savedCard =
      input.card.save && month && year
        ? {
            providerCardId: `fake_saved.${brand}.${lastDigits}.${randomUUID()}`,
            brand,
            lastDigits,
            expMonth: Number(month),
            expYear: 2000 + Number(year),
          }
        : null;
    return Promise.resolve({
      providerPaymentId: id,
      status: PaymentStatus.PAID,
      brand,
      lastDigits,
      failureReason: null,
      savedCard,
    });
  }

  deleteSavedCard(): Promise<void> {
    return Promise.resolve();
  }

  // Assinatura: HMAC-SHA256 do corpo cru com PAYMENT_WEBHOOK_SECRET, em hex,
  // no header x-fake-signature. É o mesmo princípio dos gateways reais.
  parseWebhook({
    headers,
    rawBody,
  }: WebhookRequest): Promise<GatewayEvent | null> {
    const signature = headers['x-fake-signature'];
    if (!this.webhookSecret || !rawBody || typeof signature !== 'string') {
      return Promise.resolve(null);
    }
    const expected = createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest();
    const received = Buffer.from(signature, 'hex');
    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      return Promise.resolve(null);
    }
    try {
      const body = JSON.parse(
        rawBody.toString('utf8'),
      ) as Partial<GatewayEvent>;
      const statuses: string[] = Object.values(PaymentStatus);
      if (
        typeof body.providerPaymentId !== 'string' ||
        !statuses.includes(String(body.status))
      ) {
        return Promise.resolve(null);
      }
      return Promise.resolve({
        providerPaymentId: body.providerPaymentId,
        status: body.status as PaymentStatus,
      });
    } catch {
      return Promise.resolve(null);
    }
  }
}
