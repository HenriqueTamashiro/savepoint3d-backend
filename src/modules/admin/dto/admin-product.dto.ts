import { ProductGalleryDto } from '../../posts/dto/gallery-image.dto';
import {
  IsBoolean,
  IsDecimal,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { ItemType } from '../../../generated/prisma/enums';

const PRICE_PATTERN = /^(?:0\.(?:0[1-9]|[1-9]\d?)|[1-9]\d{0,9}(?:\.\d{1,2})?)$/;

export class CreateAdminProductDto extends ProductGalleryDto {
  @IsOptional() @IsString() postId?: string;
  @IsString() @MaxLength(100) category: string;
  @IsString() @MaxLength(100) categoryLabel: string;
  @IsString() @MaxLength(150) name: string;
  @IsOptional() @IsString() @MaxLength(100) scale?: string;
  @IsOptional() @IsString() @MaxLength(100) material?: string;
  @IsDecimal({ decimal_digits: '0,2' })
  @MaxLength(13)
  @Matches(PRICE_PATTERN)
  price: string;
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2' })
  @MaxLength(13)
  @Matches(PRICE_PATTERN)
  compareAtPrice?: string | null;
  @IsOptional() @IsString() @MaxLength(100) tag?: string;
  @IsOptional() @IsInt() @Min(0) stock?: number | null;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) alt?: string;
  @IsOptional() @IsEnum(ItemType) location?: ItemType;
}

export class UpdateAdminProductDto extends ProductGalleryDto {
  @IsOptional() @IsString() @MaxLength(100) category?: string;
  @IsOptional() @IsString() @MaxLength(100) categoryLabel?: string;
  @IsOptional() @IsString() @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(100) scale?: string;
  @IsOptional() @IsString() @MaxLength(100) material?: string;
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2' })
  @MaxLength(13)
  @Matches(PRICE_PATTERN)
  price?: string;
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2' })
  @MaxLength(13)
  @Matches(PRICE_PATTERN)
  compareAtPrice?: string | null;
  @IsOptional() @IsString() @MaxLength(100) tag?: string;
  @IsOptional() @IsInt() @Min(0) stock?: number | null;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(300) alt?: string;
  @IsOptional() @IsEnum(ItemType) location?: ItemType;
  @IsOptional() @IsBoolean() active?: boolean;
}
