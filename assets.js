let database;
export const maxReferenceBytes = 25 * 1024 * 1024;
export const referenceLimit = (extension) => extension === 'obj' ? 80 * 1024 * 1024 : maxReferenceBytes;

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('fawn-of-time-references', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Reference storage is blocked by another tab.'));
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

export async function accessFile(mode, run) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', mode);
    try {
      const request = run(transaction.objectStore('files'));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onabort = () => reject(transaction.error || new Error('Reference storage was interrupted.'));
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

export const saveFile = (id, file) => accessFile('readwrite', (store) => store.put(file, id));
export const getFile = (id) => accessFile('readonly', (store) => store.get(id));
export const removeFile = (id) => accessFile('readwrite', (store) => store.delete(id));

export function saveFiles(files) {
  return accessFile('readwrite', (store) => {
    for (const [id, file] of files) store.put(file, id);
  });
}

export function removeFiles(ids) {
  return accessFile('readwrite', (store) => {
    for (const id of ids) store.delete(id);
  });
}
