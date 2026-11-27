import { galleryCreateData, galleryInclude } from './gallery';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PostType } from '../../generated/prisma/enums';
import type { CreatePostItemsDto } from './dto/create-post-items.dto';
import type { SavePostDto } from './dto/save-post.dto';
import { pagination, type PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Injectable()
export class PostService {
  constructor(private prisma: PrismaService) {}

  async showPublicPosts(filters: { type?: PostType; category?: string }, query: PaginationQueryDto) {
    return this.prisma.posts.findMany({
      where: {
        type: filters.type,
        tag: filters.category,
        show: true,
      },
      ...pagination(query),
      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  async showPublicPostItems(category: string | undefined, query: PaginationQueryDto) {
    return this.prisma.postItem.findMany({
      include: { galleryImages: galleryInclude },
      where: {
        category,
        active: true,
        post: { show: true },
      },
      ...pagination(query),
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async postUser(
    authenticatedUserId: string,
    data: SavePostDto,
  ) {
    return this.prisma.posts.create({
      data: {
        author: {
          connect: {
            id: authenticatedUserId,
          },
        },
        title: data.title,
        content: data.content,
        type: data.type,
        tag: data.tag,
        imageUrl: data.imageUrl,
        url: data.url,
        show: data.show,
      },
    });
  }

  async updatePost(postId: string, data: SavePostDto) {
    const post = await this.prisma.posts.findUnique({ where: { id: postId } });
    if (!post) throw new NotFoundException('Post não encontrado');

    return this.prisma.posts.update({
      where: { id: postId },
      data: {
        title: data.title,
        content: data.content,
        type: data.type,
        tag: data.tag,
        imageUrl: data.imageUrl,
        url: data.url,
        show: data.show,
      },
    });
  }

  async createPostItems(
    authenticatedUserId: string,
    postId: string,
    data: CreatePostItemsDto,
  ) {
    const searchPost = await this.prisma.posts.findFirst({
      where: {
        id: postId,
        authorId: authenticatedUserId,
      },
    });

    if (!searchPost) {
      throw new NotFoundException('Post não encontrado');
    }

    return this.prisma.posts.update({
      where: {
        id: searchPost.id,
      },

      data: {
        items: {
          create: data.items.map((item) => ({
            category: item.category,
            categoryLabel: item.categoryLabel,
            name: item.name,
            scale: item.scale,
            material: item.material,
            price: item.price,
            tag: item.tag,
            stock: item.stock,
            imageUrl: item.imageUrl,
            alt: item.alt,
            location: item.location,
            galleryImages: item.galleryImages === undefined ? undefined : { create: galleryCreateData(item.galleryImages) },
          })),
        },
      },
      include: {
        items: { include: { galleryImages: galleryInclude } },
      },
    });
  }

  async showPostItem(user: string, query: PaginationQueryDto) {
    return this.prisma.postItem.findMany({
      include: { galleryImages: galleryInclude },
      where: {
        post: {
          show: true,
          author: {
            user,
          },
        },
        active: true,
      },
      orderBy: { createdAt: 'desc' },
      ...pagination(query),
    });
  }

  async showPost(user: string, query: PaginationQueryDto) {
    return this.prisma.posts.findMany({
      where: {
        author: { user },
        show: true,
      },
      ...pagination(query),
      orderBy: {
        createdAt: 'asc',
      },
    });
  }
}
