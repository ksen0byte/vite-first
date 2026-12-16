# Background commands

Before reporting completion, collect the exit status of every finite command
you started, including test and snapshot runs. A passing test line alone does
not confirm that teardown finished. If a command hangs, identify the cause,
clean up only processes you started, and verify that they exited. Leave
pre-existing services and services the user asked to keep running alone.

# Windows desktop verification

For changes affecting the CNS Test desktop app, rebuild the release executable
and run `npm.cmd run test:desktop` from the repository root. Use
`npm.cmd run tauri -- build --no-bundle` for the executable alone or
`npm.cmd run desktop:build` when installers are required. Check both exit
codes. Report any activation or environment blocker. Keep the test profile
isolated and leave existing app instances and license data alone.

See [Desktop testing](docs/DESKTOP_TESTING.md) for prerequisites, scope,
screenshots and troubleshooting. This check targets the standard Windows
desktop profile. Run relevant browser regression tests separately.
