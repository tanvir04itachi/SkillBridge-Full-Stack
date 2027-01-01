import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';

import '@/database/pg-types';
import { entities } from '@/database/entities/registry';

const dataSource = new DataSource({
  type: 'postgres',
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
  database: process.env.DATABASE_NAME ?? 'skillbridge',
  username: process.env.DATABASE_USER ?? 'postgres',
  password: process.env.DATABASE_PASSWORD ?? '1234',
  entities,
  migrations: [`${__dirname}/migrations/*{.js,.ts}`],
  synchronize: false,
});

export default dataSource;
