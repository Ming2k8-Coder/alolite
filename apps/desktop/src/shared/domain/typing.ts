export const TYPING_TTL_MS = 10000;
export const TYPING_TIMER_BUFFER_MS = 16;

export interface TypingEntry {
  senderId: string;
  expiresAt: number;
}

export function pruneTypingEntries(entries: readonly TypingEntry[], nowMs: number): TypingEntry[] {
  return entries.filter((entry) => entry.expiresAt > nowMs);
}

export function getNextTypingExpiryMs(
  typingByThread: Readonly<Record<string, readonly TypingEntry[]>>,
): number | null {
  let earliest = Number.POSITIVE_INFINITY;
  for (const entries of Object.values(typingByThread)) {
    for (const entry of entries) {
      if (entry.expiresAt < earliest) {
        earliest = entry.expiresAt;
      }
    }
  }
  return Number.isFinite(earliest) ? earliest : null;
}
