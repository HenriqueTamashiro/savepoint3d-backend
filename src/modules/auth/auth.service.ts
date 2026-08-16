import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../../database/prisma.service';
import { LoginDTO } from './dto/login.dto';
import { RegisterDTO } from './dto/register.dto';
import type { JwtPayload } from './jwt/jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prismaService: PrismaService,
  ) {}

  async register(dto: RegisterDTO) {
    const usedUser = await this.prismaService.user.findUnique({
      where: { user: dto.user },
    });

    if (usedUser) {
      throw new ConflictException('Nome de usuário indisponível');
    }

    const hashedPassword = await argon2.hash(dto.password);

    return this.prismaService.user.create({
      data: {
        user: dto.user,
        hashedPassword,
      },
      select: {
        id: true,
        user: true,
        role: true,
      },
    });
  }

  async login(dto: LoginDTO) {
    const user = await this.prismaService.user.findUnique({
      where: {
        user: dto.user,
      },
    });

    if (!user || user.blocked || user.deletedAt) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const passwordMatches = await argon2.verify(
      user.hashedPassword,
      dto.password,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const payload: JwtPayload = {
      sub: user.id,
      user: user.user,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
    };
  }
}
