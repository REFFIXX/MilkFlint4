# OpenWrt with the packages that the tested plugins need. The plugins are not in
# the image: run.sh mounts them from this checkout.
#
# Docker sets TARGETARCH, so a PC and CI use amd64 and an Apple computer uses arm64.
ARG TARGETARCH
FROM openwrt/rootfs:x86-64-25.12.7@sha256:3701c47b037306375f9ef3c3276bf99e6200b1fbb8dba58c393605482191543c AS amd64
FROM openwrt/rootfs:armsr-armv8-25.12.7@sha256:a7809f5f6d5af4d63ed5d2d475d0a15049f9bdfa166287f9571b4773e242571a AS arm64

FROM ${TARGETARCH}
RUN mkdir -p /var/lock && apk update && apk add rpcd-mod-ucode blkid e2fsprogs exfat-mkfs
