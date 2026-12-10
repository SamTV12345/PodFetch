# PodFetch Desktop

A small desktop app around the PodFetch web UI, built with [Tauri](https://tauri.app).

On first start it asks for the address of your PodFetch server, checks it and remembers it.
After that it opens `<server>/ui/` directly. The app sits in the tray, can start with the system
and tells you when a newer release is on GitHub (you download it yourself – the installers are not signed).

Use **Change server…** in the tray menu to connect to another server.

## Development

Requirements: Rust (stable), Node 24, pnpm 11 and the
[Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```bash
cd desktop
pnpm install
pnpm dev      # run the app
pnpm build    # build installers into src-tauri/target/release/bundle
```

Checks:

```bash
cd desktop/src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

On Linux, audio playback in the web view needs the GStreamer plugins
(`gstreamer1.0-plugins-good`, `gstreamer1.0-plugins-bad`, `gstreamer1.0-libav`).

## Releases

Pushing a `v*.*.*` tag builds the installers for Windows (MSI, NSIS), macOS (DMG) and
Linux (AppImage, deb) and attaches them to the GitHub release. The version is taken from the tag.
