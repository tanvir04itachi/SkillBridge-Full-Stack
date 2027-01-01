const e2e = require('./jest-e2e.config.js');

/** Runs the unit and end-to-end tests together, and fails below the limits of NFR-28. */
module.exports = {
  ...e2e,
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '.*\\.(e2e-)?spec\\.ts$',
  collectCoverage: true,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/main.ts',
    '!src/**/*.spec.ts',
    '!src/database/{seed,backup,restore,pg-tools,demo-code}.ts',
    '!src/database/seeds/**',
  ],
  coverageReporters: ['text', 'lcov'],
  coverageThreshold: {
    global: { lines: 70 },
    'src/contracts/': { lines: 90 },
    'src/payments/': { lines: 90 },
    'src/wallet/': { lines: 90 },
  },
};
