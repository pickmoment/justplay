// Each library has its own database so projects and practice songs can evolve independently.
export function createStore<T extends { id: string; updated: number }>(
  databaseName: string,
  storeName: string,
) {
  let databasePromise: Promise<IDBDatabase> | undefined

  function openDatabase(): Promise<IDBDatabase> {
    if (databasePromise) return databasePromise
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' })
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('다른 JustPlay 탭을 닫은 후 다시 시도해 주세요.'))
      request.onsuccess = () => {
        const database = request.result
        if (databasePromise !== opening) {
          database.close()
          return
        }
        const reset = () => {
          if (databasePromise === opening) databasePromise = undefined
        }
        database.onclose = reset
        database.onversionchange = () => {
          database.close()
          reset()
        }
        resolve(database)
      }
    })
    databasePromise = opening
    void opening.catch(() => {
      if (databasePromise === opening) databasePromise = undefined
    })
    return opening
  }

  async function transact<Result>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<Result>,
  ): Promise<Result> {
    const database = await openDatabase()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode)
      const request = run(transaction.objectStore(storeName))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () =>
        reject(transaction.error ?? request.error ?? new Error('항목을 저장할 수 없습니다.'))
    })
  }

  return {
    async save(item: T): Promise<void> {
      await transact('readwrite', (store) => store.put(item))
    },
    get(id: string): Promise<T | undefined> {
      return transact('readonly', (store) => store.get(id))
    },
    async list(): Promise<T[]> {
      const items = await transact<T[]>('readonly', (store) => store.getAll())
      return items.sort((a, b) => b.updated - a.updated)
    },
    async remove(id: string): Promise<void> {
      await transact('readwrite', (store) => store.delete(id))
    },
  }
}
