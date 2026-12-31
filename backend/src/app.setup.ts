import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import {
  HttpExceptionProblemFilter,
  validationException,
} from '@/common/filters/http-exception.filter';
import { ResponseMetaInterceptor } from '@/common/interceptors/response-meta.interceptor';
import { correlationIdMiddleware } from '@/common/middleware/correlation-id.middleware';

/** HTTP behaviour shared by the running server and the end-to-end tests. */
export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const isProduction = configService.get<string>('nodeEnv') === 'production';

  app.setGlobalPrefix('api/v1');
  app.use(correlationIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: {
        // Local development runs on plain HTTP, where upgrading requests would break Swagger.
        directives: { upgradeInsecureRequests: isProduction ? [] : null },
      },
    }),
  );
  app.use(cookieParser());
  app.enableCors({
    origin: configService.get<string>('frontendOrigin') ?? 'http://localhost:3000',
    credentials: true,
    exposedHeaders: ['X-Correlation-Id'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationException,
    }),
  );
  app.useGlobalFilters(new HttpExceptionProblemFilter());
  app.useGlobalInterceptors(new ResponseMetaInterceptor());
}
