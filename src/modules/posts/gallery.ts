import type { Prisma } from '../../generated/prisma/client';
import type { GalleryImageDto } from './dto/gallery-image.dto';

export const galleryInclude = {
  orderBy: [{ position: 'asc' }, { id: 'asc' }],
} satisfies Prisma.PostItem$galleryImagesArgs;

export function galleryCreateData(images: GalleryImageDto[]) {
  return images.map((image, position) => ({
    imageUrl: image.imageUrl,
    alt: image.alt,
    position,
  }));
}
