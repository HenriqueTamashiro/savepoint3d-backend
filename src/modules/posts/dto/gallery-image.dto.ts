import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class GalleryImageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @Matches(/^(https?:\/\/[^\s]+|\/(?!\/)[^\s]+)$/)
  imageUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  alt?: string;
}

export class ProductGalleryDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => GalleryImageDto)
  galleryImages?: GalleryImageDto[];
}
