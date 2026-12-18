import { connectDatabase, isDbConnected } from '../config/db.ts';
import { env } from '../config/env.ts';
import { MongoStore } from './mongoStore.ts';
import { SqliteStore } from './sqliteStore.ts';
import type { DataStore } from './types.ts';

let activeStore: DataStore | null = null;

export async function initializeDataStore(options?: { sqlitePath?: string }): Promise<DataStore> {
  if (env.mongodbUri && !options?.sqlitePath) {
    const connected = await connectDatabase();
    if (connected) {
      activeStore = new MongoStore();
      return activeStore;
    }
    throw new Error('MONGODB_URI is configured, but the MongoDB Atlas cluster could not be reached.');
  }

  activeStore = new SqliteStore(options?.sqlitePath);
  console.log('[FINDIT] Active database: Zero-config local embedded SQLite (storage/findit.sqlite).');
  return activeStore;
}

export function getStore(): DataStore {
  if (!activeStore) {
    activeStore = new SqliteStore();
  }
  return activeStore;
}

export function isDatabaseReady(): boolean {
  if (env.mongodbUri && activeStore?.mode === 'mongodb-atlas') {
    return isDbConnected();
  }
  return Boolean(activeStore);
}

export function getDatabaseMode(): 'mongodb-atlas' | 'local-sqlite' {
  return activeStore?.mode || (env.mongodbUri ? 'mongodb-atlas' : 'local-sqlite');
}
