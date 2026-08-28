import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDTO } from './dto/login.dto';
import { RegisterDTO } from './dto/register.dto';
import { JwtAuthGuard } from './jwt/jwt-auth.guard';
import { CurrentUser } from './user-decorator';
import type { JwtPayload } from './jwt/jwt-payload.interface';

@Controller('auth')
export class AuthController {
  private readonly refreshCookieName = 'savepoint3d_refresh';

  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {
    const production = this.configService.get<string>('NODE_ENV') === 'production';
    const secureCookie =
      this.configService.get<string>('REFRESH_COOKIE_SECURE') === 'true';

    if (production && !secureCookie) {
      throw new Error(
        'REFRESH_COOKIE_SECURE deve ser true quando NODE_ENV=production',
      );
    }
  }

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000, blockDuration: 60_000 } })
  register(@Body() dto: RegisterDTO) {
    return this.authService.register(dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60_000, blockDuration: 300_000 } })
  async login(
    @Body() dto: LoginDTO,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { refreshToken, refreshTokenExpiresAt, ...result } =
      await this.authService.login(dto);

    this.setRefreshCookie(response, refreshToken, refreshTokenExpiresAt);
    return result;
  }

  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @Throttle({ default: { limit: 20, ttl: 60_000, blockDuration: 60_000 } })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      const { refreshToken, refreshTokenExpiresAt, ...result } =
        await this.authService.refresh(this.readRefreshCookie(request));

      this.setRefreshCookie(response, refreshToken, refreshTokenExpiresAt);
      return result;
    } catch (error) {
      response.clearCookie(this.refreshCookieName, this.refreshCookieOptions());
      throw error;
    }
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.logout(this.readRefreshCookie(request));
    response.clearCookie(this.refreshCookieName, this.refreshCookieOptions());
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: JwtPayload) {
    return user;
  }

  private setRefreshCookie(
    response: Response,
    refreshToken: string,
    expires: Date,
  ): void {
    response.setHeader('Cache-Control', 'no-store');
    response.cookie(this.refreshCookieName, refreshToken, {
      ...this.refreshCookieOptions(),
      expires,
    });
  }

  private refreshCookieOptions() {
    return {
      httpOnly: true,
      secure:
        this.configService.get<string>('REFRESH_COOKIE_SECURE') === 'true',
      sameSite: 'strict' as const,
      path: '/api/auth',
      maxAge: this.authService.getRefreshTokenLifetimeMs(),
    };
  }

  private readRefreshCookie(request: Request): string | undefined {
    const cookie = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${this.refreshCookieName}=`));

    if (!cookie) return undefined;

    const encodedValue = cookie.slice(this.refreshCookieName.length + 1);
    try {
      return decodeURIComponent(encodedValue);
    } catch {
      return undefined;
    }
  }
}
