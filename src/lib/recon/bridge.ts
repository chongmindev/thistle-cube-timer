// WORK IN PROGRESS: not used by the app yet. Try it with the scripts in scripts/bridge.
//
// Fills a gap in a reconstruction. You remember how the solve went up to some point and what you
// did after (say the OLL, then a PLL skip), but not the moves in between. The end you remember
// pins down exactly where the cube must have been before it, so the gap is a search from one
// known state to another. Blind search can't reach that far (gaps are 15 to 25 moves), so this
// searches the way people solve: one cross edge or one pair at a time, using the standard inserts
// and short searches, and meets in the middle with the last pair undone from the remembered end.

import { F2L_ALGS } from './algs'
import {
  D,
  FACE_OF,
  POS,
  SLOTS,
  apply,
  applyMoves,
  center,
  invertMoves,
  mirrorMoves,
  movePerm,
  parseAlg,
  simplify,
  slotCorner,
  slotEdge,
  slotFaces,
  stickersAt,
  isSolved,
  solvedState,
  type State,
} from './cube'

// ---- Items: the four cross edges and the four slots, as bits -----------------------------------

const CROSS_POS: [number, number, number][] = [
  [0, -2, 2],
  [2, -2, 0],
  [0, -2, -2],
  [-2, -2, 0],
]
const ITEM_PIECES = [
  ...CROSS_POS.map((p) => [stickersAt(p)]),
  ...SLOTS.map((slot) => [stickersAt(slotCorner(slot)), stickersAt(slotEdge(slot))]),
]
const isCrossItem = (i: number) => i < 4

/** Which cross edges (bits 0-3) and slots (bits 4-7, in SLOTS order) are solved. */
function items(s: State): number {
  let mask = 0
  ITEM_PIECES.forEach((pieces, i) => {
    if (pieces.every((st) => st.every((f) => s[f] === center(s, FACE_OF[f])))) mask |= 1 << i
  })
  return mask
}

// ---- Distance tables, built per goal so the step searches can prune -------------------------

// Face turns plus M, which people use to put in a cross edge without touching the pairs.
const FACE_MOVES = ['U', 'D', 'R', 'L', 'F', 'B', 'M'].flatMap((f) => [f, f + "'", f + '2'])
const N_MOVES = FACE_MOVES.length
const PERMS = FACE_MOVES.map((m) => movePerm(m))
const AXIS = [0, 0, 1, 1, 2, 2, 1]
const ORDER = [0, 1, 0, 1, 0, 1, 2]
/** Quarter turns of M per move, to check the centers end up back home. */
const M_TURNS = FACE_MOVES.map((m) => (m[0] !== 'M' ? 0 : m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1))
const face = (m: number) => Math.floor(m / 3)
const allowed = (prev: number, m: number) =>
  prev < 0 || (face(prev) !== face(m) && !(AXIS[face(prev)] === AXIS[face(m)] && ORDER[face(m)] < ORDER[face(prev)]))

// A piece is followed by one of its stickers: where that sticker sits fixes both the piece's place
// and its twist. Edge and corner stickers are numbered 0..23 among their kind so tables stay small.
const isEdgeSticker = (f: number) => POS[f].filter((x) => x !== 0).length === 2
const isCornerSticker = (f: number) => POS[f].every((x) => x !== 0)
const EDGE_ST = [...Array(54).keys()].filter(isEdgeSticker)
const CORNER_ST = [...Array(54).keys()].filter(isCornerSticker)
const SUB = new Int8Array(54).fill(-1)
EDGE_ST.forEach((f, i) => (SUB[f] = i))
CORNER_ST.forEach((f, i) => (SUB[f] = i))
// Per move: where sticker f goes, as a sticker index.
const TO = PERMS.map((p) => Int8Array.from(p))

const tables = new Map<string, Uint8Array>()

/** Fewest moves to bring the tracked stickers home, for every placement of them (24^n entries). */
function table(home: number[]): Uint8Array {
  const id = home.join(',')
  const cached = tables.get(id)
  if (cached) return cached
  const n = home.length
  const lists = home.map((f) => (isEdgeSticker(f) ? EDGE_ST : CORNER_ST))
  const next = lists.map((l) => PERMS.map((p) => Int8Array.from(l, (f) => SUB[p[f]])))
  const size = 24 ** n
  const dist = new Uint8Array(size).fill(255)
  const queue = new Int32Array(size)
  const goal = home.reduce((acc, f) => acc * 24 + SUB[f], 0)
  dist[goal] = 0
  queue[0] = goal
  let head = 0
  let tail = 1
  const digits = new Array<number>(n)
  while (head < tail) {
    const c = queue[head++]
    let x = c
    for (let k = n - 1; k >= 0; k--) {
      digits[k] = x % 24
      x = Math.floor(x / 24)
    }
    for (let m = 0; m < N_MOVES; m++) {
      let to = 0
      for (let k = 0; k < n; k++) to = to * 24 + next[k][m][digits[k]]
      if (dist[to] === 255) {
        dist[to] = dist[c] + 1
        queue[tail++] = to
      }
    }
  }
  tables.set(id, dist)
  return dist
}

/** The sticker now carrying the colors that belong at `home`. */
function locate(s: State, home: number): number {
  const want = center(s, FACE_OF[home])
  const others = stickersAt(POS[home])
    .filter((f) => f !== home)
    .map((f) => center(s, FACE_OF[f]))
    .sort()
    .join()
  const n = stickersAt(POS[home]).length
  for (let f = 0; f < 54; f++) {
    if (s[f] !== want) continue
    const at = stickersAt(POS[f])
    if (at.length !== n) continue
    const rest = at
      .filter((g) => g !== f)
      .map((g) => s[g])
      .sort()
      .join()
    if (rest === others) return f
  }
  throw new Error('piece not found')
}

/** The stickers to follow for a set of items, grouped one table each: the cross edges, then each pair. */
function groupsFor(mask: number): number[][] {
  const groups: number[][] = []
  const cross = [0, 1, 2, 3].filter((i) => mask & (1 << i))
  if (cross.length) groups.push(cross.map((i) => stickersAt(CROSS_POS[i]).find((f) => FACE_OF[f] === D)!))
  SLOTS.forEach((slot, j) => {
    if (!(mask & (1 << (4 + j)))) return
    const corner = stickersAt(slotCorner(slot)).find((f) => FACE_OF[f] === D)!
    const edge = stickersAt(slotEdge(slot)).find((f) => FACE_OF[f] === slotFaces(slot)[0])!
    groups.push([corner, edge])
  })
  return groups
}

/** Short face-turn sequences that leave every item in `need` solved. */
function stepSearch(s: State, need: number, extra = 1, limit = 24, budget = 400_000): string[][] {
  const groups = groupsFor(need)
  const dists = groups.map(table)
  const homes = groups.flat()
  const sizes = groups.map((g) => g.length)
  const pos = Int8Array.from(homes, (f) => locate(s, f))
  const h = (p: Int8Array) => {
    let best = 0
    let k = 0
    for (let g = 0; g < dists.length; g++) {
      let c = 0
      for (let j = 0; j < sizes[g]; j++) c = c * 24 + SUB[p[k++]]
      const d = dists[g][c]
      if (d > best) best = d
    }
    return best
  }
  const found: string[][] = []
  const path: number[] = []
  let nodes = 0
  const dfs = (p: Int8Array, left: number, prev: number) => {
    if (found.length >= limit || ++nodes > budget) return
    if (h(p) > left) return
    if (left === 0) {
      // Every tracked sticker is home, so every needed piece is solved, as long as M turns undid
      // themselves and the centers are back.
      if (path.reduce((n, m) => n + M_TURNS[m], 0) % 4 === 0) found.push(path.map((m) => FACE_MOVES[m]))
      return
    }
    for (let m = 0; m < N_MOVES; m++) {
      if (!allowed(prev, m)) continue
      const t = TO[m]
      const q = Int8Array.from(p, (f) => t[f])
      path.push(m)
      dfs(q, left - 1, m)
      path.pop()
    }
  }
  const start = h(pos)
  let first = -1
  for (let depth = Math.max(1, start); depth <= 12 && nodes <= budget && found.length < limit; depth++) {
    if (first >= 0 && depth > first + extra) break
    const before = found.length
    dfs(pos, depth, -1)
    if (first < 0 && found.length > before) first = depth
  }
  return found
}

// ---- Standard inserts ---------------------------------------------------------------------------

const UNROTATE: Record<string, Record<string, string>> = {
  y: { F: 'R', R: 'B', B: 'L', L: 'F' },
  "y'": { F: 'L', L: 'B', B: 'R', R: 'F' },
  y2: { F: 'B', B: 'F', R: 'L', L: 'R' },
}
const AUFS = [[], ['U'], ["U'"], ['U2']]

/** Every standard insert, from every side and after any U, without rotations. */
const INSERTS: string[][] = (() => {
  const base = F2L_ALGS.map((a) => parseAlg(a)!)
  const all = [...base, ...base.map(mirrorMoves)]
  const out = new Map<string, string[]>()
  for (const alg of all)
    for (const rot of [null, 'y', "y'", 'y2'])
      for (const pre of AUFS) {
        const moves = rot ? alg.map((m) => (UNROTATE[rot][m[0]] ?? m[0]) + m.slice(1)) : alg
        if (moves.some((m) => /[MESxyz]/.test(m))) continue
        const seq = simplify([...pre, ...moves])
        out.set(seq.join(' '), seq)
      }
  return [...out.values()]
})()

/** Each insert as one permutation, so trying all of them on a state is cheap. */
const INSERT_PERMS = INSERTS.map((seq) => {
  const to = Int8Array.from({ length: 54 }, (_, i) => i)
  for (const m of seq) {
    const p = movePerm(m)
    for (let i = 0; i < 54; i++) to[i] = p[to[i]]
  }
  return to
})

function permute(s: State, to: Int8Array): State {
  const next = new Uint8Array(54)
  for (let i = 0; i < 54; i++) next[to[i]] = s[i]
  return next
}

// ---- Matching up to how the cube is held --------------------------------------------------------

const Y_TURNS = ['', 'y', "y'", 'y2']

/**
 * The same key for a state however it's turned about y, since the remembered end may have been
 * done from another side: the smallest of its four turns.
 */
function key(s: State): string {
  let best = ''
  for (const r of Y_TURNS) {
    const t = r ? apply(s, r) : s
    const k = String.fromCharCode(...t)
    if (!best || k < best) best = k
  }
  return best
}

// ---- The bridge ---------------------------------------------------------------------------------

export interface Bridge {
  /** The gap, one step per cross edge or pair. */
  steps: string[]
  /** The remembered moves as they must have been: turned to the right side, with the right U turns. */
  after: string
  moves: number
}

const moveLen = (seq: string[]) => seq.filter((m) => !/^[xyz]/.test(m)).length
const isAuf = (m: string) => /^U['2]?$/.test(m)

/** Drops U turns at either end: people rarely remember those exactly. */
function trimAuf(moves: string[]): string[] {
  const out = [...moves]
  while (out.length && isAuf(out[0])) out.shift()
  while (out.length && isAuf(out.at(-1)!)) out.pop()
  return out
}

/**
 * Ways to get from `start` to a point where one of `afters` (each the moves you remember doing
 * after the gap, through the end of the solve) leaves the cube solved. U turns at the ends of what
 * you remember aren't trusted, and it may have been done from another side.
 */
export function bridge(start: State, afters: string[], limit = 5, budget = 4000): Bridge[] {
  const cores = afters.map((a) => parseAlg(a)).filter((m): m is string[] => !!m).map(trimAuf)
  const ends = new Map<string, State>()
  for (const core of cores)
    for (const pre of AUFS)
      for (const post of AUFS) {
        const t = applyMoves(solvedState(), invertMoves([...pre, ...core, ...post]))
        ends.set(key(t), t)
      }
  const found = search(start, [...ends.values()], budget)

  // Work out the side, the U turns and which remembered alg fits, and rank by moves.
  const out: Bridge[] = []
  const dedupe = new Set<string>()
  for (const f of found) {
    let after: string | null = null
    search: for (const core of cores)
      for (const r of Y_TURNS)
        for (const pre of AUFS)
          for (const post of AUFS) {
            const seq = [...(r ? [r] : []), ...pre, ...core, ...post]
            if (isSolved(applyMoves(f.end, seq))) {
              after = seq.join(' ')
              break search
            }
          }
    if (after === null) continue
    const steps = f.steps.map((x) => x.join(' ')).filter(Boolean)
    const id = steps.join('|')
    if (dedupe.has(id)) continue
    dedupe.add(id)
    out.push({ steps, after, moves: f.steps.reduce((n, x) => n + moveLen(x), 0) })
  }
  return out.sort((a, b) => a.moves - b.moves).slice(0, limit)
}

/** Step chains from `start` that end on one of `ends` (up to a y turn). */
export function search(start: State, endStates: State[], budget = 4000): { steps: string[][]; end: State }[] {
  const ends = new Set(endStates.map(key))
  const endMask = items(endStates[0])

  // The last pair, undone from each end: the state before it, and the insert.
  const lastPair = new Map<string, string[]>()
  for (const t of endStates) {
    const has = items(t)
    for (const seq of INSERTS) {
      const before = applyMoves(t, invertMoves(seq)) // once per end, so plain moves are fine
      const lost = has & ~items(before)
      if (lost === 0 || (lost & 0x0f) !== 0) continue
      const k = key(before)
      const prev = lastPair.get(k)
      if (!prev || moveLen(seq) < moveLen(prev)) lastPair.set(k, seq)
    }
  }

  const found: { steps: string[][]; end: State }[] = []
  let work = 0
  const seen = new Map<string, number>()

  const candidates = (s: State, have: number): string[][] => {
    const out = new Map<string, string[]>()
    const add = (seq: string[], after = applyMoves(s, seq)) => {
      const now = items(after)
      if ((now & have) !== have || now === have) return
      const k = String.fromCharCode(...after)
      const prev = out.get(k)
      if (!prev || moveLen(seq) < moveLen(prev)) out.set(k, seq)
    }
    const wanted = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => !(have & (1 << i)) && endMask & (1 << i))
    // Standard inserts work for a pair even before the cross is done, as long as they keep
    // what's already solved (add() checks).
    if (wanted.some((i) => !isCrossItem(i))) INSERTS.forEach((seq, j) => add(seq, permute(s, INSERT_PERMS[j])))
    for (const i of wanted)
      for (const seq of stepSearch(s, have | (1 << i), 2, isCrossItem(i) ? 30 : 12, 200_000)) add(seq)
    return [...out.values()].sort((a, b) => moveLen(a) - moveLen(b))
  }

  const dfs = (s: State, steps: string[][], depth: number) => {
    if (found.length >= 200 || ++work > budget) return
    const k = key(s)
    if (ends.has(k)) found.push({ steps, end: s })
    const last = lastPair.get(k)
    if (last) found.push({ steps: [...steps, last], end: applyMoves(s, last) })
    if (depth === 0) return
    const raw = String.fromCharCode(...s)
    if ((seen.get(raw) ?? -1) >= depth) return
    seen.set(raw, depth)
    for (const seq of candidates(s, items(s))) dfs(applyMoves(s, seq), [...steps, seq], depth - 1)
  }

  const missing = endMask & ~items(start)
  let count = 0
  for (let i = 0; i < 8; i++) if (missing & (1 << i)) count++
  // The last item comes from the lookup, so search one short.
  dfs(start, [], Math.max(0, count - 1))
  return found
}

export const _test = { items, stepSearch, INSERTS }
