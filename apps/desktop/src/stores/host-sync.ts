import { getIpcClient } from "@/shared/api/ipc";
import { resolveNewestSeenMessageId } from "@/shared/domain/threads";
import type { NavSection } from "./types";
import { useChatStore } from "./use-chat-store";
import { useSettingsStore } from "./use-settings-store";
import { useUIStore } from "./use-ui-store";

function deriveActiveThreadId(
  activeSection: NavSection,
  selectedThreadId: string | null,
): string | null {
  return activeSection === "chat" ? selectedThreadId : null;
}

/**
 * Subscribes to `useChatStore` and `useUIStore` to synchronize host-side state
 * (`setActiveThread` and `markThreadReadLocal`) without creating circular
 * store-to-store imports.
 */
export function initStoreHostSync(): () => void {
  let lastSyncedActiveThreadId = deriveActiveThreadId(
    useUIStore.getState().activeSection,
    useChatStore.getState().selectedThreadId,
  );

  const syncActiveThread = (activeSection: NavSection, selectedThreadId: string | null): void => {
    const nextActiveThreadId = deriveActiveThreadId(activeSection, selectedThreadId);
    if (nextActiveThreadId === lastSyncedActiveThreadId) {
      return;
    }
    lastSyncedActiveThreadId = nextActiveThreadId;
    void getIpcClient().setActiveThread(nextActiveThreadId);
  };

  const unsubChat = useChatStore.subscribe((next, prev) => {
    syncActiveThread(useUIStore.getState().activeSection, next.selectedThreadId);

    const nextSelectedId = next.selectedThreadId;
    if (!nextSelectedId || nextSelectedId === prev.selectedThreadId) {
      return;
    }
    const prevThread = prev.threadsById[nextSelectedId];
    if (
      prevThread != null &&
      (prevThread.unread.unread_ids.length > 0 || prevThread.unread.marked_unread)
    ) {
      void getIpcClient().markThreadReadLocal(nextSelectedId);
      const settings = useSettingsStore.getState().settings;
      const blockSeen = (settings?.block_seen ?? false) || settings?.show_seen_status === false;
      if (!blockSeen) {
        const newestSeenId = resolveNewestSeenMessageId(prevThread);
        if (newestSeenId) {
          void getIpcClient().sendSeen(nextSelectedId, prevThread.is_group, newestSeenId);
        }
      }
    }
  });

  const unsubUI = useUIStore.subscribe((next) => {
    syncActiveThread(next.activeSection, useChatStore.getState().selectedThreadId);
  });

  const handleWindowFocus = (): void => {
    if (useUIStore.getState().activeSection !== "chat") return;
    const activeId = useChatStore.getState().selectedThreadId;
    if (!activeId) return;
    const activeThread = useChatStore.getState().threadsById[activeId];
    if (!activeThread) return;
    const hasUnread =
      activeThread.unread.unread_ids.length > 0 || activeThread.unread.marked_unread;
    if (!hasUnread) return;
    void getIpcClient().markThreadReadLocal(activeId);
    useChatStore.getState().mergeThreadsUpdate([
      {
        ...activeThread,
        unread: {
          ...activeThread.unread,
          unread_ids: [],
          mention_ids: [],
          marked_unread: false,
        },
      },
    ]);
    const settings = useSettingsStore.getState().settings;
    const blockSeen = (settings?.block_seen ?? false) || settings?.show_seen_status === false;
    if (!blockSeen) {
      const newestSeenId = resolveNewestSeenMessageId(activeThread);
      if (newestSeenId) {
        void getIpcClient().sendSeen(activeId, activeThread.is_group, newestSeenId);
      }
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("focus", handleWindowFocus);
  }

  return () => {
    unsubChat();
    unsubUI();
    if (typeof window !== "undefined") {
      window.removeEventListener("focus", handleWindowFocus);
    }
  };
}
