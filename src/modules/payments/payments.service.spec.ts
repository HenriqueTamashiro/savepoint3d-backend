import { createHmac } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../generated/prisma/enums';
import { isValidCpf } from '../common/cpf';
import { FakePaymentGateway } from './gateway/fake-payment.gateway';
import { isCardExpired, PaymentsService } from './payments.service';

function pendingOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: '7f1c2a9e-0000-4000-8000-000000000001',
    userId: 'usuario-1',
    status: OrderStatus.PENDING,
    total: new Prisma.Decimal('899.90'),
    customerName: 'Marina Souza',
    customerCpf: '52998224725',
    payments: [] as unknown[],
    ...overrides,
  };
}

function setup(order: ReturnType<typeof pendingOrder> | null) {
  const transaction = {
    payment: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ id: 'pagamento-1', orderId: order?.id }),
    },
    order: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma = {
    order: { findFirst: jest.fn().mockResolvedValue(order) },
    payment: {
      create: jest.fn().mockResolvedValue({ id: 'pagamento-1' }),
      update: jest.fn((args: { data: object }) =>
        Promise.resolve({
          id: 'pagamento-1',
          status: PaymentStatus.PENDING,
          ...args.data,
        }),
      ),
      findUnique: jest.fn(),
    },
    savedCard: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn(
      (callback: (client: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    ),
  };
  const gateway = new FakePaymentGateway('segredo-de-teste');
  const service = new PaymentsService(prisma as never, gateway);
  return { service, prisma, transaction, gateway };
}

describe('PaymentsService', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it('não revela pedido de outro usuário (404)', async () => {
    const { service, prisma } = setup(null);
    await expect(
      service.create('usuario-2', 'pedido-x', { method: PaymentMethod.PIX }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const [{ where }] = prisma.order.findFirst.mock.calls[0] as [
      { where: object },
    ];
    expect(where).toEqual({ id: 'pedido-x', userId: 'usuario-2' });
  });

  it('recusa pagar pedido que já saiu de PENDING', async () => {
    const { service } = setup(pendingOrder({ status: OrderStatus.CONFIRMED }));
    await expect(
      service.create('usuario-1', 'pedido-1', { method: PaymentMethod.PIX }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('cobra o total salvo no pedido e gera o Pix pendente', async () => {
    const { service, prisma } = setup(pendingOrder());
    const payment = await service.create('usuario-1', 'pedido-1', {
      method: PaymentMethod.PIX,
    });
    const [{ data }] = prisma.payment.create.mock.calls[0] as [
      { data: { amount: Prisma.Decimal; provider: string } },
    ];
    expect(data.amount.toFixed(2)).toBe('899.90');
    expect(data.provider).toBe('fake');
    expect((payment as { pixCopyPaste: string }).pixCopyPaste).toContain(
      '899.90',
    );
  });

  it('reaproveita um Pix pendente que ainda não expirou', async () => {
    const existing = {
      id: 'pix-antigo',
      method: PaymentMethod.PIX,
      status: PaymentStatus.PENDING,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    };
    const { service, prisma } = setup(pendingOrder({ payments: [existing] }));
    await expect(
      service.create('usuario-1', 'pedido-1', { method: PaymentMethod.PIX }),
    ).resolves.toBe(existing);
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it('cartão aprovado confirma o pedido', async () => {
    const { service, transaction } = setup(pendingOrder());
    await service.create('usuario-1', 'pedido-1', {
      method: PaymentMethod.CARD,
      cardToken: 'fake_tok.approved.visa.4242',
      installments: 3,
    });
    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: { id: pendingOrder().id, status: OrderStatus.PENDING },
      data: { status: OrderStatus.CONFIRMED },
    });
  });

  it('cartão recusado não confirma o pedido', async () => {
    const { service, transaction } = setup(pendingOrder());
    await service.create('usuario-1', 'pedido-1', {
      method: PaymentMethod.CARD,
      cardToken: 'fake_tok.declined.visa.0002',
      installments: 1,
    });
    const [{ data }] = transaction.payment.updateMany.mock.calls[0] as [
      { data: { status: PaymentStatus } },
    ];
    expect(data.status).toBe(PaymentStatus.FAILED);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
  });

  it('webhook repetido não confirma o pedido duas vezes', async () => {
    const { service, transaction } = setup(pendingOrder());
    transaction.payment.updateMany.mockResolvedValue({ count: 0 });
    await service.applyStatus('pagamento-1', PaymentStatus.PAID, null);
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
  });

  it('gateway fake fica bloqueado em produção sem PAYMENT_ALLOW_FAKE', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.PAYMENT_ALLOW_FAKE;
    const { service } = setup(pendingOrder());
    await expect(
      service.create('usuario-1', 'pedido-1', { method: PaymentMethod.PIX }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('webhook sem assinatura válida é recusado', async () => {
    const { service } = setup(pendingOrder());
    const rawBody = Buffer.from(
      JSON.stringify({ providerPaymentId: 'x', status: 'PAID' }),
    );
    await expect(
      service.handleWebhook({
        headers: { 'x-fake-signature': 'abc' },
        rawBody,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('webhook assinado marca o pagamento como pago', async () => {
    const { service, prisma, transaction } = setup(pendingOrder());
    prisma.payment.findUnique.mockResolvedValue({ id: 'pagamento-1' });
    const rawBody = Buffer.from(
      JSON.stringify({ providerPaymentId: 'fake_pix_1', status: 'PAID' }),
    );
    const signature = createHmac('sha256', 'segredo-de-teste')
      .update(rawBody)
      .digest('hex');
    await expect(
      service.handleWebhook({
        headers: { 'x-fake-signature': signature },
        rawBody,
      }),
    ).resolves.toEqual({ received: true });
    expect(transaction.order.updateMany).toHaveBeenCalled();
  });

  describe('cartões salvos', () => {
    const savedCard = {
      id: '0b7a2f4e-1111-4000-8000-000000000009',
      userId: 'usuario-1',
      provider: 'fake',
      providerCardId:
        'fake_saved.visa.4242.3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b',
      brand: 'visa',
      lastDigits: '4242',
      expMonth: 12,
      expYear: 2099,
    };

    it('só guarda o cartão com consentimento (saveCard) e pagamento aprovado', async () => {
      const { service, prisma } = setup(pendingOrder());
      await service.create('usuario-1', pendingOrder().id, {
        method: PaymentMethod.CARD,
        cardToken: 'fake_tok.approved.visa.4242.12.28',
        installments: 1,
      });
      expect(prisma.savedCard.create).not.toHaveBeenCalled();

      await service.create('usuario-1', pendingOrder().id, {
        method: PaymentMethod.CARD,
        cardToken: 'fake_tok.approved.visa.4242.12.28',
        saveCard: true,
        installments: 1,
      });
      const [args] = prisma.savedCard.create.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(args.data).toMatchObject({
        userId: 'usuario-1',
        brand: 'visa',
        lastDigits: '4242',
        expMonth: 12,
        expYear: 2028,
      });
      expect(args.data).not.toHaveProperty('cardToken');
    });

    it('cartão recusado não é guardado', async () => {
      const { service, prisma } = setup(pendingOrder());
      await service.create('usuario-1', pendingOrder().id, {
        method: PaymentMethod.CARD,
        cardToken: 'fake_tok.declined.visa.0002.12.28',
        saveCard: true,
        installments: 1,
      });
      expect(prisma.savedCard.create).not.toHaveBeenCalled();
    });

    it('cartão salvo de outro usuário não existe (404)', async () => {
      const { service, prisma } = setup(pendingOrder());
      await expect(
        service.create('usuario-1', pendingOrder().id, {
          method: PaymentMethod.CARD,
          savedCardId: savedCard.id,
          installments: 1,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      const [{ where }] = prisma.savedCard.findFirst.mock.calls[0] as [
        { where: object },
      ];
      expect(where).toEqual({
        id: savedCard.id,
        userId: 'usuario-1',
        provider: 'fake',
      });
    });

    it('paga com cartão salvo do próprio usuário', async () => {
      const { service, prisma, transaction } = setup(pendingOrder());
      prisma.savedCard.findFirst.mockResolvedValue(savedCard);
      await service.create('usuario-1', pendingOrder().id, {
        method: PaymentMethod.CARD,
        savedCardId: savedCard.id,
        installments: 2,
      });
      expect(transaction.order.updateMany).toHaveBeenCalled();
    });

    it('recusa cartão salvo vencido antes de cobrar', async () => {
      const { service, prisma } = setup(pendingOrder());
      prisma.savedCard.findFirst.mockResolvedValue({
        ...savedCard,
        expYear: 2020,
      });
      await expect(
        service.create('usuario-1', pendingOrder().id, {
          method: PaymentMethod.CARD,
          savedCardId: savedCard.id,
          installments: 1,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.payment.create).not.toHaveBeenCalled();
    });

    it('respeita o limite de cartões salvos', async () => {
      const { service, prisma } = setup(pendingOrder());
      prisma.savedCard.count.mockResolvedValue(5);
      await expect(
        service.create('usuario-1', pendingOrder().id, {
          method: PaymentMethod.CARD,
          cardToken: 'fake_tok.approved.visa.4242.12.28',
          saveCard: true,
          installments: 1,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('remover apaga no gateway e depois no banco; cartão de outro usuário dá 404', async () => {
      const { service, prisma, gateway } = setup(pendingOrder());
      const remove = jest.spyOn(gateway, 'deleteSavedCard');
      await expect(
        service.deleteSavedCard('usuario-2', savedCard.id),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(remove).not.toHaveBeenCalled();

      prisma.savedCard.findFirst.mockResolvedValue(savedCard);
      await service.deleteSavedCard('usuario-1', savedCard.id);
      expect(remove).toHaveBeenCalledWith(savedCard.providerCardId);
      expect(prisma.savedCard.delete).toHaveBeenCalledWith({
        where: { id: savedCard.id },
      });
    });

    it('validade vale até o fim do mês impresso', () => {
      const now = new Date(Date.UTC(2028, 11, 31));
      expect(isCardExpired({ expMonth: 12, expYear: 2028 }, now)).toBe(false);
      expect(isCardExpired({ expMonth: 11, expYear: 2028 }, now)).toBe(true);
    });
  });
});

describe('isValidCpf', () => {
  it.each([
    ['52998224725', true],
    ['52998224700', false],
    ['11111111111', false],
    ['5299822472', false],
  ])('%s → %s', (cpf, expected) => {
    expect(isValidCpf(cpf)).toBe(expected);
  });
});
