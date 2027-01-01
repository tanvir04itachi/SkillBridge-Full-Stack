import { types } from 'pg';

const BIGINT = 20;
const NUMERIC = 1700;

/**
 * PostgreSQL returns bigint and numeric as text. Every amount in this system is limited far below
 * Number.MAX_SAFE_INTEGER, so converting them to numbers is exact.
 */
types.setTypeParser(BIGINT, Number);
types.setTypeParser(NUMERIC, Number);
