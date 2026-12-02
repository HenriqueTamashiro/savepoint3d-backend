import { Body, Controller, Get, Header, Put, UseGuards } from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { CurrentUser } from '../auth/user-decorator';
import { UpdateBuyerProfileDto } from './dto/update-buyer-profile.dto';
import { ProfileService } from './profile.service';

// 🔒 Não há id na URL: o dono é sempre quem está logado (sub do JWT).
// no-store: respostas com CPF/endereço não ficam em cache (LGPD art. 46).
@Controller('me')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  // GET /api/me/buyer-profile → { customer, shipping } ou null
  @Get('buyer-profile')
  @Header('Cache-Control', 'no-store')
  getBuyerProfile(@CurrentUser() authenticatedUser: JwtPayload) {
    return this.profileService.getBuyerProfile(authenticatedUser.sub);
  }

  // PUT /api/me/buyer-profile  { customer: {...}, shipping: {...} }
  @Put('buyer-profile')
  @Header('Cache-Control', 'no-store')
  updateBuyerProfile(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Body() dto: UpdateBuyerProfileDto,
  ) {
    return this.profileService.updateBuyerProfile(authenticatedUser.sub, dto);
  }
}
