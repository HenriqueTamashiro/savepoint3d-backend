import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../generated/prisma/enums';
import { decimalToCents } from '../common/money';
import type { CreatePaymentDto } from './dto/create-payment.dto';
import {
  PAYMENT_GATEWAY,
  type CardCharge,
  type CardSource,
  type GatewaySavedCard,
  type PaymentGateway,
  type PixCharge,
  type WebhookRequest,
} from './gateway/payment-gateway';

// Um Pix pendente é reaproveitado se ainda tiver pelo menos 1 minuto de vida:
// evita gerar uma cobrança nova a cada recarga da página.
const PIX_REUSE_MARGIN_MS = 60_000;
// Limite de cartões salvos por pessoa.
export const MAX_SAVED_CARDS = 5;

// Vale até o último dia do mês impresso: 12/2028 vence em 01/01/2029.
export function isCardExpired(
  card: { expMonth: number; expYear: number },
  now = new Date(),
) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  return (
    card.expYear < year || (card.expYear === year && card.expMonth < month)
  );
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  async create(userId: string, orderId: string, dto: CreatePaymentDto) {
    this.assertGatewayAvailable();

    // 🔒 O pedido é buscado pelo id + dono (userId vem do JWT, não do corpo).
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });
    if (!order) throw new NotFoundException('Pedido não encontrado');
    if (
      order.status !== OrderStatus.PENDING ||
      order.payments.some((payment) => payment.status === PaymentStatus.PAID)
    ) {
      throw new ConflictException('Este pedido não está aguardando pagamento');
    }
    if (!order.customerName || !order.customerCpf) {
      throw new BadRequestException(
        'Pedido sem dados do comprador. Refaça o checkout.',
      );
    }

    if (dto.method === PaymentMethod.PIX) {
      const reusable = order.payments.find(
        (payment) =>
          payment.method === PaymentMethod.PIX &&
          payment.status === PaymentStatus.PENDING &&
          payment.expiresAt !== null &&
          payment.expiresAt.getTime() - Date.now() > PIX_REUSE_MARGIN_MS,
      );
      if (reusable) return reusable;
    }

    const card =
      dto.method === PaymentMethod.CARD
        ? await this.resolveCard(userId, dto)
        : null;
    const installments =
      dto.method === PaymentMethod.CARD ? (dto.installments ?? 1) : 1;
    // 🔒 O valor cobrado vem do pedido salvo no banco, nunca do navegador.

    //aqui é onde o pagamento ao ser criado, gera o seu próprio id
    //e então usado como X-Idempotency-Key posteriormente no gateway
    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        method: dto.method,
        provider: this.gateway.name,
        amount: order.total,
        installments,
      },
    });

    const chargeInput = {
      paymentId: payment.id,
      amountInCents: Number(decimalToCents(order.total)),
      description: `Pedido Save Point3D #${order.id.slice(0, 8)}`,
      customer: { name: order.customerName, cpf: order.customerCpf },
    };

    let charge: PixCharge | CardCharge;
    try {
      charge =
        dto.method === PaymentMethod.PIX
          ? await this.gateway.createPixCharge(chargeInput)
          : await this.gateway.createCardCharge({
              ...chargeInput,
              card: card ?? { token: '', save: false },
              installments,
            });
    } catch {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.FAILED,
          failureReason: 'Falha ao comunicar com o gateway',
        },
      });
      throw new BadGatewayException(
        'Não foi possível iniciar o pagamento. Tente novamente.',
      );
    }

    const updated = await this.prisma.payment.update({
      where: { id: payment.id },
      data:
        'copyPaste' in charge
          ? {
              providerPaymentId: charge.providerPaymentId,
              pixCopyPaste: charge.copyPaste,
              pixQrCodeBase64: charge.qrCodeBase64,
              expiresAt: charge.expiresAt,
            }
          : {
              providerPaymentId: charge.providerPaymentId,
              cardBrand: charge.brand,
              cardLastDigits: charge.lastDigits,
            },
    });

    if (
      'savedCard' in charge &&
      charge.savedCard &&
      charge.status === PaymentStatus.PAID
    ) {
      await this.storeSavedCard(userId, charge.savedCard);
    }

    // Cartão costuma responder na hora (aprovado/recusado); Pix fica PENDING
    // até o webhook avisar que foi pago.
    if (charge.status === PaymentStatus.PENDING) return updated;
    return this.applyStatus(
      payment.id,
      charge.status,
      'failureReason' in charge ? charge.failureReason : null,
    );
  }

  // Cartão salvo (🔒 buscado por id + dono) ou token novo.
  private async resolveCard(
    userId: string,
    dto: CreatePaymentDto,
  ): Promise<CardSource> {
    if (dto.savedCardId) {
      const saved = await this.prisma.savedCard.findFirst({
        where: { id: dto.savedCardId, userId, provider: this.gateway.name },
      });
      if (!saved) throw new NotFoundException('Cartão salvo não encontrado');
      if (isCardExpired(saved)) {
        throw new BadRequestException(
          'Este cartão está vencido. Use outro cartão.',
        );
      }
      return { providerCardId: saved.providerCardId };
    }
    if (dto.saveCard) {
      const count = await this.prisma.savedCard.count({ where: { userId } });
      if (count >= MAX_SAVED_CARDS) {
        throw new BadRequestException(
          `Você já tem ${MAX_SAVED_CARDS} cartões salvos. Remova um em Minha conta → Meus dados ou pague sem salvar.`,
        );
      }
    }
    return { token: dto.cardToken ?? '', save: dto.saveCard === true };
  }

  // Guarda a referência do cartão. Falhar aqui não desfaz o pagamento, que
  // já foi aprovado: no pior caso o cartão só não aparece como salvo.
  private async storeSavedCard(userId: string, card: GatewaySavedCard) {
    try {
      const duplicate = await this.prisma.savedCard.findFirst({
        where: {
          userId,
          provider: this.gateway.name,
          brand: card.brand,
          lastDigits: card.lastDigits,
          expMonth: card.expMonth,
          expYear: card.expYear,
        },
      });
      if (duplicate) {
        // Mesmo cartão salvo de novo: mantém o antigo e apaga a cópia no gateway.
        await this.gateway.deleteSavedCard(card.providerCardId);
        return;
      }
      await this.prisma.savedCard.create({
        data: { userId, provider: this.gateway.name, ...card },
      });
    } catch {
      // Sem log do erro completo: ele pode conter dados do cartão vindos do gateway.
    }
  }

  // GET /api/me/cards: só o que a tela precisa (sem providerCardId).
  listSavedCards(userId: string) {
    return this.prisma.savedCard.findMany({
      where: { userId },
      select: {
        id: true,
        brand: true,
        lastDigits: true,
        expMonth: true,
        expYear: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Revogação do consentimento (LGPD art. 8º, § 5º e art. 18, VI e IX):
  // apaga no gateway primeiro e só depois aqui, para não ficar uma cópia
  // "esquecida" no cofre do gateway.
  async deleteSavedCard(userId: string, cardId: string) {
    const card = await this.prisma.savedCard.findFirst({
      where: { id: cardId, userId },
    });
    if (!card) throw new NotFoundException('Cartão não encontrado');
    try {
      await this.gateway.deleteSavedCard(card.providerCardId);
    } catch {
      throw new BadGatewayException(
        'Não foi possível remover o cartão agora. Tente novamente.',
      );
    }
    await this.prisma.savedCard.delete({ where: { id: card.id } });
  }

  async handleWebhook(request: WebhookRequest) {
    const event = await this.gateway.parseWebhook(request);
    if (!event) throw new UnauthorizedException('Notificação inválida');

    const payment = await this.prisma.payment.findUnique({
      where: {
        provider_providerPaymentId: {
          provider: this.gateway.name,
          providerPaymentId: event.providerPaymentId,
        },
      },
    });
    // Cobrança desconhecida: responde 200 mesmo assim, senão o gateway fica
    // reenviando a mesma notificação.
    if (payment && event.status !== PaymentStatus.PENDING) {
      await this.applyStatus(payment.id, event.status, null);
    }
    return { received: true };
  }

  // Só para desenvolvimento: faz o papel do webhook "Pix pago".
  async simulatePaid(userId: string, paymentId: string) {
    if (this.gateway.name !== 'fake' || process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, order: { userId } },
    });
    if (!payment) throw new NotFoundException('Pagamento não encontrado');
    return this.applyStatus(payment.id, PaymentStatus.PAID, null);
  }

  // Muda o status do pagamento e, se foi pago, confirma o pedido.
  // Idempotente: só sai de PENDING. Um webhook repetido não muda nada.
  async applyStatus(
    paymentId: string,
    status: PaymentStatus,
    failureReason: string | null,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.payment.updateMany({
        where: { id: paymentId, status: PaymentStatus.PENDING },
        data: {
          status,
          failureReason,
          paidAt: status === PaymentStatus.PAID ? new Date() : undefined,
        },
      });
      const payment = await transaction.payment.findUniqueOrThrow({
        where: { id: paymentId },
      });
      if (changed.count === 1 && status === PaymentStatus.PAID) {
        await transaction.order.updateMany({
          where: { id: payment.orderId, status: OrderStatus.PENDING },
          data: { status: OrderStatus.CONFIRMED },
        });
      }
      return payment;
    });
  }

  private assertGatewayAvailable() {
    const production = process.env.NODE_ENV === 'production';
    if (
      this.gateway.name === 'fake' &&
      production &&
      process.env.PAYMENT_ALLOW_FAKE !== 'true'
    ) {
      throw new ServiceUnavailableException(
        'O pagamento online ainda não está disponível',
      );
    }
  }
}
