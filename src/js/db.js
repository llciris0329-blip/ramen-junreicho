// 端末の中だけに保存する（IndexedDB）。サーバーには何も送らない。
// ストア：records（一杯の記録。写真は Blob）／myShops（自分で追加した店）／kv（ジャンルの付け直しなどの小さな設定）
const DB_NAME = 'ramen-junreicho';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('myShops')) db.createObjectStore('myShops', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
const done = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
async function store(name, mode = 'readonly') { return (await open()).transaction(name, mode).objectStore(name); }

export const getAll = async name => done((await store(name)).getAll());
export const put = async (name, value) => done((await store(name, 'readwrite')).put(value));
export const remove = async (name, key) => done((await store(name, 'readwrite')).delete(key));
export const kvGet = async key => done((await store('kv')).get(key));
export const kvSet = async (key, value) => done((await store('kv', 'readwrite')).put(value, key));

// 読み込み（取り込み）：同じ id は上書き。1つのトランザクションでまとめて入れる
export async function putMany(name, values) {
  const tx = (await open()).transaction(name, 'readwrite');
  const st = tx.objectStore(name);
  for (const v of values) st.put(v);
  return new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
}
