import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { RolesTypes } from '../../generated/prisma/enums';
import type { JwtPayload } from '../auth/jwt/jwt-payload.interface';
import { CurrentUser } from '../auth/user-decorator';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CreatePostItemsDto } from './dto/create-post-items.dto';
import { PostService } from './posts.service';
import { parseType } from './typeValidator';
import { SavePostDto } from './dto/save-post.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CatalogQueryDto } from './dto/catalog-query.dto';

@Controller()
export class PostController {
  constructor(private readonly postService: PostService) {}

  @Get('posts')
  getPublicPosts(@Query() query: CatalogQueryDto) {
    return this.postService.showPublicPosts({
      type: query.type ? parseType(query.type) : undefined,
      category: query.category,
    }, query);
  }

  @Get('items')
  getPublicItems(@Query() query: CatalogQueryDto) {
    return this.postService.showPublicPostItems(query.category, query);
  }

  @Get(':user/post')
  getPost(@Param('user') user: string, @Query() pagination: PaginationQueryDto) {
    return this.postService.showPost(user, pagination);
  }

  @Get(':user/post/items')
  getitems(@Param('user') user: string, @Query() pagination: PaginationQueryDto) {
    return this.postService.showPostItem(user, pagination);
  }

  @Post('posts')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolesTypes.ADMIN)
  postUser(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Body()
    body: SavePostDto,
  ) {
    const type = parseType(body.type);

    return this.postService.postUser(authenticatedUser.sub, {
      ...body,
      type,
    });
  }

  @Patch('posts/:postId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolesTypes.ADMIN)
  updatePost(@Param('postId') postId: string, @Body() body: SavePostDto) {
    return this.postService.updatePost(postId, body);
  }

  @Post('posts/:postId/items')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RolesTypes.ADMIN)
  postItems(
    @CurrentUser() authenticatedUser: JwtPayload,
    @Param('postId') postId: string,
    @Body() body: CreatePostItemsDto,
  ) {
    return this.postService.createPostItems(
      authenticatedUser.sub,
      postId,
      body,
    );
  }
}
