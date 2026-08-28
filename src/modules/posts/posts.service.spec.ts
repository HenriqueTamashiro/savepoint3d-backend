import { PostService } from './posts.service';

describe('PostService - visibilidade pública', () => {
  const prisma = {
    posts: { findMany: jest.fn() },
    postItem: { findMany: jest.fn() },
  };
  const service = new PostService(prisma as never);
  const pagination = { page: 1, pageSize: 20 };

  beforeEach(() => jest.clearAllMocks());

  it('sempre filtra posts públicos por show=true', async () => {
    prisma.posts.findMany.mockResolvedValue([]);

    await service.showPublicPosts({}, pagination);

    expect(prisma.posts.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        // Jest tipa objectContaining como any; o valor exercitado continua sendo validado.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        where: expect.objectContaining({ show: true }),
        skip: 0,
        take: 20,
      }),
    );
  });

  it('só retorna itens ativos pertencentes a post publicado', async () => {
    prisma.postItem.findMany.mockResolvedValue([]);

    await service.showPublicPostItems(undefined, pagination);

    expect(prisma.postItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        // Jest tipa objectContaining como any; o valor exercitado continua sendo validado.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        where: expect.objectContaining({
          active: true,
          post: { show: true },
        }),
      }),
    );
  });
});
