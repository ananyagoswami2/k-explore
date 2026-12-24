// Fit TF-IDF on the current catalog. Rank by cosine similarity.
type Item = { id: string; title: string; description: string; domain: string };
export function related<T extends Item>(target: T, items: T[]) {
  const documents = items.map(
    (e) =>
      (e.domain + " " + e.title + " " + e.description)
        .toLowerCase()
        .match(/[\p{L}\d]{3,}/gu) || [],
  );
  const df = new Map<string, number>();
  for (const doc of documents)
    for (const w of new Set(doc)) df.set(w, (df.get(w) || 0) + 1);
  const vectors = documents.map((doc) => {
    const v = new Map<string, number>();
    for (const word of doc)
      v.set(word, (v.get(word) || 0) + Math.log(items.length / df.get(word)!));
    const norm = Math.hypot(...v.values()) || 1;
    for (const [w, n] of v) v.set(w, n / norm);
    return v;
  });
  const q = vectors[items.findIndex((x) => x.id === target.id)];
  if (!q) return [];
  return items
    .map((item, i) => ({
      item,
      score: [...q].reduce((s, [w, n]) => s + n * (vectors[i].get(w) || 0), 0),
    }))
    .filter((x) => x.item.id !== target.id && x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.item);
}
