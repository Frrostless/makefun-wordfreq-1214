// Top-10 word frequency: byte scan + open-addressing hash table over the
// raw input buffer. Words are runs of [a-z]; everything else separates.
// Each distinct word is stored once as (offset, length) into the buffer,
// so counting never allocates a string per occurrence. Hash collisions
// are resolved by comparing the actual bytes, never by hash alone.
// Ranking: count descending, ties by ascending byte order (a word that
// is a prefix of another comes first); only the best ten are kept.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inDir);
let inName = names[0];
for (const name of names) {
  if (name.endsWith('.in')) { inName = name; break; }
}
const buf = readFileSync(inDir + '/' + inName);
const n = buf.length;

// Table sized from the input so the common case never rehashes:
// distinct words cannot exceed n/2, and hidden inputs stay under 4 MB.
let cap = 16384;
while (cap < 262144 && cap * 4 < n) cap *= 2;
let mask = cap - 1;
let table = new Int32Array(cap); // entry index + 1, 0 = empty
const eOff = [];
const eLen = [];
const eCnt = [];
const eHash = [];
let size = 0;

function grow() {
  cap *= 2;
  mask = cap - 1;
  table = new Int32Array(cap);
  for (let id = 0; id < size; id++) {
    let idx = eHash[id] & mask;
    while (table[idx] !== 0) idx = (idx + 1) & mask;
    table[idx] = id + 1;
  }
}

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let h = 2166136261;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = Math.imul(h ^ c, 16777619);
    i++;
  }
  const len = i - start;
  h ^= len;
  let idx = h & mask;
  for (;;) {
    const slot = table[idx];
    if (slot === 0) {
      table[idx] = size + 1;
      eOff.push(start);
      eLen.push(len);
      eCnt.push(1);
      eHash.push(h);
      size++;
      if (size * 10 > cap * 7) grow();
      break;
    }
    const id = slot - 1;
    if (eHash[id] === h && eLen[id] === len) {
      const off = eOff[id];
      let eq = true;
      for (let k = 0; k < len; k++) {
        if (buf[off + k] !== buf[start + k]) { eq = false; break; }
      }
      if (eq) { eCnt[id]++; break; }
    }
    idx = (idx + 1) & mask;
  }
}

// Byte-order comparison of two stored words; shorter prefix first.
function cmpWord(idA, idB) {
  const offA = eOff[idA], offB = eOff[idB];
  const lenA = eLen[idA], lenB = eLen[idB];
  const m = lenA < lenB ? lenA : lenB;
  for (let k = 0; k < m; k++) {
    const d = buf[offA + k] - buf[offB + k];
    if (d !== 0) return d;
  }
  return lenA - lenB;
}

// Keep the best ten entry ids, best first.
const top = [];
for (let id = 0; id < size; id++) {
  const cnt = eCnt[id];
  if (top.length === 10) {
    const worst = top[9];
    const worstCnt = eCnt[worst];
    if (cnt < worstCnt) continue;
    if (cnt === worstCnt && cmpWord(id, worst) > 0) continue;
  }
  let p = top.length;
  while (p > 0) {
    const prev = top[p - 1];
    const prevCnt = eCnt[prev];
    if (prevCnt > cnt) break;
    if (prevCnt === cnt && cmpWord(prev, id) < 0) break;
    p--;
  }
  top.splice(p, 0, id);
  if (top.length > 10) top.pop();
}

let out = '';
for (const id of top) {
  out += buf.toString('latin1', eOff[id], eOff[id] + eLen[id]) + ' ' + eCnt[id] + '\n';
}
writeFileSync(outDir + '/' + inName.replace(/\.in$/, '.out'), out);
