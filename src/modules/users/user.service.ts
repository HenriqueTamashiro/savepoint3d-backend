import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) {}

  async findUser() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        user: true,
        role: true,
        posts: {
          include: {
            items: true,
          },
        },
      },
    });
  }
}
