import mongoose from 'mongoose';

let memoryServer = null;

/**
 * Connects Mongoose. Pass "memory" to spin up a throwaway in-memory MongoDB,
 * which is handy for demos on machines without MongoDB installed.
 */
export async function connectDB(uri) {
  let target = uri;

  if (uri === 'memory') {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create({
      // MongoDB 8 won't build indexes with < 500 MB free disk; harmless for a throwaway demo DB.
      instance: { args: ['--setParameter', 'indexBuildMinAvailableDiskSpaceMB=0'] },
    });
    target = memoryServer.getUri('vanraksha');
    console.log('[db] Using in-memory MongoDB: data is lost when the server stops');
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(target, { serverSelectionTimeoutMS: 10_000 });
  console.log(`[db] Connected to ${mongoose.connection.host}/${mongoose.connection.name}`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
