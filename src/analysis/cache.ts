import type { Analysis } from '../audio/types';
export const ANALYSIS_VERSION = 4;
export function cacheKey(file: Pick<File, 'name' | 'size' | 'lastModified'>) {
  return JSON.stringify([ANALYSIS_VERSION, file.name, file.size, file.lastModified]);
}
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('automix-analysis', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('analysis');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function readAnalysis(file: File): Promise<Analysis | undefined> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction('analysis').objectStore('analysis').get(cacheKey(file));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
export async function writeAnalysis(file: File, analysis: Analysis) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('analysis', 'readwrite');
      tx.objectStore('analysis').put(analysis, cacheKey(file));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
