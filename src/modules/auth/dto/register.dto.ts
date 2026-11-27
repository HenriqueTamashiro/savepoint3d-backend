import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class RegisterDTO {
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  @IsNotEmpty()
  user!: string;

  @IsString()
  @Length(8, 100)
  @IsNotEmpty()
  password!: string;
}
