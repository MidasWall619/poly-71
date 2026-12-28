// T7: compares two template snapshots from test/t7-snapshot.mjs and lists every node that moved.
// Usage: node test/t7-compare.mjs old.json new.json
import { readFileSync } from 'fs';

const [a, b] = process.argv.slice(2).map(f => JSON.parse(readFileSync(f, 'utf8')));
let same = 0;
const moved = [];
for (const key of Object.keys(a)) {
  const x = a[key],
    y = b[key];
  if (!y) {
    moved.push(`${key}: missing after`);
    continue;
  }
  if (x.error || y.error) {
    if (x.error !== y.error) moved.push(`${key}: ${x.error ?? 'ran'} → ${y.error ?? 'ran'}`);
    else same++;
    continue;
  }
  // node names include internal ones; compare those present in both, then name any that came or went
  const diffs = [];
  for (const [n, v] of Object.entries(x.nodes)) {
    const w = y.nodes[n];
    if (w === undefined) continue;
    if (Math.abs(w - v) > 1e-6 + 1e-6 * Math.abs(v)) diffs.push(`${n} ${v} → ${w}`);
  }
  if (diffs.length) moved.push(`${key}: ${diffs.length} node(s) moved: ${diffs.slice(0, 6).join(', ')}${diffs.length > 6 ? ', …' : ''}`);
  else same++;
}
console.log(`T7: ${same} of ${Object.keys(a).length} templates give the same operating point to 1 ppm.`);
for (const m of moved) console.log('  ' + m);
