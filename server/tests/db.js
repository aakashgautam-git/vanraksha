import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll } from 'vitest';

/** Registers hooks that give the calling test file its own throwaway MongoDB. */
export function useTestDb() {
  let mongo;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      // MongoDB 8 refuses to build indexes with < 500 MB free disk; irrelevant for a throwaway test DB.
      instance: { args: ['--setParameter', 'indexBuildMinAvailableDiskSpaceMB=0'] },
    });
    await mongoose.connect(mongo.getUri('vanraksha-test'));
    // Geo queries need their 2dsphere indexes before the first test runs.
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
  });

  afterEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
  });
}
