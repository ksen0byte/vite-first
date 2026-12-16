# Testing the Windows desktop release

Run these commands in PowerShell from the repository root on an interactive
Windows desktop. Use the Node.js LTS version in [`.node-version`](../.node-version),
npm, Rust/Cargo, the
Visual Studio C++ build tools, Windows SDK and WebView2 Runtime. Use rustup
so Cargo picks up the project's [Rust toolchain](../rust-toolchain.toml).
The first build may download it. Install the
project dependencies with `npm.cmd ci` on a fresh checkout. The dashboard
must be accessible through normal [desktop activation](DESKTOP_LICENSING.md).

## Build and test

Local builds and manual runs on branches use the CNS Test version in
`src-tauri/tauri.conf.json`. Keep the application version in
`src-tauri/Cargo.toml` in sync. On a version tag such as `v0.2.1`, GitHub
Actions passes `CNS_RELEASE_TAG` to all three desktop builds. Tauri uses
`0.2.1` for the application and installers. Use numeric `vMAJOR.MINOR.PATCH`
tags within the Windows Installer limits of 255, 255 and 65535 respectively.
BioAge keeps its own version in `src-tauri/tauri.bioage.conf.json`.

```powershell
npm.cmd run desktop:build
if ($LASTEXITCODE -ne 0) { throw 'Desktop build failed' }
npm.cmd run test:desktop
if ($LASTEXITCODE -ne 0) { throw 'Desktop smoke test failed' }
```

For the Feedback release, run `npm.cmd run desktop:build -- --mode desktop-feedback`
and then `npm.cmd run test:desktop -- --desktop-feedback`. This also checks
that the only protocols are Optimal and Feedback and exercises Mobility and
Strength at 720p.

For a faster Desktop Optimal build without installers, replace the first command with
`npm.cmd run tauri -- build --no-bundle`. Both builds embed the desktop
frontend in `src-tauri/target/release/cns-test.exe`. The smoke test launches
that file directly. No Vite server or separate Chromium download is needed.

Rebuild after source changes. The test compares JavaScript and CSS filenames
against `dist-desktop/index.html`. A matching pair of old builds can still
pass. Running `npm.cmd run build:desktop` alone updates only the frontend.

## What the test checks

[scripts/test-desktop.mjs](../scripts/test-desktop.mjs) connects Playwright
to the launched app's WebView2 instance through a temporary local debugging
port. It checks the Tauri origin and runtime, embedded asset names and
dashboard. It opens Settings at the initial window size and then emulates
a 1280 × 720 web viewport. It scrolls the content to the bottom, checks
that scrolling occurs at 720p and verifies that the footer stays pinned
with Back, Reset and Start visible. It then returns home, opens Profiles
and returns home again.

Inspect `home.png`, `initial.png` and `720p.png` in `test-results/desktop/`.
These are diagnostic screenshots. They are overwritten on reruns and other
Playwright runs may clear the directory. Use the exit code to determine
success. The test closes its child process and removes its temporary
WebView2 profile before reporting success. Activation remains machine-specific.

This smoke test covers the standard CNS Test desktop executable. Installer
behavior, BioAge, saved histories and visual baseline comparisons require
separate checks.

## Troubleshooting

- **Missing executable or asset mismatch** — rebuild the Desktop Optimal
  profile and check that Cargo uses the default target directory.
- **Dashboard unavailable** — open the executable normally to check activation.
  Keep license files and existing WebView2 data intact.
- **Debugging port timeout** — check WebView2 installation and whether local
  policy permits debugging in the test environment.
- **Build cannot replace the executable** — check for an open release instance.
  Leave user sessions running until their owner can close them.
