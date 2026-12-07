import { beforeEach, describe, expect, it } from "bun:test";
import { resolveMessageDomKey } from "@/shared/domain/messages";
import type { ChatMessage, Thread } from "@/shared/types/ipc.generated";
import { useChatStore } from "@/stores";
import {
  isForwardableMessage,
  isSelectableMessage,
  orderSelectedMessages,
  resolveDownloadableMedia,
  runSequentialBatch,
  summarizeSelection,
} from "./multi-select";

function makeMsg(overrides: Partial<ChatMessage> & { id: string; ts: number }): ChatMessage {
  return {
    sender: "Alice",
    text: "hello",
    time: "10:00",
    is_outgoing: false,
    kind: "text",
    ...overrides,
  };
}

function makeThread(id: string, messages: ChatMessage[]): Thread {
  return {
    id,
    name: `Thread ${id}`,
    is_group: false,
    avatar: "",
    preview: "",
    unread_count: 0,
    last_ts: 1000,
    messages,
    pinned_messages: [],
    presentation: {
      pinned: false,
      muted: false,
      hidden: false,
      archived: false,
      unread_marked: false,
      label_ids: [],
    },
    unread: {
      count: 0,
      muted: false,
      muted_until: null,
      marked_unread: false,
    },
  } as unknown as Thread;
}

describe("multi-select helpers (#331)", () => {
  it("orders selected messages chronologically and ignores unknown or duplicate keys", () => {
    const m1 = makeMsg({ id: "m1", ts: 1000, text: "first" });
    const m2 = makeMsg({ id: "m2", ts: 2000, text: "second" });
    const m3 = makeMsg({ id: "m3", ts: 3000, text: "third" });

    const ordered = orderSelectedMessages(
      [m1, m2, m3],
      ["m3", "missing", "m1", "m3"],
      resolveMessageDomKey,
    );

    expect(ordered.map((m) => m.id)).toEqual(["m1", "m3"]);
  });

  it("excludes recalled, preserved-recalled, OA, call, and system messages from forwarding", () => {
    const plain = makeMsg({ id: "m1", ts: 1000, text: "hi" });
    const recalled = makeMsg({
      id: "m2",
      ts: 2000,
      kind: "recall",
      text: "Tin nhắn đã bị thu hồi",
    });
    const preservedRecalled = makeMsg({
      id: "m3",
      ts: 3000,
      kind: "text",
      text: "original",
      is_recalled: true,
    });
    const oa = makeMsg({ id: "m4", ts: 4000, sender_id: "oa_1", kind: "oa", text: "promo" });
    const call = makeMsg({ id: "m5", ts: 5000, kind: "call", text: "Cuộc gọi thoại" });
    const system = makeMsg({ id: "m6", ts: 6000, kind: "system", text: "Alice joined" });

    const summary = summarizeSelection([plain, recalled, preservedRecalled, oa, call, system]);

    expect(summary.forwardable.map((m) => m.id)).toEqual(["m1"]);
    expect(summary.deletable.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
    expect(isForwardableMessage(preservedRecalled)).toBe(false);
    expect(isForwardableMessage(system)).toBe(false);
  });

  it("excludes poll activity pills, system kinds, and non-preserved recalled messages from selection", () => {
    const pollPill = makeMsg({
      id: "p2",
      ts: 2000,
      kind: "poll",
      poll_id: 10,
      text: "Alice voted",
    });
    const sys = makeMsg({ id: "s1", ts: 3000, kind: "info_chat", text: "Info" });
    const recalled = makeMsg({
      id: "r1",
      ts: 4000,
      kind: "recall",
      is_recalled: true,
      text: "Tin nhắn đã bị thu hồi",
    });
    const preserved = makeMsg({
      id: "r2",
      ts: 5000,
      kind: "text",
      is_recalled: true,
      text: "kept",
    });

    expect(isSelectableMessage(pollPill, { isPollActivityOnly: true })).toBe(false);
    expect(isSelectableMessage(pollPill, { isPollActivityOnly: false })).toBe(true);
    expect(isSelectableMessage(sys)).toBe(false);
    expect(isSelectableMessage(recalled, { preserveRecalledMessages: false })).toBe(false);
    expect(isSelectableMessage(preserved, { preserveRecalledMessages: true })).toBe(true);
  });

  it("resolves downloadable media for photo, video, and file and ignores placeholder photo titles or recalled items", () => {
    const photoPlaceholder = makeMsg({
      id: "img1",
      ts: 1700000000000,
      kind: "photo",
      link_url: "https://cdn.example/a.jpg",
      link_title: "[Hình ảnh]",
    });
    const video = makeMsg({
      id: "vid1",
      ts: 1700000001000,
      kind: "video",
      link_url: "https://cdn.example/v.mp4",
      link_title: "clip.mp4",
    });
    const file = makeMsg({
      id: "file1",
      ts: 1700000002000,
      kind: "file",
      link_url: "https://cdn.example/doc.pdf",
      link_title: "   ",
    });
    const recalledPhoto = makeMsg({
      id: "img2",
      ts: 1700000003000,
      kind: "photo",
      is_recalled: true,
      link_url: "https://cdn.example/b.jpg",
    });
    const emptyUrl = makeMsg({
      id: "img3",
      ts: 1700000004000,
      kind: "photo",
      link_url: "   ",
    });

    expect(resolveDownloadableMedia(photoPlaceholder)).toEqual({
      url: "https://cdn.example/a.jpg",
      fileName: "alolite_1700000000000.jpg",
    });
    expect(resolveDownloadableMedia(video)).toEqual({
      url: "https://cdn.example/v.mp4",
      fileName: "clip.mp4",
    });
    expect(resolveDownloadableMedia(file)).toEqual({
      url: "https://cdn.example/doc.pdf",
      fileName: "attachment",
    });
    expect(resolveDownloadableMedia(recalledPhoto)).toBeNull();
    expect(resolveDownloadableMedia(emptyUrl)).toBeNull();
  });

  it("reports partial failures in sequential batch execution without aborting remaining items", async () => {
    const executed: string[] = [];
    const result = await runSequentialBatch(
      ["m1", "m2", "m3"],
      (id) => {
        executed.push(id);
        if (id === "m2") {
          return Promise.reject(new Error("mạng gián đoạn"));
        }
        return Promise.resolve();
      },
      { getSessionKey: () => "1001" },
    );

    expect(executed).toEqual(["m1", "m2", "m3"]);
    expect(result).toEqual({
      succeeded: 2,
      failed: 1,
      aborted: false,
      lastError: "mạng gián đoạn",
    });
  });

  it("aborts sequential batch execution immediately when active account session changes", async () => {
    let activeUin: string | null = "1001";
    const executed: string[] = [];
    const result = await runSequentialBatch(
      ["m1", "m2", "m3"],
      (id) => {
        executed.push(id);
        if (id === "m1") {
          activeUin = "2002";
        }
        return Promise.resolve();
      },
      { getSessionKey: () => activeUin },
    );

    expect(executed).toEqual(["m1"]);
    expect(result).toEqual({
      succeeded: 1,
      failed: 0,
      aborted: true,
      lastError: null,
    });
  });
});

describe("useChatStore multi-select lifecycle (#331)", () => {
  beforeEach(() => {
    useChatStore.getState().resetChatSession();
  });

  it("toggles multi-key photo album groups atomically without leaving partial keys behind", () => {
    const store = useChatStore.getState();
    store.enterSelectionMode("p2");

    useChatStore.getState().toggleMsgKeys(["p1", "p2", "p3"]);
    expect(useChatStore.getState().selectedMsgKeys).toEqual(["p2", "p1", "p3"]);

    useChatStore.getState().toggleMsgKeys(["p1", "p2", "p3"]);
    expect(useChatStore.getState().selectedMsgKeys).toEqual([]);
  });

  it("resets multi-select and forwardBatch on thread switch, account reset, and thread deletion", () => {
    const m1 = makeMsg({ id: "m1", ts: 1000, text: "a" });
    const t1 = makeThread("t1", [m1]);
    const t2 = makeThread("t2", []);
    const store = useChatStore.getState();
    store.setThreads([t1, t2]);
    store.selectThread("t1");
    store.enterSelectionMode("m1");
    store.setForwardBatch([m1]);

    useChatStore.getState().selectThread("t2");
    expect(useChatStore.getState().selectionMode).toBe(false);
    expect(useChatStore.getState().selectedMsgKeys).toEqual([]);
    expect(useChatStore.getState().forwardBatch).toEqual([]);

    useChatStore.getState().selectThread("t1");
    useChatStore.getState().enterSelectionMode("m1");
    useChatStore.getState().setForwardBatch([m1]);
    useChatStore.getState().removeThreadLocal("t1");
    expect(useChatStore.getState().selectionMode).toBe(false);
    expect(useChatStore.getState().selectedMsgKeys).toEqual([]);
    expect(useChatStore.getState().forwardBatch).toEqual([]);

    useChatStore.getState().setThreads([t1]);
    useChatStore.getState().selectThread("t1");
    useChatStore.getState().enterSelectionMode("m1");
    useChatStore.getState().resetChatSession();
    expect(useChatStore.getState().selectionMode).toBe(false);
    expect(useChatStore.getState().selectedMsgKeys).toEqual([]);
    expect(useChatStore.getState().forwardBatch).toEqual([]);
  });

  it("prunes deleted and recalled messages from forwardBatch and selectedMsgKeys", () => {
    const m1 = makeMsg({ id: "m1", ts: 1000, text: "first" });
    const m2 = makeMsg({ id: "m2", ts: 2000, text: "secret" });
    const t1 = makeThread("t1", [m1, m2]);
    const store = useChatStore.getState();
    store.setThreads([t1]);
    store.selectThread("t1");
    store.selectAllMsgKeys(["m1", "m2"]);
    store.setForwardBatch([m1, m2]);

    useChatStore.getState().deleteMessageLocal("t1", "m1", 1000);
    expect(useChatStore.getState().selectedMsgKeys).toEqual(["m2"]);
    expect(useChatStore.getState().forwardBatch.map((m) => m.id)).toEqual(["m2"]);

    useChatStore.getState().recallMessageLocal("t1", "m2", 2000);
    expect(useChatStore.getState().forwardBatch).toEqual([]);
    expect(useChatStore.getState().selectedMsgKeys).toEqual([]);
  });
});
