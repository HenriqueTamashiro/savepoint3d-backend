import { ProfileService } from './profile.service';

const columns = {
  customerName: 'Marina Souza',
  customerCpf: '52998224725',
  customerPhone: '11987654321',
  shippingZip: '01310100',
  shippingStreet: 'Avenida Paulista',
  shippingNumber: '1000',
  shippingComplement: null,
  shippingDistrict: 'Bela Vista',
  shippingCity: 'São Paulo',
  shippingState: 'SP',
};

function setup(profile: object | null, lastOrder: object | null) {
  const prisma = {
    buyerProfile: {
      findUnique: jest.fn().mockResolvedValue(profile),
      upsert: jest.fn((args: { create: object }) =>
        Promise.resolve(args.create),
      ),
    },
    order: { findFirst: jest.fn().mockResolvedValue(lastOrder) },
  };
  return { prisma, service: new ProfileService(prisma as never) };
}

describe('ProfileService', () => {
  it('devolve o perfil salvo sem consultar pedidos', async () => {
    const { service, prisma } = setup(
      { userId: 'usuario-1', ...columns, customerName: 'Marina S.' },
      null,
    );
    const profile = await service.getBuyerProfile('usuario-1');
    expect(profile?.customer.name).toBe('Marina S.');
    expect(prisma.order.findFirst).not.toHaveBeenCalled();
  });

  it('sem perfil, usa os dados do último pedido do próprio usuário', async () => {
    const { service, prisma } = setup(null, columns);
    const profile = await service.getBuyerProfile('usuario-1');
    expect(profile?.customer.cpf).toBe('52998224725');
    expect(profile?.shipping.complement).toBe('');
    const [{ where }] = prisma.order.findFirst.mock.calls[0] as [
      { where: object },
    ];
    expect(where).toEqual({ userId: 'usuario-1', customerCpf: { not: null } });
  });

  it('devolve null para quem não tem perfil nem pedidos', async () => {
    const { service } = setup(null, null);
    await expect(service.getBuyerProfile('usuario-novo')).resolves.toBeNull();
  });

  it('edita somente o perfil do usuário logado, com trim', async () => {
    const { service, prisma } = setup(null, null);
    const profile = await service.updateBuyerProfile('usuario-1', {
      customer: {
        name: '  Marina Souza ',
        cpf: '52998224725',
        phone: '11987654321',
      },
      shipping: {
        zip: '01310100',
        street: 'Avenida Paulista',
        number: '1200',
        complement: '  ',
        district: 'Bela Vista',
        city: 'São Paulo',
        state: 'SP',
      },
    });
    const [args] = prisma.buyerProfile.upsert.mock.calls[0] as [
      { where: object; create: Record<string, unknown> },
    ];
    expect(args.where).toEqual({ userId: 'usuario-1' });
    expect(args.create.customerName).toBe('Marina Souza');
    expect(args.create.shippingComplement).toBeNull();
    expect(profile.shipping.number).toBe('1200');
  });
});
