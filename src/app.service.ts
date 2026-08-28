import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHealth() {
    return {
      status: 'Online',
      service: 'savepoint3d-backend',
    };
  }
}
