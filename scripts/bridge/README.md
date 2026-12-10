# Reconstruction bridge (work in progress)

Not in the app yet. `src/lib/recon/bridge.ts` isn't imported anywhere, so it isn't in the build.

The idea: when you remember most of a solve but not a stretch in the middle, the part you remember
after the gap (say an OLL, then a PLL skip) fixes exactly where the cube was before it. Filling the
gap is then a search between two known states. These gaps run 13 to 25 moves, too far for blind
search in a browser, so the search goes the way people solve: one cross edge or pair at a time,
using the standard F2L inserts (`algs.ts`) and short pruned searches (face turns plus M), and it
meets in the middle with the last pair undone from the remembered end.

## Scripts

```sh
npm run bridge:example   # the worked example: finds and replays one real solve
npm run bridge:find -- "<scramble>" "<moves before the gap>" "<after 1> | <after 2>"
```

They're bundled with rolldown (already installed with Vite) into `scripts/bridge/.out/` and run with Node.

## What we learned from the example

- What you remember matters more than the search. The first attempts found nothing until the solver
  knew the cube was turned with `y'` and that the cross edge went in with M slices. Then the answer
  dropped out: the only standard insert for the first pair, one of eight M-slice flips, and the
  only left-hand OLL that ends in a PLL skip.
- "Ends in a PLL skip after some OLL" is a strong clue by itself. Very few insert + OLL
  combinations give a skip, so it rules out almost everything.

## Not done yet

- `bridge()` doesn't find the example on its own yet: its node budget and shortest-first ordering
  cut off the M-slice flips before the right one comes up. `example.ts` does the same search with
  the remembered constraints applied by hand.
- Rank results by how human they look (standard inserts first, fewer B and D turns), not just by length.
- Let a step break a pair that came solved from the scramble and fix it later.
- Take hints as input: rotations, "M slices for the edge", "PLL skip after some OLL", left or right hand.
- It's slow (about 20 seconds). In the app it would run in the recon worker.
- The UI: a "Don't remember this part?" step on the Reconstruct screen.
