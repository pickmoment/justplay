import { createStore } from './indexedStore'
import type { TextScore } from './lessonText'

export type PersonalSong = {
  id: string
  name: string
  updated: number
  source: TextScore | { file: File }
}

export const library = createStore<PersonalSong>('justplay.lessons', 'songs')
