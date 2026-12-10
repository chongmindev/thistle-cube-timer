// Runs the general bridge search: everything you remember up to the gap, and what you remember
// after it (through the end of the solve). Several "after" options can be given, separated by |.
//
//   npm run bridge:find -- "<scramble>" "<moves before the gap>" "<after 1> | <after 2>"
import { bridge } from '../../src/lib/recon/bridge'
import { apply, isSolved, solvedState } from '../../src/lib/recon/cube'

const [scramble, before = '', after = ''] = process.argv.slice(2)
if (!scramble || !after) {
  console.log('Usage: npm run bridge:find -- "<scramble>" "<moves before the gap>" "<after 1> | <after 2>"')
  process.exit(1)
}
const start = apply(solvedState(), [scramble, before].filter(Boolean).join(' '))
const afters = after.split('|').map((a) => a.trim()).filter(Boolean)
const t0 = Date.now()
const found = bridge(start, afters, 8)
console.log(`${found.length} bridges in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
for (const b of found) {
  const ok = isSolved(apply(start, [...b.steps, b.after].join(' ')))
  console.log(`${String(b.moves).padStart(3)}  ${b.steps.join(' | ')}  ||  ${b.after}${ok ? '' : '  (does not solve!)'}`)
}
