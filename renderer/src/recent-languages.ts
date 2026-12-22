// The last few code languages the writer picked (a small convenience kept in the browser store).
const KEY = 'fedo-recent-langs';
const MAX = 3;

export function recentLanguages(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string').slice(0, MAX) : [];
  } catch { return []; }
}

export function rememberLanguage(name: string): void {
  const next = [name, ...recentLanguages().filter((x) => x !== name)].slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* only a convenience */ }
}
