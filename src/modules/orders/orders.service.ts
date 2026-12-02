import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  pagination,
  type PaginationQueryDto,
} from '../common/dto/pagination-query.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { centsToDecimal, decimalToCents } from '../common/money';
import { toBuyerColumns } from '../profile/buyer-profile';

const MAX_IDEMPOTENCY_KEY_LENGTH = 100;
const MAX_MONEY_IN_CENTS = 999_999_999_999n;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    rawIdempotencyKey: string | undefined,
    dto: CreateOrderDto,
  ) {
    const idempotencyKey = rawIdempotencyKey?.trim();
    if (!idempotencyKey || idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw new BadRequestException(
        'O header Idempotency-Key deve conter entre 1 e 100 caracteres',
      );
    }

    const existing = await this.findByIdempotencyKey(userId, idempotencyKey);
    if (existing) return existing;

    const quantities = new Map<string, number>();
    for (const item of dto.items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) ?? 0) + item.quantity,
      );
    }
    for (const quantity of quantities.values()) {
      if (quantity > 100)
        throw new BadRequestException(
          'A quantidade total por produto não pode exceder 100',
        );
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const repeated = await transaction.order.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey } },
          include: { items: true },
        });
        if (repeated) return repeated;

        const productIds = [...quantities.keys()];
        const products = await transaction.postItem.findMany({
          where: { id: { in: productIds }, active: true, post: { show: true } },
        });
        if (products.length !== productIds.length) {
          throw new BadRequestException(
            'Um ou mais produtos não estão disponíveis',
          );
        }

        let subtotalInCents = 0n;
        for (const product of products) {
          const quantity = quantities.get(product.id) ?? 0;
          if (product.stock !== null) {
            const updated = await transaction.postItem.updateMany({
              where: {
                id: product.id,
                active: true,
                post: { show: true },
                stock: { gte: quantity },
              },
              data: { stock: { decrement: quantity } },
            });
            if (updated.count !== 1) {
              throw new BadRequestException(
                `Estoque insuficiente para ${product.name ?? 'o produto'}`,
              );
            }
          }
          const lineTotalInCents =
            decimalToCents(product.price) * BigInt(quantity);
          if (lineTotalInCents > MAX_MONEY_IN_CENTS) {
            throw new BadRequestException(
              `O total de ${product.name ?? 'um produto'} excede o limite monetário`,
            );
          }
          subtotalInCents += lineTotalInCents;
          if (subtotalInCents > MAX_MONEY_IN_CENTS) {
            throw new BadRequestException(
              'O subtotal do pedido excede o limite monetário',
            );
          }
        }

        const hasDiscount = dto.couponCode?.trim().toUpperCase() === 'SAVE10';
        const discountInCents = hasDiscount
          ? (subtotalInCents * 10n + 50n) / 100n
          : 0n;
        const totalInCents = subtotalInCents - discountInCents;

        // O pedido guarda a própria cópia dos dados (para onde foi, quem pagou)
        // e o perfil do comprador é atualizado para preencher o próximo checkout.
        const buyer = toBuyerColumns(dto.customer, dto.shipping);
        const order = await transaction.order.create({
          data: {
            userId,
            idempotencyKey,
            subtotal: centsToDecimal(subtotalInCents),
            discount: centsToDecimal(discountInCents),
            total: centsToDecimal(totalInCents),
            ...buyer,
            items: {
              create: products.map((product) => {
                const quantity = quantities.get(product.id) ?? 0;
                const unitPriceInCents = decimalToCents(product.price);
                return {
                  productId: product.id,
                  name: product.name ?? 'Produto Save Point3D',
                  imageUrl: product.imageUrl,
                  unitPrice: centsToDecimal(unitPriceInCents),
                  quantity,
                  lineTotal: centsToDecimal(
                    unitPriceInCents * BigInt(quantity),
                  ),
                };
              }),
            },
          },
          include: { items: true },
        });
        await transaction.buyerProfile.upsert({
          where: { userId },
          create: { userId, ...buyer },
          update: buyer,
        });
        return order;
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const repeated = await this.findByIdempotencyKey(
          userId,
          idempotencyKey,
        );
        if (repeated) return repeated;
      }
      throw error;
    }
  }

  private findByIdempotencyKey(userId: string, idempotencyKey: string) {
    return this.prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { items: true },
    });
  }

  // Busca pelo id E pelo dono: um usuário nunca enxerga o pedido de outro,
  // mesmo que descubra o id. Para quem não é dono, o pedido "não existe" (404).
  async findMyOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true, payments: { orderBy: { createdAt: 'desc' } } },
    });
    if (!order) throw new NotFoundException('Pedido não encontrado');
    return order;
  }

  findMyOrders(userId: string, query: PaginationQueryDto) {
    return this.prisma.order.findMany({
      where: { userId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      ...pagination(query),
    });
  }
}
