import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: { NODE_ENV: 'test' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      exclude: [
        'node_modules/**',
        'src/scripts/seed.js',
        'src/server.js',
        'vitest.config.js',
        'tests/**',
      ],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: { statements: 70, branches: 60 },
    },
  },
});
