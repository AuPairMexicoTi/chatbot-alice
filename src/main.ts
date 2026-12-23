import helmet from 'helmet';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });

  const logger = app.get(Logger);
  app.useLogger(logger);

  const configService = app.get(ConfigService);
  const prefix = configService.getOrThrow<string>('app.prefix');
  const port = configService.getOrThrow<number>('app.port');
  const corsOrigins = configService.getOrThrow<string[]>('app.corsOrigins');
  const swaggerEnabled =
    configService.getOrThrow<boolean>('app.swaggerEnabled');
  const allowedCorsOrigins = new Set([
    ...corsOrigins,
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
  ]);
  const corsOriginDelegate = (
    origin: string | undefined,
    callback: (error: Error | null, allow?: boolean) => void,
  ) => {
    if (!origin || allowedCorsOrigins.has(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error('CORS origin not allowed'));
  };

  // Detras de Caddy: toma la IP real de X-Forwarded-For para que el Throttler
  // lleve un cupo por cliente y no uno compartido por todo el trafico.
  app.set(
    'trust proxy',
    configService.getOrThrow<number | boolean>('app.trustProxy'),
  );

  app.use(helmet());
  app.enableCors({
    origin: corsOriginDelegate,
  });
  app.setGlobalPrefix(prefix);
  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  if (swaggerEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('ALICE API')
        .setDescription('Artificial Labile Intelligence Cybernetic Existence')
        .setVersion('0.1.0')
        .build(),
    );
    SwaggerModule.setup('docs', app, document);
  }

  await app.listen(port);

  logger.log({
    app: configService.getOrThrow<string>('app.name'),
    env: configService.getOrThrow<string>('app.nodeEnv'),
    port,
    prefix,
    swaggerEnabled,
    aiProvider: configService.getOrThrow<string>('ai.provider'),
    whatsappProvider: configService.getOrThrow<string>('whatsapp.provider'),
  });
}

void bootstrap();
