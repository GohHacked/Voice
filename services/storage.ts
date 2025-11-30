import { UserProfile, LogEntry } from '../types';

const DB_NAME = 'NexusVoiceDB';
const DB_VERSION = 1;
const PROFILE_STORE = 'profile';
const LOGS_STORE = 'logs';

// Helper to open DB
const openDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(PROFILE_STORE)) {
        // We use a fixed key 'user_identity' for the singleton profile to ensure we never lose it
        db.createObjectStore(PROFILE_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(LOGS_STORE)) {
        db.createObjectStore(LOGS_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
  });
};

export const StorageService = {
  async getProfile(): Promise<UserProfile | null> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(PROFILE_STORE, 'readonly');
      const store = transaction.objectStore(PROFILE_STORE);
      // We look for the specific singleton entry
      const request = store.get('singleton_user');
      
      request.onsuccess = () => {
        resolve(request.result ? request.result.data : null);
      };
      request.onerror = () => reject(request.error);
    });
  },

  async saveProfile(profile: UserProfile): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(PROFILE_STORE, 'readwrite');
      const store = transaction.objectStore(PROFILE_STORE);
      // Wrapper to ensure singleton key
      const request = store.put({ key: 'singleton_user', data: profile });
      
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  },

  async addLog(entry: Omit<LogEntry, 'id'>): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(LOGS_STORE, 'readwrite');
      const store = transaction.objectStore(LOGS_STORE);
      const request = store.add(entry);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  },

  async getLogs(): Promise<LogEntry[]> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(LOGS_STORE, 'readonly');
      const store = transaction.objectStore(LOGS_STORE);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result.reverse()); // Newest first
      request.onerror = () => reject(request.error);
    });
  }
};