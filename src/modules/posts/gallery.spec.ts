import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  CreateAdminProductDto,
  UpdateAdminProductDto,
} from '../admin/dto/admin-product.dto';
import { CreatePostItemsDto } from './dto/create-post-items.dto';
import { AdminService } from '../admin/admin.service';
import type { Prisma } from '../../generated/prisma/client';

describe('Product gallery contract', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const validate = (body: unknown) =>
    pipe.transform(body, { type: 'body', metatype: UpdateAdminProductDto });

  it('accepts ordered images and an empty gallery', async () => {
    for (const galleryImages of [
      [],
      [
        { imageUrl: '/uploads/front.webp', alt: 'Front' },
        { imageUrl: 'https://example.com/back.webp' },
      ],
    ]) {
      await expect(validate({ galleryImages })).resolves.toMatchObject({
        galleryImages,
      });
    }
  });

  it.each([
    null,
    'image.webp',
    [null],
    [{ imageUrl: '' }],
    [{ imageUrl: 'javascript:alert(1)' }],
    [{ imageUrl: '/front.webp', postItemId: 'another-product' }],
    Array.from({ length: 21 }, () => ({ imageUrl: '/front.webp' })),
  ])('rejects invalid gallery input %j', async (galleryImages) => {
    await expect(validate({ galleryImages })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('validates inherited gallery fields on both creation endpoints', async () => {
    const item = {
      category: 'figures',
      categoryLabel: 'Figures',
      name: 'Ronin',
      price: '100.00',
      galleryImages: [{ imageUrl: '/uploads/front.webp' }],
    };
    await expect(
      pipe.transform(item, { type: 'body', metatype: CreateAdminProductDto }),
    ).resolves.toMatchObject(item);
    await expect(
      pipe.transform(
        { items: [item] },
        { type: 'body', metatype: CreatePostItemsDto },
      ),
    ).resolves.toMatchObject({ items: [item] });
  });

  it('preserves omitted galleries and replaces supplied galleries within one nested update', async () => {
    const prisma = {
      postItem: {
        findUnique: jest.fn().mockResolvedValue({ id: 'product-1' }),
        update: jest.fn<Promise<unknown>, [Prisma.PostItemUpdateArgs]>(),
      },
    };
    const service = new AdminService(prisma as never);
    await service.updateProduct('product-1', { name: 'Renamed' });
    expect(
      prisma.postItem.update.mock.calls[0][0].data.galleryImages,
    ).toBeUndefined();

    await service.updateProduct('product-1', {
      galleryImages: [
        { imageUrl: '/back.webp' },
        { imageUrl: '/front.webp', alt: 'Front' },
      ],
    });
    expect(prisma.postItem.update.mock.calls[1][0].data.galleryImages).toEqual({
      deleteMany: {},
      create: [
        { imageUrl: '/back.webp', alt: undefined, position: 0 },
        { imageUrl: '/front.webp', alt: 'Front', position: 1 },
      ],
    });

    await service.updateProduct('product-1', { galleryImages: [] });
    expect(prisma.postItem.update.mock.calls[2][0].data.galleryImages).toEqual({
      deleteMany: {},
      create: [],
    });
  });
});
