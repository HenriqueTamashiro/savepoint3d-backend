import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class UserService {
  constructor(private prisma: PrismaService) {}

  async findUser() {
    return this.prisma.user.findMany({
      include: {
        posts: { include: { items: true } },
      },
    });
  }

  async registerUser(data: {
    user: string;
    role: string;
    hashedPassword: string;
    imageUrl: string;
  }) {
    return this.prisma.user.create({ data });
  }
}
