import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  BUYER_COLUMNS_SELECT,
  toBuyerColumns,
  toBuyerProfileResponse,
} from './buyer-profile';
import type { UpdateBuyerProfileDto } from './dto/update-buyer-profile.dto';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  // Dados de comprador do usuário: o perfil salvo ou, para quem comprou antes
  // de o perfil existir, os dados do último pedido. null = nada cadastrado.
  async getBuyerProfile(userId: string) {
    const profile = await this.prisma.buyerProfile.findUnique({
      where: { userId },
    });
    if (profile) return toBuyerProfileResponse(profile);

    const lastOrder = await this.prisma.order.findFirst({
      where: { userId, customerCpf: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: BUYER_COLUMNS_SELECT,
    });
    return lastOrder ? toBuyerProfileResponse(lastOrder) : null;
  }

  // Correção pelo próprio titular (LGPD art. 18, III). Só muda o perfil:
  // os pedidos já feitos continuam com os dados usados naquela compra.
  async updateBuyerProfile(userId: string, dto: UpdateBuyerProfileDto) {
    const columns = toBuyerColumns(dto.customer, dto.shipping);
    const profile = await this.prisma.buyerProfile.upsert({
      where: { userId },
      create: { userId, ...columns },
      update: columns,
    });
    return toBuyerProfileResponse(profile);
  }
}
