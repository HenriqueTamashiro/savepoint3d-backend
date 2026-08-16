import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DataBaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { PostController } from './modules/posts/post.controller';
import { PostService } from './modules/posts/posts.service';
import { UserService } from './modules/users/user.service';
import { OrdersController } from './modules/orders/orders.controller';
import { OrdersService } from './modules/orders/orders.service';
import { UploadsController } from './modules/uploads/uploads.controller';
import { AdminController } from './modules/admin/admin.controller';
import { AdminService } from './modules/admin/admin.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DataBaseModule,
    AuthModule,
  ],
  controllers: [AppController, PostController, OrdersController, UploadsController, AdminController],
  providers: [AppService, UserService, PostService, OrdersService, AdminService],
})
export class AppModule {}
