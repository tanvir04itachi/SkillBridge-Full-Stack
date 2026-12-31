import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';

import { AppModule } from '@/app.module';
import { HttpExceptionProblemFilter } from '@/common/filters/http-exception.filter';
import { CorrelationIdInterceptor } from '@/common/interceptors/correlation-id.interceptor';
import { swaggerExamples } from '@/common/swagger/swagger-examples';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const port = configService.get<number>('port') ?? 4000;

  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.enableCors({
    origin: configService.get<string>('frontendOrigin') ?? 'http://localhost:3000',
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionProblemFilter());
  app.useGlobalInterceptors(new CorrelationIdInterceptor());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('SkillBridge Demo API')
    .setDescription(
      [
        'Locally hosted SkillBridge demo backend. No real payments, university APIs, or identity providers are connected.',
        '',
        '### Quick demo workflow',
        '1. Run `POST /api/v1/auth/login` with `student.one@aiub.demo` / `DemoPass!123`.',
        '2. Copy the returned `data.accessToken` and click **Authorize**. Enter `Bearer <accessToken>`.',
        '3. Try `GET /api/v1/me`, `GET /api/v1/universities`, or the verification endpoints.',
        '4. For a new account, register and inspect confirmation/reset messages through the admin-only mail inbox when `MAIL_MODE=mock`.',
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

  await app.listen(port);
}

void bootstrap();
