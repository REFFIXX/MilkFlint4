#!/bin/sh
# Describes every router that OpenWrt knows with the milkflint.device plugin: each
# model's own set-up script writes its board.json in OpenWrt in Docker, and the
# description of it must be sound. Takes half a minute. On Linux or a Mac:
#   milkflint/router-tests/run-boards.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
top=$here/../..

docker build -t milkflint-router-tests-plugins --target plugins - <"$here/Dockerfile"
docker run --rm --network none \
	-v "$top/target/linux:/linux:ro" \
	-v "$top/package/base-files/files/lib/functions:/lf:ro" \
	-v "$top/package/milkflint/milkflint-ui/files:/files:ro" \
	-v "$here:/tests:ro" \
	milkflint-router-tests-plugins ash -c 'ash /tests/boards.sh && ucode /tests/boards.uc'
