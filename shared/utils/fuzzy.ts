export interface FuzzyResult {
  score: number;
  matched: boolean;
}

export function fuzzyScore(text: string, query: string): FuzzyResult {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 1, matched: true };
  const t = text.toLowerCase();
  if (!t) return { score: 0, matched: false };

  const tokens = q.split(/\s+/).filter(Boolean);
  let total = 0;

  for (const tok of tokens) {
    const exactIdx = t.indexOf(tok);
    if (exactIdx >= 0) {
      total += exactIdx === 0 ? 120 : 80 - Math.min(40, exactIdx * 0.5);
      continue;
    }
    // Subsequence match
    let ti = 0;
    let consecutive = 0;
    let subScore = 0;
    for (let qi = 0; qi < tok.length; qi++) {
      const ch = tok[qi];
      const found = t.indexOf(ch, ti);
      if (found < 0) return { score: 0, matched: false };
      if (found === ti) consecutive++;
      else consecutive = 0;
      subScore += 8 + consecutive * 4;
      ti = found + 1;
    }
    total += subScore;
  }

  return { score: total, matched: true };
}
