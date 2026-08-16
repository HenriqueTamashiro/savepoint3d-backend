import { IsEnum } from 'class-validator';
import { OrderStatus } from '../../../generated/prisma/enums';

export class UpdateAdminOrderDto {
  @IsEnum(OrderStatus)
  status: OrderStatus;
}
