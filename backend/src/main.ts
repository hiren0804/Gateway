import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableCors({ origin: '*' });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }),
  );

  app.setGlobalPrefix('api');

  const config = new DocumentBuilder()
    .setTitle('API Builder')
    .setDescription('Connect, map and proxy any API source')
    .setVersion('1.0')
    .addTag('connections')
    .addTag('sources')
    .addTag('mappings')
    .addTag('proxy')
    .build(); 

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(3001, '0.0.0.0');
  console.log('API Builder backend running on http://localhost:3001'); // TODO: Replace with structured logger
  console.log('Swagger docs at http://localhost:3001/docs'); // TODO: Replace with structured logger
}

bootstrap();
