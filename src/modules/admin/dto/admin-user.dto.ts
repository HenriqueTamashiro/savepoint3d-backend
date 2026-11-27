import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { RolesTypes } from '../../../generated/prisma/enums';

export class UpdateAdminUserDto {
  @IsOptional()
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  user?: string;
  @IsOptional() @IsEnum(RolesTypes) role?: RolesTypes;
  @IsOptional() @IsBoolean() blocked?: boolean;
  @IsOptional() @IsString() @Length(8, 100) password?: string;
}
