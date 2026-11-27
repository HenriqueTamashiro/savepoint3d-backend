import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { PostType } from '../../../generated/prisma/enums';

export class SavePostDto {
  @IsString()
  title!: string;

  @IsString()
  content!: string;

  @IsEnum(PostType)
  type!: PostType;

  @IsString()
  tag!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsBoolean()
  show?: boolean;
}
