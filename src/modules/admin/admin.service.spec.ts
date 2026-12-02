import { BadRequestException } from '@nestjs/common';
import { OrderStatus } from '../../generated/prisma/enums';
import { AdminService } from './admin.service';

describe('AdminService - transições de pedido', () => {
  it('repõe o estoque exatamente ao cancelar um pedido elegível', async () => {
    const order = {
      id: 'pedido-1',
      status: OrderStatus.CONFIRMED,
      stockRestoredAt: null,
      items: [{ productId: 'produto-1', quantity: 3 }],
    };
    const cancelled = { ...order, status: OrderStatus.CANCELLED };
    const transaction = {
      order: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(order)
          .mockResolvedValueOnce(cancelled),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      postItem: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (client: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new AdminService(prisma as never);

    await service.updateOrder('pedido-1', { status: OrderStatus.CANCELLED });

    expect(transaction.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        // Jest tipa objectContaining como any; o valor exercitado continua sendo validado.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        where: expect.objectContaining({ stockRestoredAt: null }),
      }),
    );
    expect(transaction.postItem.updateMany).toHaveBeenCalledWith({
      where: { id: 'produto-1', stock: { not: null } },
      data: { stock: { increment: 3 } },
    });
  });

  it('rejeita retorno de pedido entregue para pendente', async () => {
    const transaction = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'pedido-1',
          status: OrderStatus.DELIVERED,
          items: [],
        }),
        updateMany: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (client: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new AdminService(prisma as never);

    await expect(
      service.updateOrder('pedido-1', { status: OrderStatus.PENDING }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
  });
});

describe('AdminService - preço anterior (selo OFERTA)', () => {
  function serviceWith(product: { price: string; compareAtPrice: string | null }) {
    const prisma = {
      postItem: {
        findUnique: jest.fn().mockResolvedValue({ id: 'produto-1', ...product }),
        update: jest.fn().mockResolvedValue({ id: 'produto-1' }),
      },
    };
    return { service: new AdminService(prisma as never), prisma };
  }

  it('aceita preço anterior maior que o preço atual', async () => {
    const { service, prisma } = serviceWith({ price: '899.90', compareAtPrice: null });
    await service.updateProduct('produto-1', { compareAtPrice: '1099.90' });
    expect(prisma.postItem.update).toHaveBeenCalled();
  });

  it('rejeita preço anterior igual ou menor que o preço atual', async () => {
    const { service, prisma } = serviceWith({ price: '899.90', compareAtPrice: null });
    await expect(
      service.updateProduct('produto-1', { compareAtPrice: '899.90' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.postItem.update).not.toHaveBeenCalled();
  });

  it('rejeita novo preço que passa do preço anterior já salvo', async () => {
    const { service } = serviceWith({ price: '899.90', compareAtPrice: '1099.90' });
    await expect(
      service.updateProduct('produto-1', { price: '1200.00' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('permite remover o preço anterior com null', async () => {
    const { service, prisma } = serviceWith({ price: '899.90', compareAtPrice: '1099.90' });
    await service.updateProduct('produto-1', { price: '1200.00', compareAtPrice: null });
    expect(prisma.postItem.update).toHaveBeenCalled();
  });
});
