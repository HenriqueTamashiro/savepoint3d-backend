import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { LoginDTO } from './dto/login.dto';
import { RegisterDTO } from './dto/register.dto';
import type { JwtPayload } from './jwt/jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prismaService: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDTO) {
    const userLower = dto.user.toLowerCase();
    const usedUser = await this.prismaService.user.findFirst({
      where: {
        user: {
          equals: userLower,
          mode: 'insensitive',
        },
      },
    });

    if (usedUser) {
      throw new ConflictException('Nome de usuário indisponível');
    }

    const hashedPassword = await argon2.hash(dto.password);

    try {
      return await this.prismaService.user.create({
        data: {
          user: userLower,
          hashedPassword,
        },
        select: {
          id: true,
          user: true,
          role: true,
        },
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Nome de usuário indisponível');
      }
      throw error;
    }
  }

  async login(dto: LoginDTO) {
    const userLower = dto.user.toLowerCase();
    const user = await this.prismaService.user.findFirst({
      where: {
        user: {
          equals: userLower,
          mode: 'insensitive',
        },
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

    return this.createSession(user);
  }

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token não informado');
    }

    const now = new Date();
    const currentTokenHash = this.hashRefreshToken(refreshToken);
    const session = await this.prismaService.refreshSession.findUnique({
      where: { tokenHash: currentTokenHash },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.user.blocked ||
      session.user.deletedAt
    ) {
      throw new UnauthorizedException('Refresh token inválido ou expirado');
    }

    const rotatedRefreshToken = this.generateRefreshToken();
    const rotatedTokenHash = this.hashRefreshToken(rotatedRefreshToken);
    const refreshTokenExpiresAt = this.getRefreshTokenExpiresAt();
    const rotated = await this.prismaService.refreshSession.updateMany({
      where: {
        id: session.id,
        tokenHash: currentTokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        tokenHash: rotatedTokenHash,
        expiresAt: refreshTokenExpiresAt,
      },
    });

    if (rotated.count !== 1) {
      throw new UnauthorizedException('Refresh token já utilizado');
    }

    return {
      accessToken: await this.createAccessToken(session.user),
      refreshToken: rotatedRefreshToken,
      refreshTokenExpiresAt,
    };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;

    await this.prismaService.refreshSession.updateMany({
      where: {
        tokenHash: this.hashRefreshToken(refreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  getRefreshTokenLifetimeMs(): number {
    const configuredDays = Number(
      this.configService.get<string>('REFRESH_TOKEN_TTL_DAYS') ?? '30',
    );
    const days =
      Number.isFinite(configuredDays) && configuredDays > 0
        ? configuredDays
        : 30;

    return days * 24 * 60 * 60 * 1000;
  }

  private async createSession(user: {
    id: string;
    user: string;
    role: string;
  }) {
    await this.cleanupStaleSessions();

    const refreshToken = this.generateRefreshToken();
    const refreshTokenExpiresAt = this.getRefreshTokenExpiresAt();

    await this.prismaService.refreshSession.create({
      data: {
        userId: user.id,
        tokenHash: this.hashRefreshToken(refreshToken),
        expiresAt: refreshTokenExpiresAt,
      },
    });

    return {
      accessToken: await this.createAccessToken(user),
      refreshToken,
      refreshTokenExpiresAt,
    };
  }

  private createAccessToken(user: {
    id: string;
    user: string;
    role: string;
  }): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      user: user.user,
      role: user.role,
    };

    return this.jwtService.signAsync(payload);
  }

  private generateRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  private hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

  private getRefreshTokenExpiresAt(): Date {
    return new Date(Date.now() + this.getRefreshTokenLifetimeMs());
  }

  private async cleanupStaleSessions(): Promise<void> {
    const now = new Date();
    const revokedRetention = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    await this.prismaService.refreshSession.deleteMany({
      where: {
        OR: [
          { expiresAt: { lte: now } },
          { revokedAt: { not: null }, updatedAt: { lte: revokedRetention } },
        ],
      },
    });
  }
}
