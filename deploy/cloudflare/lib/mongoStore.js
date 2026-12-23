import { MongoClient } from 'mongodb';

/**
 * MongoDB Atlas store over the official Node driver (Workers nodejs_compat;
 * the Atlas Data API is retired). Workers may not share sockets between
 * requests, so each request opens one small client and closes it.
 * Collections: `waitlist` (unique email) and `waitlist_hits` (TTL 1 h).
 */
let indexesReady = false;

export async function openMongoStore(env) {
  const client = new MongoClient(env.MONGODB_URI, {
    maxPoolSize: 1,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    appName: 'sina-waitlist',
  });
  await client.connect();
  const db = client.db(env.MONGODB_DB || 'sina');
  const list = db.collection('waitlist');
  const hits = db.collection('waitlist_hits');
  if (!indexesReady) {
    await Promise.all([
      list.createIndex({ email: 1 }, { unique: true }),
      list.createIndex({ createdAt: -1 }),
      hits.createIndex({ at: 1 }, { expireAfterSeconds: 3600 }),
      hits.createIndex({ ipHash: 1, at: -1 }),
    ]).catch(() => undefined);
    indexesReady = true;
  }
  return {
    countHits: (ipHash, since) => hits.countDocuments({ ipHash, at: { $gte: since } }),
    addHit: (ipHash, at) => hits.insertOne({ ipHash, at }),
    async upsert(entry) {
      try {
        const r = await list.updateOne({ email: entry.email }, { $setOnInsert: entry }, { upsert: true });
        return { created: r.upsertedCount === 1 };
      } catch (e) {
        if (e && e.code === 11000) return { created: false }; // same email at the same moment
        throw e;
      }
    },
    markWelcome: (email, welcome) => list.updateOne({ email }, { $set: { welcome } }),
    close: () => client.close(),
  };
}
