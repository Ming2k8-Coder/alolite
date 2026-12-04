import { describe, expect, test } from "bun:test";
import { parseZaloDeepLink } from "./deep-link";

describe("parseZaloDeepLink", () => {
  test("parses thread, chat, user, profile, and call targets", () => {
    expect(parseZaloDeepLink("zalo://chat/123456")).toEqual({
      type: "open_thread",
      threadId: "123456",
    });
    expect(parseZaloDeepLink("zalo://thread/g9988")).toEqual({
      type: "open_thread",
      threadId: "g9988",
    });
    expect(parseZaloDeepLink("zalo://conversation/c-42")).toEqual({
      type: "open_thread",
      threadId: "c-42",
    });
    expect(parseZaloDeepLink("zalo://user/u_777")).toEqual({
      type: "open_thread",
      threadId: "u_777",
    });
    expect(parseZaloDeepLink("zalo://profile/u_888")).toEqual({
      type: "open_thread",
      threadId: "u_888",
    });
    expect(parseZaloDeepLink("zalo://call/u_999")).toEqual({
      type: "open_thread",
      threadId: "u_999",
    });
    expect(parseZaloDeepLink("zalo://chat?threadId=98765")).toEqual({
      type: "open_thread",
      threadId: "98765",
    });
  });

  test("parses section and settings routes", () => {
    expect(parseZaloDeepLink("zalo://threads")).toEqual({
      type: "navigate_section",
      section: "chat",
    });
    expect(parseZaloDeepLink("zalo://contacts")).toEqual({
      type: "navigate_section",
      section: "contacts",
    });
    expect(parseZaloDeepLink("zalo://settings")).toEqual({
      type: "open_settings",
    });
    expect(parseZaloDeepLink("zalo://settings/call")).toEqual({
      type: "open_settings",
      tab: "call",
    });
    expect(parseZaloDeepLink("zalo://settings/unknown-tab")).toEqual({
      type: "open_settings",
    });
  });

  test("ignores non-zalo schemes and flags unsupported zalo routes", () => {
    expect(parseZaloDeepLink("")).toBeNull();
    expect(parseZaloDeepLink("https://zalo.me/123")).toBeNull();
    expect(parseZaloDeepLink("not a url")).toBeNull();
    expect(parseZaloDeepLink("zalo://qr/abc")).toEqual({
      type: "unsupported",
      rawUrl: "zalo://qr/abc",
    });
  });
});
