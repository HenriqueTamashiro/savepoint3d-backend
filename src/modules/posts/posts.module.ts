import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PostController } from './post.controller';
import { PostService } from './posts.service';

@Module({
  imports: [AuthModule],
  controllers: [PostController],
  providers: [PostService],
})
export class PostsModule {}
