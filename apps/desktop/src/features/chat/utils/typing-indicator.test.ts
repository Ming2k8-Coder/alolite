import { describe, expect, it } from "bun:test";
import { formatTypingLabel } from "@/features/chat/utils/typing-indicator";

describe("formatTypingLabel (#335)", () => {
  it("formats 1-1 typing indicator concisely", () => {
    expect(formatTypingLabel([], false, () => "Alice")).toBeNull();
    expect(formatTypingLabel([{ senderId: "u1", expiresAt: 10_000 }], false, () => "Alice")).toBe(
      "Đang soạn tin...",
    );
  });

  it("formats group typing indicator cleanly for 1, 2, and 3+ senders without overflowing", () => {
    const resolve = (id: string) => ({ u1: "An", u2: "Bình", u3: "Chi", u4: "Dũng" })[id] ?? id;

    expect(formatTypingLabel([{ senderId: "u1", expiresAt: 10_000 }], true, resolve)).toBe(
      "An đang soạn tin...",
    );
    expect(
      formatTypingLabel(
        [
          { senderId: "u1", expiresAt: 10_000 },
          { senderId: "u2", expiresAt: 10_000 },
        ],
        true,
        resolve,
      ),
    ).toBe("An, Bình đang soạn tin...");
    expect(
      formatTypingLabel(
        [
          { senderId: "u1", expiresAt: 10_000 },
          { senderId: "u2", expiresAt: 10_000 },
          { senderId: "u3", expiresAt: 10_000 },
          { senderId: "u4", expiresAt: 10_000 },
        ],
        true,
        resolve,
      ),
    ).toBe("An, Bình và 2 người khác đang soạn tin...");
  });

  it("deduplicates repeated group senders and falls back when resolved name is blank", () => {
    expect(
      formatTypingLabel(
        [
          { senderId: "u1", expiresAt: 10_000 },
          { senderId: "u1", expiresAt: 12_000 },
          { senderId: "u2", expiresAt: 11_000 },
        ],
        true,
        (id) => (id === "u1" ? "An" : "   "),
      ),
    ).toBe("An, Ai đó đang soạn tin...");
  });
});
