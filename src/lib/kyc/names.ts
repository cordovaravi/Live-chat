// Name matching across PAN and Aadhaar. Indian names differ between documents in predictable ways:
// word order ("KUMAR RAVI" vs "RAVI KUMAR"), initials ("R KUMAR"), titles, spacing ("RAVIRAJ" vs "RAVI RAJ"),
// and small spelling variants ("MOHAMMAD" vs "MOHAMMED"). The score is 0..1.

const TITLES = new Set(["MR", "MRS", "MS", "MISS", "DR", "SHRI", "SRI", "SMT", "KUM", "KUMARI", "MASTER", "LATE", "PROF"]);

export function nameTokens(name: string) {
  return name
    .toUpperCase()
    .normalize("NFKD")
    .replace(/[^A-Z ]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !TITLES.has(t));
}

function jaroWinkler(a: string, b: string) {
  if (a === b) return 1;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false);
  const bm = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (bm[j] || a[i] !== b[j]) continue;
      am[i] = bm[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;
  let t = 0;
  for (let i = 0, k = 0; i < a.length; i++) {
    if (!am[i]) continue;
    while (!bm[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

function tokenScore(x: string, y: string) {
  if (x === y) return 1;
  // An initial matches a full word that starts with it.
  if (x.length === 1 || y.length === 1) return x[0] === y[0] ? 0.9 : 0;
  return jaroWinkler(x, y);
}

/** Every word of the shorter name is matched to its best word in the longer one. Extra words cost a little. */
function oneWay(short: string[], long: string[]) {
  const used = new Set<number>();
  let total = 0;
  for (const s of short) {
    let best = 0;
    let bestJ = -1;
    long.forEach((l, j) => {
      if (used.has(j)) return;
      const sc = tokenScore(s, l);
      if (sc > best) [best, bestJ] = [sc, j];
    });
    if (bestJ >= 0) used.add(bestJ);
    total += best;
  }
  const coverage = short.length / long.length;
  return (total / short.length) * (0.85 + 0.15 * coverage);
}

export function nameMatchScore(a: string, b: string) {
  const x = nameTokens(a);
  const y = nameTokens(b);
  if (!x.length || !y.length) return 0;
  if (x.join("") === y.join("")) return 1; // only spacing differs
  if ([...x].sort().join(" ") === [...y].sort().join(" ")) return 1; // only order differs
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return Math.round(oneWay(short, long) * 100) / 100;
}

export const NAME_MATCH = { pass: 0.85, review: 0.6 } as const;
