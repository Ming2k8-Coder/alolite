# GPUI 0.3.0 PoC & Migration Notes

> **Status**: Exploratory (`experiment/gpui` branch — no `gpui` dependency added yet).

## Verified `gpui = "=0.3.0"` Findings (2026-12-30)

Tested in standalone PoC `/home/tuanminh/gpui-poc` (355 crates, Rust 1.101.0):

1. **`Application::new()` removed**:
   - Must construct with `Application::with_platform(platform: Rc<dyn Platform>)` (or `Application::new_inaccessible(platform)`).
   - Requires pairing exact pinned versions of `gpui` and platform/renderer crates (e.g., `gpui_platform_linux`, `gpui_platform_macos`, `gpui_renderer_wgpu`, `gpui_renderer_d3d11`).
2. **`cx.open_window(...)` is async**:
   - Returns `Task<Result<WindowHandle<V>, Error>>` instead of `Result<WindowHandle<V>, Error>`.
3. **Stability policy**:
   - Pre-1.0 (`zed-industries/gpui`, Apache-2.0); no SemVer stability or MSRV guarantees yet.

## Recommended Frontend-Agnostic Preparation

`alolite-core`, `alolite-protocol`, `alolite-storage`, and `alolite-call-media` already have zero `tauri`/`webkit` dependencies and communicate via `CoreEventSink`.

Before taking a `gpui` dependency:

1. Define a pure-Rust UI state/reducer layer (`alolite-ui-model`) consuming `CoreEvent` (threads list, active thread messages, composer draft, call bar state, theme mode).
2. Unit-test state transitions independently of any renderer.
3. Attach a thin `gpui` view layer once upstream `gpui` stabilizes or exact versions are pinned.
