import { BadRequestException } from '@nestjs/common';
import { PostType } from '../../generated/prisma/enums';

export function parseType(value: string): PostType {
  const normalizeValue = value.trim().toUpperCase();

  switch (normalizeValue) {
    case PostType.FIGURE:
      return PostType.FIGURE;

    case PostType.ARTICLE:
      return PostType.ARTICLE;

    case PostType.VIDEO:
      return PostType.VIDEO;

    case PostType.PROJECT:
      return PostType.PROJECT;

    case PostType.CATEGORY:
      return PostType.CATEGORY;

    default:
      throw new BadRequestException('Tipo inválido');
  }
}
