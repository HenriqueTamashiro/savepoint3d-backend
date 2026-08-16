import { IsBoolean, IsEnum, IsInt, IsNumberString, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ItemType } from '../../../generated/prisma/enums';

export class CreateAdminProductDto {
  @IsOptional() @IsString() postId?: string;
  @IsString() @MaxLength(100) category: string;
  @IsString() @MaxLength(100) categoryLabel: string;
  @IsString() @MaxLength(150) name: string;
  @IsOptional() @IsString() @MaxLength(100) scale?: string;
  @IsOptional() @IsString() @MaxLength(100) material?: string;
  @IsNumberString() price: string;
  @IsOptional() @IsString() @MaxLength(100) tag?: string;
  @IsOptional() @IsInt() @Min(0) stock?: number | null;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) alt?: string;
  @IsOptional() @IsEnum(ItemType) location?: ItemType;
}

export class UpdateAdminProductDto {
  @IsOptional() @IsString() @MaxLength(100) category?: string;
  @IsOptional() @IsString() @MaxLength(100) categoryLabel?: string;
  @IsOptional() @IsString() @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(100) scale?: string;
  @IsOptional() @IsString() @MaxLength(100) material?: string;
  @IsOptional() @IsNumberString() price?: string;
  @IsOptional() @IsString() @MaxLength(100) tag?: string;
  @IsOptional() @IsInt() @Min(0) stock?: number | null;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) alt?: string;
  @IsOptional() @IsEnum(ItemType) location?: ItemType;
  @IsOptional() @IsBoolean() active?: boolean;
}
