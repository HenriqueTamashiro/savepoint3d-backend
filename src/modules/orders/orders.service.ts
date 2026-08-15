import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateOrderDto) {
    const quantities = new Map<string, number>();
    for (const item of dto.items) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }

    const productIds = [...quantities.keys()];
    const products = await this.prisma.postItem.findMany({
      where: { id: { in: productIds } },
    });

    if (products.length !== productIds.length) {
      throw new BadRequestException('Um ou mais produtos não estão disponíveis');
    }

    let subtotalInCents = 0;
    for (const product of products) {
      const quantity = quantities.get(product.id) ?? 0;
      if (product.stock !== null && product.stock < quantity) {
        throw new BadRequestException(`Estoque insuficiente para ${product.name ?? 'o produto'}`);
      }
      subtotalInCents += Math.round(Number(product.price) * 100) * quantity;
    }

    const hasDiscount = dto.couponCode?.trim().toUpperCase() === 'SAVE10';
    const discountInCents = hasDiscount ? Math.round(subtotalInCents * 0.1) : 0;
    const totalInCents = subtotalInCents - discountInCents;

    return this.prisma.$transaction(async (transaction) => {
      for (const product of products) {
        const quantity = quantities.get(product.id) ?? 0;
        if (product.stock !== null) {
          const updated = await transaction.postItem.updateMany({
            where: { id: product.id, stock: { gte: quantity } },
            data: { stock: { decrement: quantity } },
          });
          if (updated.count !== 1) {
            throw new BadRequestException(`Estoque insuficiente para ${product.name ?? 'o produto'}`);
          }
        }
      }

      return transaction.order.create({
        data: {
          userId,
          subtotal: subtotalInCents / 100,
          discount: discountInCents / 100,
          total: totalInCents / 100,
          items: {
            create: products.map((product) => {
              const quantity = quantities.get(product.id) ?? 0;
              const unitPriceInCents = Math.round(Number(product.price) * 100);
              return {
                productId: product.id,
                name: product.name ?? 'Produto Save Point3D',
                imageUrl: product.imageUrl,
                unitPrice: unitPriceInCents / 100,
                quantity,
                lineTotal: (unitPriceInCents * quantity) / 100,
              };
            }),
          },
        },
        include: { items: true },
      });
    });
  }

  findMyOrders(userId: string) {
    return this.prisma.order.findMany({
      where: { userId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
