import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { RolesTypes } from '../../generated/prisma/enums';
import { CurrentUser } from '../auth/user-decorator';
import type { JwtPayload } from '../auth/jwt/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AdminService } from './admin.service';
import { CreateAdminProductDto, UpdateAdminProductDto } from './dto/admin-product.dto';
import { UpdateAdminUserDto } from './dto/admin-user.dto';
import { UpdateAdminOrderDto } from './dto/admin-order.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RolesTypes.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('products') products(@Query() pagination: PaginationQueryDto) { return this.adminService.listProducts(pagination); }
  @Post('products') createProduct(@CurrentUser() admin: JwtPayload, @Body() dto: CreateAdminProductDto) { return this.adminService.createProduct(admin.sub, dto); }
  @Patch('products/:productId') updateProduct(@Param('productId') productId: string, @Body() dto: UpdateAdminProductDto) { return this.adminService.updateProduct(productId, dto); }
  @Delete('products/:productId') removeProduct(@Param('productId') productId: string) { return this.adminService.removeProduct(productId); }
  @Get('users') users(@Query() pagination: PaginationQueryDto) { return this.adminService.listUsers(pagination); }
  @Patch('users/:userId') updateUser(@CurrentUser() admin: JwtPayload, @Param('userId') userId: string, @Body() dto: UpdateAdminUserDto) { return this.adminService.updateUser(admin.sub, userId, dto); }
  @Delete('users/:userId') deleteUser(@CurrentUser() admin: JwtPayload, @Param('userId') userId: string) { return this.adminService.deleteUser(admin.sub, userId); }
  @Get('orders') orders(@Query() pagination: PaginationQueryDto) { return this.adminService.listOrders(pagination); }
  @Patch('orders/:orderId') updateOrder(@Param('orderId') orderId: string, @Body() dto: UpdateAdminOrderDto) { return this.adminService.updateOrder(orderId, dto); }
}
