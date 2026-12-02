import { BadRequestException } from '@nestjs/common';
import { OrdersService } from './orders.service';

describe('OrdersService - invariantes de criação', () => {
  const dto = {
    items: [{ productId: 'produto-1', quantity: 2 }],
    customer: {
      name: 'Marina Souza',
      cpf: '52998224725',
      phone: '11987654321',
    },
    shipping: {
      zip: '01310100',
      street: 'Avenida Paulista',
      number: '1000',
      district: 'Bela Vista',
      city: 'São Paulo',
      state: 'SP',
    },
  };

  it('reutiliza o pedido existente para a mesma chave de idempotência', async () => {
    const existing = { id: 'pedido-1', items: [] };
    const prisma = {
      order: { findUnique: jest.fn().mockResolvedValue(existing) },
      $transaction: jest.fn(),
    };
    const service = new OrdersService(prisma as never);

    await expect(
      service.create('usuario-1', 'checkout-12345678', dto),
    ).resolves.toBe(existing);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('consulta somente produtos ativos de posts publicados', async () => {
    const transaction = {
      order: { findUnique: jest.fn().mockResolvedValue(null) },
      postItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const prisma = {
      order: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(
        (callback: (client: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new OrdersService(prisma as never);

    await expect(
      service.create('usuario-1', 'checkout-12345678', dto),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.postItem.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['produto-1'] },
        active: true,
        post: { show: true },
      },
    });
  });
});
