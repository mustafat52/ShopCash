/** One spelling per person: names are compared ignoring case and extra spaces. */
export const normName = (n) => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase()

const lev = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

/** The saved name that is the same person (ignoring case and spaces), or null. */
export const exactName = (name, list) => list.find((x) => normName(x) === normName(name)) || null

/** Saved names that look like the typed one but are not identical: a typo or a shorter form. Max 3. */
export function similarNames(name, list) {
  const n = normName(name)
  if (n.length < 3 || exactName(name, list)) return []
  return list.filter((x) => {
    const m = normName(x)
    return m.includes(n) || n.includes(m) || lev(n, m) <= (n.length > 6 ? 2 : 1)
  }).slice(0, 3)
}

export const uniqueNames = (arr) => {
  const seen = new Map()
  for (const x of arr) { const k = normName(x); if (k && !seen.has(k)) seen.set(k, String(x).trim()) }
  return [...seen.values()].sort((a, b) => a.localeCompare(b))
}