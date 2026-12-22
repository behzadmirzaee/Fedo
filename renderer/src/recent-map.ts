/** A copy of `map` with `key` as its newest entry, keeping only the newest `max` entries. */
export function withNewest<T>(map: Readonly<Record<string, T>>, key: string, value: T, max: number): Record<string, T> {
  const older = Object.entries(map).filter(([k]) => k !== key);
  return Object.fromEntries([...older, [key, value] as const].slice(-max));
}

/** A copy of `map` where the entry of `from`, if any, now belongs to `to`. */
export function withMovedKey<T>(map: Readonly<Record<string, T>>, from: string, to: string): Record<string, T> {
  return Object.fromEntries(Object.entries(map).filter(([k]) => k === from || k !== to).map(([k, v]) => [k === from ? to : k, v]));
}
