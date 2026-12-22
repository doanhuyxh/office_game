import { defineConfig } from 'orval';

export default defineConfig({
  officehub: {
    input: process.env.OPENAPI_URL ?? 'http://localhost:5080/openapi/v1.json',
    output: { target: 'src/types/generated/index.ts', client: 'fetch', mode: 'single', schemas: 'src/types/generated/model' },
  },
});
