import {
  BadRequestException,
  Controller,
  ParseFilePipeBuilder,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { diskStorage } from 'multer';
import { join } from 'path';
import { RolesTypes } from '../../generated/prisma/enums';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

@Controller('uploads')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RolesTypes.ADMIN)
export class UploadsController {
  @Post('images')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: diskStorage({
        destination: join(process.cwd(), 'uploads'),
        filename: (_request, file, callback) =>
          callback(null, `${randomUUID()}${IMAGE_EXTENSIONS[file.mimetype] ?? ''}`),
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        if (!IMAGE_EXTENSIONS[file.mimetype]) {
          callback(new BadRequestException('Formato de imagem não permitido'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  uploadImage(
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addMaxSizeValidator({ maxSize: 5 * 1024 * 1024 })
        .addFileTypeValidator({ fileType: /^image\/(jpeg|png|webp|gif)$/ })
        .build({ fileIsRequired: true }),
    )
    file: Express.Multer.File,
  ) {
    return { url: `/uploads/${file.filename}` };
  }
}
