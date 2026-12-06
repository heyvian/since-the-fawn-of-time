let database;
function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('fawn-of-time-references', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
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
    const request = run(transaction.objectStore('files'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || new Error('Reference storage was interrupted.'));
  });
}

export const saveFile = (id, file) => accessFile('readwrite', (store) => store.put(file, id));
export const getFile = (id) => accessFile('readonly', (store) => store.get(id));
export const removeFile = (id) => accessFile('readwrite', (store) => store.delete(id));
