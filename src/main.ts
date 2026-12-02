import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { join } from 'path';

async function application() {
  // rawBody: guarda o corpo original da requisição, necessário para conferir
  // a assinatura do webhook do gateway de pagamento.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  const configuredPort = process.env.PORT ?? '3001';
  const parsedPort = Number(configuredPort);

  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65_535) {
    throw new Error(`PORT inválida: ${configuredPort}`);
  }

  let port = parsedPort;
  const production = process.env.NODE_ENV === 'production';
  const maxAttempts = production ? 1 : 10;

  app.setGlobalPrefix('api');
  app.use(helmet());
  app.enableShutdownHooks();

  if (process.env.TRUST_PROXY === 'true') {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }

  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowedOrigins.length > 0) {
    app.enableCors({
      origin: allowedOrigins,
      credentials: true,
    });
  }

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads/',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await app.listen(port);
      console.log(`Rodando na porta: ${port}`);
      return;
    } catch (e: unknown) {
      const nodeError = e as NodeJS.ErrnoException;

      if (nodeError.code !== 'EADDRINUSE') {
        throw e;
      }

      if (production) {
        throw new Error(`A porta ${port} já está em uso em produção`, {
          cause: e,
        });
      }
    }
    port++;
  }

  throw new Error(
    `Não foi possível iniciar o servidor após ${maxAttempts} tentativas`,
  );
}
application().catch((error: unknown) => {
  console.error('Falha fatal ao iniciar a aplicação', error);
  process.exitCode = 1;
});
