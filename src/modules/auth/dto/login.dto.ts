import { IsString } from 'class-validator';

export class LoginDTO {
  @IsString()
  user: string;

  @IsString()
  password: string;
}
