import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from '@/app.module';
import { configureApp } from '@/app.setup';
import { swaggerExamples } from '@/common/swagger/swagger-examples';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const configService = app.get(ConfigService);
  const port = configService.get<number>('port') ?? 4000;

  configureApp(app);
  app.enableShutdownHooks();
  if (configService.get<string>('nodeEnv') !== 'production') setupSwagger(app);

  await app.listen(port);
}

function setupSwagger(app: INestApplication): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('SkillBridge Demo API')
    .setDescription(
      [
        'Locally hosted SkillBridge demo backend. No real payments, university APIs, or identity providers are connected.',
        '',
        '### Quick demo workflow',
        '1. Run `POST /api/v1/auth/login` with `student.one@aiub.demo` / `DemoPass!123`.',
        '2. Copy the returned `data.accessToken` and click **Authorize**. Enter `Bearer <accessToken>`.',
        '3. Try `GET /api/v1/me/recommended-jobs`, `GET /api/v1/contracts` or `GET /api/v1/wallet`.',
        '4. Staff accounts need a `twoFactorCode`. Print the current codes with `npm run demo:code`.',
        '5. For a new account, register and inspect confirmation/reset messages through the admin-only mail inbox.',
        '',
        'Money is virtual. Amounts are whole poisha (100 poisha = BDT 1). Requests that move money need an `Idempotency-Key` header.',
        '',
        '**Seed password for all demo accounts:** `DemoPass!123`',
        '**Refresh token:** stored in the `skillbridge_refresh_token` HttpOnly cookie.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addServer('http://localhost:4000', 'Local development server')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Paste the access token returned by login.',
      },
      'access-token',
    )
    .addCookieAuth(
      'skillbridge_refresh_token',
      { type: 'apiKey', in: 'cookie', description: 'Automatically set by login/refresh.' },
      'refresh-cookie',
    )
    .addGlobalResponse({
      status: 400,
      description: 'Validation or business-rule error in RFC 7807-style format.',
      schema: { example: swaggerExamples.errorResponse },
    })
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
    },
  });
}

void bootstrap();
