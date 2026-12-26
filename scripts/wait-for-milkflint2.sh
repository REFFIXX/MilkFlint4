#!/usr/bin/env bash
# The runner of MilkFlint2 is on the same PC, and the memory is not enough for two
# builds. Waits until it has no job, for at most 4 hours. MilkFlint2 waits for this
# runner too (its scripts/wait-for-pc.sh), so a job of it that only waits does not count.
set -euo pipefail

quiet=0
for ((i = 0; i < 960; i++)); do
	if pgrep -f '/actions-runner-milkflint2/bin(\.[^/]*)?/Runner\.Worker ' >/dev/null && ! pgrep -f 'wait-for-pc\.sh' >/dev/null; then
		((i % 40)) || echo "MilkFlint2 has a job on this PC. Waiting."
		quiet=0
	else
		quiet=$((quiet + 1))
		[ "$quiet" -lt 2 ] || exit 0
	fi
	sleep 15
done
echo "::error::MilkFlint2 was busy for 4 hours"
exit 1
