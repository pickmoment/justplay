import type { Project } from './types'
import { createStore } from './indexedStore'

const currentKey = 'justplay.currentProject'
let currentId: string | null = null

export const {
  save: saveProject,
  get: getProject,
  list: listProjects,
  remove: deleteProject,
} = createStore<Project>('justplay', 'projects')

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
