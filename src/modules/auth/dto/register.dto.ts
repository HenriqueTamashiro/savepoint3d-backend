import { IsString, Length, Matches } from 'class-validator';

export class RegisterDTO {
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  user: string;

  @IsString()
  @Length(8, 100)
  password: string;
}
