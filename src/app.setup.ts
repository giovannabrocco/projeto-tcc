import { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { criarValidationPipe } from './common/validation';
import { env } from './config/env';

export function configurarApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.enableCors({ origin: env.corsOrigins, credentials: true });
  if (env.trustProxy) (app.getHttpAdapter().getInstance() as any).set('trust proxy', 1);
  app.useGlobalPipes(criarValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  return app;
}
