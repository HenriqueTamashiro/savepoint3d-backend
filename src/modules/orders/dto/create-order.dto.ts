import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Min,
  Max,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { IsCpf } from '../../common/cpf';

export const BRAZILIAN_STATES = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;

export class CreateOrderItemDto {
  @IsString()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(100)
  quantity: number;
}

// Quem compra. O frontend envia CPF e telefone só com dígitos.
export class OrderCustomerDto {
  @IsString()
  @Length(3, 120)
  name: string;

  @IsCpf()
  cpf: string;

  @Matches(/^\d{10,11}$/, {
    message: 'Telefone deve ter DDD + número (10 ou 11 dígitos)',
  })
  phone: string;
}

// Para onde vai o pedido.
export class ShippingAddressDto {
  @Matches(/^\d{8}$/, { message: 'CEP deve ter 8 dígitos' })
  zip: string;

  @IsString() @Length(2, 150) street: string;
  @IsString() @Length(1, 20) number: string;
  @IsOptional() @IsString() @MaxLength(80) complement?: string;
  @IsString() @Length(2, 80) district: string;
  @IsString() @Length(2, 80) city: string;
  @IsIn(BRAZILIAN_STATES, { message: 'UF inválida' }) state: string;
}

export class CreateOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(50)
  couponCode?: string;

  @ValidateNested()
  @Type(() => OrderCustomerDto)
  customer: OrderCustomerDto;

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shipping: ShippingAddressDto;
}
