# makefun-diff-faster

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Alutmoon/makefun-diff-faster/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Alutmoon/makefun-diff-faster/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0, make.fun's own line diff: `solve.js` answers exactly as the reference does on every case, about 3–4× faster on the practice set. `main.ts` is the house driver, kept as-is.

## How it is faster

The reference's Myers search builds a linked-list path object per (d, k) state and compares strings in its snakes. This one interns every line to an integer id (equal lines share one id), runs the same greedy search on those ids with typed V arrays and a stored trace for backtracking, and allocates no path object at all: the same script, found the same way. The trace is one typed array per d, 16-bit when the old text is short enough, and backtracking walks it with the reference's own tie-break (deletion wins ties over insertion).

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=<dir-with-cases.json> MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) reads the cases, answers each one alone with `run()` from `solve.js`, and writes `out/answers.json`. No dependencies, nothing installed, no caching across cases.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
