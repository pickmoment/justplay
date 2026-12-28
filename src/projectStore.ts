import type { Project } from './types'

const databaseName = 'justplay'
const projectsStore = 'projects'
const currentKey = 'justplay.currentProject'
let databasePromise: Promise<IDBDatabase> | undefined
let currentId: string | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(projectsStore, { keyPath: 'id' })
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

async function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(projectsStore, mode)
    const request = run(transaction.objectStore(projectsStore))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () =>
      reject(transaction.error ?? request.error ?? new Error('프로젝트를 저장할 수 없습니다.'))
  })
}

export async function saveProject(project: Project): Promise<void> {
  await transact('readwrite', (store) => store.put(project))
}

export function getProject(id: string): Promise<Project | undefined> {
  return transact('readonly', (store) => store.get(id))
}

export async function listProjects(): Promise<Project[]> {
  const projects = await transact<Project[]>('readonly', (store) => store.getAll())
  return projects.sort((a, b) => b.updated - a.updated)
}

export async function deleteProject(id: string): Promise<void> {
  await transact('readwrite', (store) => store.delete(id))
}

export function saveCurrent(id: string): void {
  currentId = id
  try {
    localStorage.setItem(currentKey, id)
  } catch {
    /* Keep the current project for this session. */
  }
}

export function getCurrent(): string | null {
  if (currentId) return currentId
  try {
    return localStorage.getItem(currentKey)
  } catch {
    return null
  }
}
