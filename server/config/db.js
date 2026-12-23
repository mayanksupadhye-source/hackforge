import dns from 'node:dns';
import mongoose from 'mongoose';

const globalCache = globalThis.__hfMongoCache || {
  conn: null,
  promise: null,
};
globalThis.__hfMongoCache = globalCache;

let dnsConfigured = false;

export async function connectDB(mongoUri) {
  if (!mongoUri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB.');
  }

  if (globalCache.conn && mongoose.connection.readyState === 1) {
    return globalCache.conn;
  }

  // Some local/ISP DNS resolvers refuse Node's SRV lookups for mongodb+srv://
  if (!dnsConfigured && mongoUri.startsWith('mongodb+srv://')) {
    try {
      dns.setServers(['1.1.1.1', '8.8.8.8']);
    } catch {
      // Ignore if environment forbids custom DNS servers
    }
    dnsConfigured = true;
  }

  if (!globalCache.promise) {
    mongoose.set('strictQuery', true);
    const options = {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
    };
    // Prefer IPv4 for Atlas SRV connections to avoid IPv6 whitelist mismatches
    if (mongoUri.startsWith('mongodb+srv://')) {
      options.family = 4;
    }

    globalCache.promise = mongoose
      .connect(mongoUri, options)
      .then((m) => {
        globalCache.conn = m.connection;
        return m.connection;
      })
      .catch((err) => {
        globalCache.promise = null;
        throw err;
      });
  }

  return globalCache.promise;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  globalCache.conn = null;
  globalCache.promise = null;
}
