import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Integration files each start their own in-memory MongoDB.
    testTimeout: 20_000,
    hookTimeout: 120_000, // the first run downloads a MongoDB binary
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret',
      RANGER_INVITE_CODE: 'TEST-RANGER',
      UPLOAD_DIR: path.join(os.tmpdir(), 'vanraksha-test-uploads'),
    },
  },
});
