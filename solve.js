// Fast drop-in for makefun-diff 1.0.0 (make.fun's own line diff).
//
// run(input) returns exactly makefun-diff 1.0.0's diffPatch({ old, new }) for every
// input: the same lines, the same Myers greedy search (common prefix, then common
// suffix; deletion wins ties over insertion; never past either text's end; no edge
// diagonal pruned; every run of equal lines followed as far as it goes), and the
// same patch format. The search is the reference's, re-implemented on interned
// line ids with typed V arrays and a stored trace for backtracking, so no path
// object is ever allocated: the same script, found the same way, much faster.
//
// Lines are interned to int32 ids (equal lines share one id), so every comparison
// in the search, the prefix/suffix and the snakes is one integer compare. The
// trace keeps one typed array per d — V_d[k] lives at trace[d][j], j = (k + d) / 2 —
// holding the furthest old-lines-consumed on diagonal k after d edits (NO where
// no path exists); backtracking walks it with the reference's own tie-break, so
// the script it rebuilds is the reference's. It holds 16-bit values when the old
// text is short enough (n < 65535), 32-bit otherwise, so the trace is half the
// size it would be as int32s.

/** The patch's first word. */
export const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
export const CONTEXT = 3;

/** The op of a kept, a deleted and an inserted line, as the patch writes them. */
const KEEP = '=';
const DELETE = '-';
const INSERT = '+';

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
export function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(`${parts[i]}\n`);
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/**
 * The runs of the edit script of a (length n) into b (length m): [{ kind, count }],
 * in order. The reference's greedy search, on integer line ids, with the trace kept
 * for backtracking. a and b are the middle slices, 0-based. The trace keeps one
 * typed array per d: V_d[k] lives at trace[d][j], j = (k + d) / 2, the furthest
 * old-lines-consumed on diagonal k after d edits (NO where no path exists).
 * It holds 16-bit values when the old text is short enough (n < 65535), 32-bit
 * otherwise, so the trace is half the size it would be as int32s.
 */
function myersRuns(a, b, n, m) {
  const small = n < 65535;
  const Arr = small ? Uint16Array : Int32Array;
  const NO = small ? 0xFFFF : -1;
  const trace = [];
  // d = 0: the snake from (0, 0) along diagonal 0.
  const v0 = new Arr(1);
  let x = 0;
  let y = 0;
  while (x < n && y < m && a[x] === b[y]) {
    x++;
    y++;
  }
  v0[0] = x;
  trace.push(v0);
  if (x === n && y === m) return n > 0 ? [{ kind: KEEP, count: n }] : [];

  let D = -1;
  let kEnd = 0;
  for (let d = 1; d <= n + m; d++) {
    const vd = new Arr(2 * d + 1);
    const vPrev = trace[d - 1];
    let done = false;
    for (let j = 0; j <= d; j++) {
      const k = 2 * j - d;
      // The deletion's source is V_{d-1} on diagonal k - 1 (index j - 1): its x
      // after the deletion is xv + 1, valid only while an old line is left.
      // The insertion's source is V_{d-1} on diagonal k + 1 (index j): its x is
      // unchanged, valid only while a new line is left (y after the insertion,
      // xv - k, must not pass the new text's end). The reference's tie-break:
      // the candidate further into the old text, the deletion when both reach
      // one point — so the insertion replaces only when strictly further.
      let xx = -1;
      const xvD = j > 0 ? vPrev[j - 1] : NO;
      if (xvD !== NO && xvD < n) xx = xvD + 1;
      const xvI = j < d ? vPrev[j] : NO;
      if (xvI !== NO && xvI - k <= m && xvI > xx) xx = xvI;
      if (xx === -1) {
        vd[j] = NO;
        continue;
      }
      // The snake: every run of lines equal in both, followed as far as it goes.
      let yy = xx - k;
      while (xx < n && yy < m && a[xx] === b[yy]) {
        xx++;
        yy++;
      }
      vd[j] = xx;
      if (xx === n && yy === m) {
        D = d;
        kEnd = k;
        done = true;
        break;
      }
    }
    trace.push(vd);
    if (done) break;
  }
  if (D === -1) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack the trace with the reference's own tie-break, so the script is
  // the reference's. At level d the path ends at (V_d[j], V_d[j] - k); the
  // edit step is the one the forward search took, and the snake before it is
  // the gap between that step's landing point and the level's end.
  const rev = [];
  x = n;
  y = m;
  let k = kEnd;
  for (let d = D; d >= 1; d--) {
    const j = (k + d) / 2;
    const vPrev = trace[d - 1];
    const xvDel = j >= 1 ? vPrev[j - 1] : NO;
    const xvIns = j <= d - 1 ? vPrev[j] : NO;
    const canDel = xvDel !== NO && xvDel < n;
    const canIns = xvIns !== NO && xvIns - k <= m;
    let isDel;
    if (canDel && (!canIns || xvDel + 1 >= xvIns)) isDel = true;
    else if (canIns) isDel = false;
    else throw new Error('makefun-diff: the search ended without reaching both ends');
    let xEdit;
    let xPrev;
    let yPrev;
    if (isDel) {
      xEdit = xvDel + 1;
      xPrev = xvDel;
      yPrev = xvDel - (k - 1);
      k = k - 1;
    } else {
      xEdit = xvIns;
      xPrev = xvIns;
      yPrev = xvIns - (k + 1);
      k = k + 1;
    }
    const snakeLen = x - xEdit;
    if (snakeLen > 0) rev.push({ kind: KEEP, count: snakeLen });
    rev.push({ kind: isDel ? DELETE : INSERT, count: 1 });
    x = xPrev;
    y = yPrev;
  }
  // d = 0: the opening snake, from (0, 0) to (x, x).
  if (x > 0) rev.push({ kind: KEEP, count: x });
  rev.reverse();
  const runs = [];
  for (const s of rev) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === s.kind) last.count += s.count;
    else runs.push({ kind: s.kind, count: s.count });
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const aLines = tokenize(input.old);
  const bLines = tokenize(input.new);
  const n = aLines.length;
  const m = bLines.length;

  // Intern every line to an integer id: equal lines share one id, so the
  // search compares integers, never strings.
  const ids = new Map();
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  let nextId = 0;
  for (let i = 0; i < n; i++) {
    const s = aLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = nextId++;
      ids.set(s, id);
    }
    a[i] = id;
  }
  for (let i = 0; i < m; i++) {
    const s = bLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = nextId++;
      ids.set(s, id);
    }
    b[i] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  const nMid = n - prefix - suffix;
  const mMid = m - prefix - suffix;
  if (nMid > 0 || mMid > 0) runs.push(...myersRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix), nMid, mMid));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes.at(-1);
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.at(-1);
    const prev = h?.at(-1);
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h.at(-1);
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, aLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, aLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, bLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, aLines[at]));
  }
  return out.join('');
}
