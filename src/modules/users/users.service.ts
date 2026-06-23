import { Injectable } from '@nestjs/common';
import { User } from '../interfaces';

@Injectable()
export class UserService {
  constructor(private readonly user: User) {}
}
