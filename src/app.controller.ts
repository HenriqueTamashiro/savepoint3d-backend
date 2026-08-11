import { Controller, Get, Param, Post, Body } from '@nestjs/common';
import { AppService } from './app.service';
import { UserService } from './modules/users/users.service';
import { PostService } from './modules/posts/posts.service';
import { parseType } from './modules/posts/typeValidator';
import type { ItemType } from './generated/prisma/enums';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private userService: UserService,
    private postService: PostService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('user')
  getUser() {
    return this.userService.findUser();
  }

  @Get(':user/post')
  getPost(@Param('user') user: string) {
    return this.postService.showPost(user);
  }

  @Get(':user/post/items')
  getitems(@Param('user') user: string) {
    return this.postService.showPostItem(user);
  }

  @Post('register')
  registerUser(
    @Body()
    body: {
      user: string;
      role: string;
      hashedPassword: string;
      imageUrl: string;
    },
  ) {
    return this.userService.registerUser(body);
  }
  @Post(':user/posts')
  postUser(
    @Param('user') user: string,
    @Body()
    body: {
      title: string;
      content: string;
      type: string;
      tag: string;
      imageUrl: string;
    },
  ) {
    const type = parseType(body.type);
    return this.postService.postUser(user, { ...body, type });
  }

  @Post(':user/:post/items')
  postItems(
    @Param('user') user: string,
    @Param('post') postId: string,
    @Body()
    body: {
      items: {
        category: string;
        categoryLabel?: string;
        name?: string;
        scale?: string;
        material?: string;
        price: string;
        tag?: string;
        stock?: number;
        imageUrl?: string;
        alt?: string;
        location?: ItemType;
      }[];
    },
  ) {
    return this.postService.createPostItems(user, postId, body);
  }
}
