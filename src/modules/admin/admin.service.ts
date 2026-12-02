import { galleryCreateData, galleryInclude } from '../posts/gallery';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { OrderStatus, PostType, RolesTypes } from '../../generated/prisma/enums';
import { pagination, type PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { CreateAdminProductDto, UpdateAdminProductDto } from './dto/admin-product.dto';
import type { UpdateAdminOrderDto } from './dto/admin-order.dto';
import type { UpdateAdminUserDto } from './dto/admin-user.dto';

// O preço "De" só faz sentido se for maior que o preço atual: evita um selo
// OFERTA com desconto falso (ou negativo) na página do produto.
function assertCompareAtPrice(
  price: Prisma.Decimal | string,
  compareAtPrice: Prisma.Decimal | string | null | undefined,
) {
  if (compareAtPrice === null || compareAtPrice === undefined) return;
  if (new Prisma.Decimal(compareAtPrice).lte(price)) {
    throw new BadRequestException('O preço anterior precisa ser maior que o preço atual');
  }
}

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  listProducts(query: PaginationQueryDto) {
    return this.prisma.postItem.findMany({
      include: { galleryImages: galleryInclude, post: { select: { id: true, title: true } } },
      orderBy: { updatedAt: 'desc' },
      ...pagination(query),
    });
  }

  async createProduct(adminId: string, dto: CreateAdminProductDto) {
    let postId = dto.postId;
    if (postId) {
      const post = await this.prisma.posts.findUnique({ where: { id: postId } });
      if (!post) throw new NotFoundException('Post do catálogo não encontrado');
    } else {
      const catalog = await this.prisma.posts.findFirst({ where: { type: PostType.PRODUCT }, orderBy: { createdAt: 'asc' } });
      postId = catalog?.id;
    }

    if (!postId) {
      const catalog = await this.prisma.posts.create({
        data: { authorId: adminId, title: 'Catálogo de produtos', content: 'Produtos disponíveis na Save Point3D.', type: PostType.PRODUCT, tag: 'CATALOGO', show: true },
      });
      postId = catalog.id;
    }
    assertCompareAtPrice(dto.price, dto.compareAtPrice);
    const { galleryImages, ...fields } = dto;
    return this.prisma.postItem.create({
      data: {
        ...fields,
        postId,
        galleryImages: galleryImages === undefined
          ? undefined
          : { create: galleryCreateData(galleryImages) },
      },
      include: { galleryImages: galleryInclude, post: { select: { id: true, title: true } } },
    });
  }

  async updateProduct(productId: string, dto: UpdateAdminProductDto) {
    const product = await this.prisma.postItem.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Produto não encontrado');
    // Compara com o que vai ficar salvo: valor novo se veio no PATCH, senão o atual
    assertCompareAtPrice(
      dto.price ?? product.price,
      dto.compareAtPrice !== undefined ? dto.compareAtPrice : product.compareAtPrice,
    );
    const { galleryImages, ...fields } = dto;
    return this.prisma.postItem.update({
      where: { id: productId },
      data: {
        ...fields,
        galleryImages: galleryImages === undefined
          ? undefined
          : { deleteMany: {}, create: galleryCreateData(galleryImages) },
      },
      include: { galleryImages: galleryInclude, post: { select: { id: true, title: true } } },
    });
  }

  async removeProduct(productId: string) {
    const product = await this.prisma.postItem.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Produto não encontrado');
    return this.prisma.postItem.update({ where: { id: productId }, data: { active: false } });
  }

  listUsers(query: PaginationQueryDto) {
    return this.prisma.user.findMany({
      where: { deletedAt: null },
      select: { id: true, user: true, role: true, blocked: true, _count: { select: { orders: true, posts: true } } },
      orderBy: { user: 'asc' },
      ...pagination(query),
    });
  }

  async updateUser(adminId: string, userId: string, dto: UpdateAdminUserDto) {
    const current = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!current || current.deletedAt) throw new NotFoundException('Usuário não encontrado');
    if (adminId === userId && (dto.blocked === true || (dto.role && dto.role !== RolesTypes.ADMIN))) {
      throw new BadRequestException('Você não pode bloquear ou remover seu próprio acesso administrativo');
    }

    const normalizedUser = dto.user?.trim().toLowerCase();
    if (normalizedUser && normalizedUser !== current.user) {
      const duplicate = await this.prisma.user.findUnique({ where: { user: normalizedUser } });
      if (duplicate) throw new ConflictException('Nome de usuário indisponível');
    }
    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: { user: normalizedUser, role: dto.role, blocked: dto.blocked, hashedPassword: dto.password ? await argon2.hash(dto.password) : undefined },
        select: { id: true, user: true, role: true, blocked: true },
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Nome de usuário indisponível');
      }
      throw error;
    }
  }

  async deleteUser(adminId: string, userId: string) {
    if (adminId === userId) throw new BadRequestException('Você não pode excluir sua própria conta');
    const current = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!current || current.deletedAt) throw new NotFoundException('Usuário não encontrado');
    return this.prisma.user.update({
      where: { id: userId },
      data: { user: `deleted_${userId}`, hashedPassword: await argon2.hash(randomUUID()), role: RolesTypes.USER, blocked: true, deletedAt: new Date() },
      select: { id: true, deletedAt: true },
    });
  }

  listOrders(query: PaginationQueryDto) {
    return this.prisma.order.findMany({
      include: { user: { select: { id: true, user: true } }, items: true },
      orderBy: { createdAt: 'desc' },
      ...pagination(query),
    });
  }

  async updateOrder(orderId: string, dto: UpdateAdminOrderDto) {
    return this.prisma.$transaction(async (transaction) => {
      const order = await transaction.order.findUnique({ where: { id: orderId }, include: { items: true } });
      if (!order) throw new NotFoundException('Pedido não encontrado');
      if (order.status === dto.status) {
        return transaction.order.findUnique({ where: { id: orderId }, include: { user: { select: { id: true, user: true } }, items: true } });
      }

      const allowed: Record<OrderStatus, readonly OrderStatus[]> = {
        PENDING: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
        CONFIRMED: [OrderStatus.PRODUCING, OrderStatus.CANCELLED],
        PRODUCING: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
        SHIPPED: [OrderStatus.DELIVERED],
        DELIVERED: [],
        CANCELLED: [],
      };
      if (!allowed[order.status].includes(dto.status)) {
        throw new BadRequestException(`Transição inválida: ${order.status} → ${dto.status}`);
      }

      const claim = await transaction.order.updateMany({
        where: { id: orderId, status: order.status, ...(dto.status === OrderStatus.CANCELLED ? { stockRestoredAt: null } : {}) },
        data: { status: dto.status, ...(dto.status === OrderStatus.CANCELLED ? { stockRestoredAt: new Date() } : {}) },
      });
      if (claim.count !== 1) throw new ConflictException('O pedido foi alterado simultaneamente; recarregue e tente novamente');

      if (dto.status === OrderStatus.CANCELLED) {
        for (const item of order.items) {
          await transaction.postItem.updateMany({
            where: { id: item.productId, stock: { not: null } },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      return transaction.order.findUnique({ where: { id: orderId }, include: { user: { select: { id: true, user: true } }, items: true } });
    });
  }
}
