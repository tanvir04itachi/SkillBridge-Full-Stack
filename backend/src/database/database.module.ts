import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { join } from 'node:path';

import '@/database/pg-types';
import { entities } from '@/database/entities/registry';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres' as const,
        host: configService.getOrThrow<string>('database.host'),
        port: configService.getOrThrow<number>('database.port'),
        database: configService.getOrThrow<string>('database.name'),
        username: configService.getOrThrow<string>('database.username'),
        password: configService.getOrThrow<string>('database.password'),
        entities,
        migrations: [join(__dirname, 'migrations/*{.js,.ts}')],
        synchronize: false,
        migrationsRun: false,
        logging: configService.get<string>('nodeEnv') === 'development' ? ['error'] : false,
        extra: { max: 10 },
      }),
    }),
  ],
})
export class DatabaseModule {}
