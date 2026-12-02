import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import {
  OrderCustomerDto,
  ShippingAddressDto,
} from '../../orders/dto/create-order.dto';

// Mesmas regras do checkout: CPF válido, telefone com DDD, CEP com 8 dígitos, UF da lista.
export class UpdateBuyerProfileDto {
  @ValidateNested()
  @Type(() => OrderCustomerDto)
  customer: OrderCustomerDto;

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shipping: ShippingAddressDto;
}
