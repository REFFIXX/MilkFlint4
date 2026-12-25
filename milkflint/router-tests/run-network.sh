#!/bin/sh
# Runs the tests that save with a page's own code, and then send real packets through the router:
#   milkflint/router-tests/run-network.sh [TEST ...]
# A TEST is a file in milkflint/ui/tests/router, for example device-control. Without a TEST, all of
# them run at the same time, each with its own router. GitHub runs one job for each.
# This needs Docker, Node 24, and `pnpm install` in milkflint/ui.
# How to add a test: milkflint/ui/tests/router/router.ts.
set -eu
cd "$(dirname "$0")/../ui"
[ $# -gt 0 ] || set -- $(ls tests/router | sed -n '/^router\.ts$/d; s/\.ts$//p')
for test in "$@"; do
	set -- "$@" "tests/router/$test.ts"
	shift
done
exec node --import ./tests/resolve.ts --test "$@"
