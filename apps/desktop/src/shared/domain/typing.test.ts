import { describe, expect, it } from "bun:test";
import { getNextTypingExpiryMs, pruneTypingEntries } from "@/shared/domain/typing";

describe("shared/domain/typing (#335)", () => {
  it("prunes entries whose expiresAt is less than or equal to nowMs", () => {
    const pruned = pruneTypingEntries(
      [
        { senderId: "u1", expiresAt: 5000 },
        { senderId: "u2", expiresAt: 5001 },
      ],
      5000,
    );
    expect(pruned).toEqual([{ senderId: "u2", expiresAt: 5001 }]);
  });

  it("computes the earliest expiry timestamp across all threads", () => {
    expect(getNextTypingExpiryMs({})).toBeNull();
    expect(getNextTypingExpiryMs({ t1: [] })).toBeNull();
    expect(
      getNextTypingExpiryMs({
        t1: [
          { senderId: "u1", expiresAt: 9000 },
          { senderId: "u2", expiresAt: 7200 },
        ],
        t2: [{ senderId: "u3", expiresAt: 6500 }],
      }),
    ).toBe(6500);
  });
});
