# E2EE Architecture & Implementation Draft (#148)

> Status: **Draft / RFC** (Relates to #148)

## 1. Existing Building Blocks in `alolite-core`

`alolite-core` already declares several E2EE protocol primitives:
- **Domains (`protocol/endpoints.rs`):** `chat_e2e` (`https://tt-e2ee-wpa.chat.zalo.me`) and `group_e2e` (`https://tt-group-e2ee-wpa.chat.zalo.me`).
- **Command Registry (`protocol/registry/mod.rs`):** `ApiDomain::ChatE2ee`, `ApiDomain::ChatE2eeGroup`, and `mod e2ee` (`16000..16003` for SMS, sticker, link, quote).
- **WebSocket Commands (`protocol/socket.rs`):** `E2EE_RECEIVE_GROUP_OFFLINE`, `E2EE_VERIFY_MSG_515`, `E2EE_SESSION_OFFLINE_WEB`, `E2EE_OFFLINE_ACK_ONE_ONE`.
- **Attachment Flag (`protocol/messaging/attachments.rs`):** `isE2EE` (currently hardcoded to `0`) and `e2esession=` CDN URL preservation.

## 2. Proposed Core Module: `crates/alolite-core/src/protocol/e2ee/`

- **`keys.rs`**: Identity keypair & per-session key management wrapped in `ZeroizeOnDrop`, persisted per account in `accounts/<uin>_history.db` (and OS Keyring once #142 lands).
- **`session.rs`**: 1-1 (`chat_e2e`) and group (`group_e2e`) E2EE session state machine, handling `E2EE_VERIFY_MSG_515`, `E2EE_SESSION_OFFLINE_WEB`, `E2EE_OFFLINE_ACK_ONE_ONE`, and `E2EE_RECEIVE_GROUP_OFFLINE`.
- **`codec.rs`**: Encrypt/decrypt helpers for text, quote, sticker, link, and `e2esession=` attachment payloads.

## 3. Send / Receive Integration

- **Send (`protocol/messaging/send.rs`, `attachments.rs`):** Route E2EE-enabled threads through `registry::e2ee` (`16000..16003`) with `isE2EE = 1`.
- **Receive (`socket.rs`, `polling/`):** Decrypt incoming packets where `isE2EE == 1` via `e2ee::codec::decrypt` before hydrating `ChatMessage` (with a clear fallback + key-resync action if keys are missing).

## 4. IPC & Desktop UI

- Expose `is_e2ee: bool` / verification state on `Thread` and `ChatMessage` (auto-synced to `ipc.generated.ts` via Specta).
- Render lock badge and key-verification status in thread header and message bubbles.

## 5. Phased Rollout

1. **Phase 1:** Key store + 1-1 E2EE text/quote roundtrip (`chat_e2e`).
2. **Phase 2:** Group E2EE (`group_e2e`) + offline WebSocket ack/receive.
3. **Phase 3:** E2EE media/attachments (`e2esession=`) + Desktop UI lock/verify indicators.
