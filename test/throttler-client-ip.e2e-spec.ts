import { Controller, Get, INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';

@Controller('ping')
class PingController {
  @Get()
  ping(): { ok: boolean } {
    return { ok: true };
  }
}

const createApp = async (
  trustProxy: number | boolean,
): Promise<INestApplication> => {
  const moduleRef = await Test.createTestingModule({
    imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 2 }])],
    controllers: [PingController],
    providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.set('trust proxy', trustProxy);
  await app.init();

  return app;
};

describe('Throttler con proxy', () => {
  it('sin trust proxy todos los clientes comparten un cupo', async () => {
    const app = await createApp(false);
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server)
      .get('/ping')
      .set('X-Forwarded-For', '1.1.1.1')
      .expect(200);
    await request(server)
      .get('/ping')
      .set('X-Forwarded-For', '1.1.1.1')
      .expect(200);
    await request(server)
      .get('/ping')
      .set('X-Forwarded-For', '2.2.2.2')
      .expect(429);
    await app.close();
  });

  it('con trust proxy cada cliente tiene su propio cupo', async () => {
    const app = await createApp(1);
    const server = app.getHttpServer() as Parameters<typeof request>[0];

    await request(server)
      .get('/ping')
      .set('X-Forwarded-For', '1.1.1.1')
      .expect(200);
    await request(server)
      .get('/ping')
      .set('X-Forwarded-For', '1.1.1.1')
      .expect(200);
    await request(server)
      .get('/ping')
      .set('X-Forwarded-For', '1.1.1.1')
      .expect(429);
    await request(server)
      .get('/ping')
      .set('X-Forwarded-For', '2.2.2.2')
      .expect(200);
    await app.close();
  });
});
