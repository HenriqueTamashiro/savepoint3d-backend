import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaymentMethod } from '../../../generated/prisma/enums';

export const MAX_INSTALLMENTS = 10;

export class CreatePaymentDto {
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  // Cartão novo: exigido quando é cartão e não veio savedCardId.
  // É o token do gateway, nunca o número do cartão.
  @ValidateIf(
    (dto: CreatePaymentDto) =>
      dto.method === PaymentMethod.CARD && dto.savedCardId === undefined,
  )
  @IsString()
  @Length(8, 500)
  cardToken?: string;

  // Cartão salvo: o id da nossa tabela SavedCard (o service confere o dono).
  @IsOptional()
  @IsUUID()
  savedCardId?: string;

  // Consentimento para guardar o cartão novo (caixa desmarcada por padrão).
  @IsOptional()
  @IsBoolean()
  saveCard?: boolean;

  @ValidateIf((dto: CreatePaymentDto) => dto.method === PaymentMethod.CARD)
  @IsInt()
  @Min(1)
  @Max(MAX_INSTALLMENTS)
  installments?: number;
}
