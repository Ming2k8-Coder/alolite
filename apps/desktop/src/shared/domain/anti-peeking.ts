export interface AntiPeekingPrefs {
  blurEnabled: boolean;
  autoOnUnfocus: boolean;
}

export interface AntiPeekingState extends AntiPeekingPrefs {
  windowBlurred: boolean;
}

export const ANTI_PEEKING_STORAGE_KEY = "alolite.anti_peeking_v1";

export const ANTI_PEEKING_THREAD_BLUR_CLASS =
  "blur-[5px] transition-[filter] duration-150 group-hover/thread:blur-none group-focus-visible/thread:blur-none";

export const ANTI_PEEKING_ITEM_BLUR_CLASS =
  "blur-[5px] transition-[filter] duration-150 hover:blur-none focus-visible:blur-none has-focus-visible:blur-none";

export const ANTI_PEEKING_BUBBLE_BLUR_CLASS =
  "blur-[6px] transition-[filter] duration-150 hover:blur-none focus-visible:blur-none has-focus-visible:blur-none";

const DEFAULT_PREFS: AntiPeekingPrefs = {
  blurEnabled: false,
  autoOnUnfocus: false,
};

function getDefaultStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    if (typeof window !== "undefined") {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted runtimes.
  }
  return null;
}

export function loadAntiPeekingPrefs(
  storage: Pick<Storage, "getItem"> | null = getDefaultStorage(),
): AntiPeekingPrefs {
  if (!storage) return { ...DEFAULT_PREFS };
  try {
    const raw = storage.getItem(ANTI_PEEKING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<AntiPeekingPrefs> | null;
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_PREFS };
    return {
      blurEnabled: Boolean(parsed.blurEnabled),
      autoOnUnfocus: Boolean(parsed.autoOnUnfocus),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveAntiPeekingPrefs(
  prefs: AntiPeekingPrefs,
  storage: Pick<Storage, "setItem"> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(ANTI_PEEKING_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota or privacy-mode storage failures.
  }
}

export function isAntiPeekingActive(state: AntiPeekingState): boolean {
  return state.blurEnabled || (state.autoOnUnfocus && state.windowBlurred);
}

export function isDocumentUnfocused(
  doc: Pick<Document, "hidden" | "hasFocus"> | null = typeof document !== "undefined"
    ? document
    : null,
): boolean {
  if (!doc) return false;
  return Boolean(doc.hidden) || (typeof doc.hasFocus === "function" && !doc.hasFocus());
}

export function formatAntiPeekingShortcut(
  isMac: boolean = typeof navigator !== "undefined" &&
    /Mac|iPod|iPhone|iPad/i.test(navigator.platform),
): string {
  return isMac ? "Cmd+Shift+B" : "Ctrl+Shift+B";
}
