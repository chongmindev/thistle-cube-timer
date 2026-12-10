import type { Recon, Solve } from '../stats'
import { effective } from '../stats'
import { apply, moveCount, parseAlg, solvedState } from './cube'
import { labelSteps } from './suggest'

/** Step labels worked out from the moves, so older reconstructions get the current naming. */
export function reconLabels(recon: Recon, scramble: string): string[] {
  return labelSteps(apply(solvedState(), scramble), recon.steps)
}

/** One line per step, as cubers write reconstructions: "R U R' // 1st pair", or just the moves. */
export function reconLines(recon: Recon, scramble: string, withLabels = true): string[] {
  const labels = withLabels ? reconLabels(recon, scramble) : recon.steps.map(() => '')
  return recon.steps
    .map((s, i) => ({ moves: s.moves.trim(), label: labels[i] }))
    .filter((s) => s.moves)
    .map((s) => (s.label ? `${s.moves} // ${s.label}` : s.moves))
}

export function reconMoves(recon: Recon): number {
  return recon.steps.reduce((n, s) => n + moveCount(parseAlg(s.moves) ?? []), 0)
}

/**
 * "33 STM, 6.86 TPS", or either half (TPS left out for DNFs). Empty when both are turned off.
 * Rotations are free and slices count once.
 */
export function reconSummary(recon: Recon, solve: Solve, show = { moves: true, tps: true }): string {
  const moves = reconMoves(recon)
  const time = effective(solve)
  const parts: string[] = []
  if (show.moves) parts.push(`${moves} STM`)
  if (show.tps && time !== Infinity && solve.time > 0) parts.push(`${(moves / (solve.time / 1000)).toFixed(2)} TPS`)
  return parts.join(', ')
}
