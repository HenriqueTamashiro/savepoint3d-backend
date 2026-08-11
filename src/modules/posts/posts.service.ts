import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ItemType, PostType } from '../../generated/prisma/enums';

@Injectable()
export class PostService {
  constructor(private prisma: PrismaService) {}

  async postUser(
    user: string,
    data: {
      title: string;
      content: string;
      type: PostType;
      tag: string;
      imageUrl: string;
    },
  ) {
    return this.prisma.posts.create({
      data: {
        author: { connect: { user } },
        title: data.title,
        content: data.content,
        type: data.type,
        tag: data.tag,
        imageUrl: data.imageUrl,
      },
    });
  }

  async createPostItems(
    user: string,
    postId: string,
    data: {
      items: {
        category: string;
        categoryLabel?: string;
        name?: string;
        scale?: string;
        material?: string;
        price: string;
        tag?: string;
        stock?: number;
        imageUrl?: string;
        alt?: string;
        location?: ItemType;
      }[];
    },
  ) {
    const searchPost = await this.prisma.posts.findFirst({
      where: {
        id: postId,
        author: { user },
      },
    });

    if (!searchPost) {
      throw new NotFoundException(
        `Post "${postId}" não encontrado para o usuário "${user}".`,
      );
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
          })),
        },
      },
      include: {
        items: true,
      },
    });
  }

  async showPostItem(user: string) {
    return this.prisma.postItem.findMany({
      where: {
        post: {
          author: {
            user,
          },
        },
      },
    });
  }

  async showPost(user: string) {
    return this.prisma.posts.findMany({
      where: {
        author: { user },
      },
    });
  }
}
