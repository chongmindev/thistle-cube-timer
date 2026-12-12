import type { ReactNode } from 'react'
import { formatMs, formatSolve } from '../lib/format'
import { sessionStats, type Solve } from '../lib/stats'

/**
 * Current and best single and averages. Up to ao100 always shows; bigger averages appear once
 * the session has enough solves for one. Each value opens: singles the solve, averages the
 * average's times and scrambles to share.
 */
export function StatsTable({
  solves,
  stats,
  decimals,
  onOpenSolve,
  onOpenAverage,
}: {
  solves: Solve[]
  stats: ReturnType<typeof sessionStats>
  decimals: number
  onOpenSolve: (id: string) => void
  onOpenAverage: (end: number, size: number) => void
}) {
  const last = solves.at(-1)
  const best = stats.bestIndex >= 0 ? solves[stats.bestIndex] : undefined

  const cell = (text: string, label: string, open: (() => void) | null): ReactNode =>
    open ? (
      <button className="stat-link" onClick={open} aria-label={label}>
        {text}
      </button>
    ) : (
      text
    )

  return (
    <table className="stat-table">
      <thead>
        <tr>
          <th scope="col" />
          <th scope="col">Current</th>
          <th scope="col">Best</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Single</th>
          <td>
            {cell(last ? formatSolve(last, decimals) : '-', 'Open the latest solve', last ? () => onOpenSolve(last.id) : null)}
          </td>
          <td>
            {cell(formatMs(stats.best, decimals), 'Open the best solve', best ? () => onOpenSolve(best.id) : null)}
          </td>
        </tr>
        {stats.averages
          .filter((a) => a.size <= 100 || stats.count >= a.size)
          .map((a) => (
            <tr key={a.label}>
              <th scope="row">{a.label}</th>
              <td>
                {cell(
                  formatMs(a.current, decimals),
                  `Open the current ${a.label}`,
                  a.current !== null ? () => onOpenAverage(solves.length - 1, a.size) : null,
                )}
              </td>
              <td>
                {cell(
                  formatMs(a.best, decimals),
                  `Open the best ${a.label}`,
                  a.bestEnd >= 0 ? () => onOpenAverage(a.bestEnd, a.size) : null,
                )}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  )
}
