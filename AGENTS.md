# Background commands

Before reporting completion, collect the exit status of every finite command
you started, including test and snapshot runs. A passing test line alone does
not confirm that teardown finished. If a command hangs, identify the cause,
clean up only processes you started, and verify that they exited. Leave
pre-existing services and services the user asked to keep running alone.
