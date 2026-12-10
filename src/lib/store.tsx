import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react'
import type { ActivityBatch } from './activity'
import { uid } from './format'
import type { Penalty, Recon, Solve } from './stats'

export interface Session {
  id: string
  name: string
  event: string
  solves: Solve[]
  created: number
}

export type RunningDisplay = 'live' | 'seconds' | 'hidden'
export type Theme = 'system' | 'light' | 'dark'

export interface Settings {
  inspection: boolean
  focusMode: boolean
  focusHideTime: boolean // focus mode also hides the running time
  runningDisplay: RunningDisplay
  decimals: 2 | 3
  theme: Theme
  showPreview: boolean
  typing: boolean // enter times by keyboard instead of timing
  wcaId: string | null
  keepActivity: boolean // cleared and deleted solves still count in the activity graph
  sidePanel: 'times' | 'stats' // what the timer's right column shows
  flagUnder: number | null // seconds; faster solves get a mis-start warning, null for none
  keepFlaggedScramble: boolean // a flagged solve keeps its scramble so you can redo it
  reconLabels: boolean // reconstructions show '// label' comments after each step
  reconMoves: boolean // reconstructions show the move count
  reconTps: boolean // reconstructions show TPS
}

export interface State {
  sessions: Session[]
  currentId: string
  settings: Settings
  /** Day totals from cleared and deleted sessions. */
  archive: ActivityBatch[]
}

export const DEFAULT_SETTINGS: Settings = {
  inspection: false,
  focusMode: true,
  focusHideTime: false,
  runningDisplay: 'live',
  decimals: 2,
  theme: 'system',
  showPreview: true,
  typing: false,
  wcaId: null,
  keepActivity: true,
  sidePanel: 'times',
  flagUnder: 2,
  keepFlaggedScramble: true,
  reconLabels: true,
  reconMoves: true,
  reconTps: true,
}

const STORAGE_KEY = 'cube-timer:v1'

function newSession(event: string, name: string): Session {
  return { id: uid(), name, event, solves: [], created: Date.now() }
}

function initialState(): State {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as State
      if (parsed.sessions?.length) {
        return { ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings }, archive: parsed.archive ?? [] }
      }
    }
  } catch {
    // Storage unavailable or corrupt: start fresh.
  }
  const first = newSession('333', 'Main')
  return { sessions: [first], currentId: first.id, settings: DEFAULT_SETTINGS, archive: [] }
}

export type Action =
  | { type: 'addSolve'; solve: Solve }
  | { type: 'setPenalty'; solveId: string; penalty: Penalty }
  | { type: 'deleteSolve'; solveId: string }
  | { type: 'setRecon'; solveId: string; recon: Recon | undefined }
  | { type: 'setSolves'; sessionId: string; solves: Solve[] }
  | { type: 'selectSession'; id: string }
  | { type: 'selectEvent'; event: string }
  | { type: 'createSession'; event: string; name: string }
  | { type: 'renameSession'; id: string; name: string }
  | { type: 'deleteSession'; id: string }
  | { type: 'updateSettings'; patch: Partial<Settings> }
  | { type: 'archive'; batch: ActivityBatch }
  | { type: 'unarchive'; id: string }
  | { type: 'replaceAll'; state: State }

function mapCurrent(state: State, fn: (s: Session) => Session): State {
  return { ...state, sessions: state.sessions.map((s) => (s.id === state.currentId ? fn(s) : s)) }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'addSolve':
      return mapCurrent(state, (s) => ({ ...s, solves: [...s.solves, action.solve] }))
    case 'setPenalty':
      return mapCurrent(state, (s) => ({
        ...s,
        solves: s.solves.map((x) => (x.id === action.solveId ? { ...x, penalty: action.penalty } : x)),
      }))
    case 'setRecon':
      return mapCurrent(state, (s) => ({
        ...s,
        solves: s.solves.map((x) => (x.id === action.solveId ? { ...x, recon: action.recon } : x)),
      }))
    case 'deleteSolve':
      return mapCurrent(state, (s) => ({ ...s, solves: s.solves.filter((x) => x.id !== action.solveId) }))
    case 'setSolves':
      return {
        ...state,
        sessions: state.sessions.map((s) => (s.id === action.sessionId ? { ...s, solves: action.solves } : s)),
      }
    case 'selectSession':
      return { ...state, currentId: action.id }
    case 'selectEvent': {
      // Jump to the most recent session for this event, or start one.
      const existing = [...state.sessions].reverse().find((s) => s.event === action.event)
      if (existing) return { ...state, currentId: existing.id }
      const created = newSession(action.event, 'Main')
      return { ...state, sessions: [...state.sessions, created], currentId: created.id }
    }
    case 'createSession': {
      const created = newSession(action.event, action.name)
      return { ...state, sessions: [...state.sessions, created], currentId: created.id }
    }
    case 'renameSession':
      return {
        ...state,
        sessions: state.sessions.map((s) => (s.id === action.id ? { ...s, name: action.name } : s)),
      }
    case 'deleteSession': {
      let sessions = state.sessions.filter((s) => s.id !== action.id)
      if (sessions.length === 0) sessions = [newSession('333', 'Main')]
      const currentId = sessions.some((s) => s.id === state.currentId) ? state.currentId : sessions[0].id
      return { ...state, sessions, currentId }
    }
    case 'updateSettings':
      return { ...state, settings: { ...state.settings, ...action.patch } }
    case 'archive':
      return { ...state, archive: [...state.archive, action.batch] }
    case 'unarchive':
      return { ...state, archive: state.archive.filter((b) => b.id !== action.id) }
    case 'replaceAll':
      return { ...action.state, archive: action.state.archive ?? [] }
  }
}

const StoreContext = createContext<{ state: State; dispatch: (a: Action) => void } | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Storage full or blocked: keep working in memory.
    }
  }, [state])

  return <StoreContext.Provider value={{ state, dispatch }}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside StoreProvider')
  const current = ctx.state.sessions.find((s) => s.id === ctx.state.currentId) ?? ctx.state.sessions[0]
  return { ...ctx, current }
}
