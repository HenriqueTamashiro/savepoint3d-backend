import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function application() {
  const app = await NestFactory.create(AppModule);
  await app.listen(process.env.PORT ?? 3001);
  console.log(`Rodando na porta: ${process.env.PORT}`);
}
application().catch((e) => console.log(e));
