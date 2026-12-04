import type { NavSection, SettingsTab } from "@/stores/types";

const VALID_SETTINGS_TABS = new Set<SettingsTab>([
  "general",
  "account",
  "privacy",
  "call",
  "sync",
  "appearance",
  "messages",
  "utilities",
  "update",
]);

export type DeepLinkAction =
  | { type: "open_thread"; threadId: string }
  | { type: "navigate_section"; section: NavSection }
  | { type: "open_settings"; tab?: SettingsTab }
  | { type: "unsupported"; rawUrl: string };

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value.trim();
  }
}

export function parseZaloDeepLink(rawUrl: string): DeepLinkAction | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "zalo:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname
    .split("/")
    .map(decodeSegment)
    .filter((segment) => segment.length > 0);
  const queryId =
    parsed.searchParams.get("threadId") ??
    parsed.searchParams.get("id") ??
    parsed.searchParams.get("uid");

  if (
    host === "chat" ||
    host === "thread" ||
    host === "conversation" ||
    host === "user" ||
    host === "profile" ||
    host === "call"
  ) {
    const targetId = segments[0] ?? (queryId ? queryId.trim() : "");
    if (targetId.length > 0) {
      return { type: "open_thread", threadId: targetId };
    }
    return { type: "navigate_section", section: "chat" };
  }

  if (host === "chats" || host === "threads") {
    return { type: "navigate_section", section: "chat" };
  }

  if (host === "contacts") {
    return { type: "navigate_section", section: "contacts" };
  }

  if (host === "settings") {
    const rawTab = segments[0]?.toLowerCase() as SettingsTab | undefined;
    const tab = rawTab && VALID_SETTINGS_TABS.has(rawTab) ? rawTab : undefined;
    return tab ? { type: "open_settings", tab } : { type: "open_settings" };
  }

  return { type: "unsupported", rawUrl: trimmed };
}
