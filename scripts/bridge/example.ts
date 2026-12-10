// The worked example: a solve where the moves for the green-red pair, the orange cross edge and the
// orange-green pair were forgotten, but the rest (an M-slice edge fix, a left-hand bar OLL, a PLL
// skip) was remembered. Prints every clean M-slice edge flip + standard insert that ends in a PLL
// skip, then replays the reconstruction we settled on.
import { _test } from '../../src/lib/recon/bridge'
import { apply, applyMoves, isSolved, moveCount, parseAlg, solvedState } from '../../src/lib/recon/cube'
import { describeStep, lastLayerSuggestions } from '../../src/lib/recon/suggest'

const { items, stepSearch, INSERTS } = _test
const SCRAMBLE = "U B R2 D L F B' U' L' R2 U2 R2 F2 U' R2 D' R2 D2 F2 U R2"
const AUFS = ['', 'U', "U'", 'U2']

// Remembered: yellow bottom, green front; R2; U2 R U' R'; y' to orange front.
// Filled in: R' U' R is the only standard insert for green-red into back right from there.
const known = "R2 U2 R U' R' y' R' U' R"
const s1 = apply(solvedState(), `${SCRAMBLE} ${known}`)

// The orange edge is now in place but flipped. Remembered: it was fixed with M slices.
const flips = stepSearch(s1, items(s1) | 1, 3, 400, 3_000_000).filter((seq) => seq.every((m) => /^[MU]/.test(m)))
console.log(`${flips.length} M-slice flips for the orange edge`)

console.log('\nFlip + orange-green insert that leave an OLL then a PLL skip:')
for (const flip of flips) {
  const s2 = applyMoves(s1, flip)
  for (const insert of INSERTS) {
    const s3 = applyMoves(s2, insert)
    if (items(s3) !== 255) continue
    const ll = lastLayerSuggestions(s3)
    const skip = ll.algs.find((a) => AUFS.some((b) => isSolved(apply(s3, `${a} ${b}`))))
    if (skip && ll.stage === 'oll') console.log(`  ${flip.join(' ')} | ${insert.join(' ')} -> ${ll.name}: ${skip}`)
  }
}

console.log('\nThe reconstruction:')
const steps = ['R2', "U2 R U' R'", "y' R' U' R", "U M' U M U' M' U2 M", "R U' R' U2 R U' R'", "L F' L' U' L U F U' L'", 'U']
let s = apply(solvedState(), SCRAMBLE)
for (const step of steps) {
  const next = apply(s, step)
  console.log(`  ${step.padEnd(26)} ${String(moveCount(parseAlg(step)!)).padStart(2)}  ${describeStep(s, next).label}`)
  s = next
}
console.log(isSolved(s) ? '  Solved.' : '  NOT solved: something is off.')
