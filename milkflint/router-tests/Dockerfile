# OpenWrt with the packages that the tested plugins need. The plugins are not in
# the image: run.sh mounts them from this checkout.
#
# The OpenWrt release to test in. Change it when a newer release is out. If a
# plugin needs a newer ucode than the release has, use SNAPSHOT.
ARG OPENWRT=25.12.7

# Docker sets TARGETARCH, so a PC and CI use amd64 and an Apple computer uses arm64.
ARG TARGETARCH
FROM openwrt/rootfs:x86-64-${OPENWRT} AS amd64
FROM openwrt/rootfs:armsr-armv8-${OPENWRT} AS arm64

FROM ${TARGETARCH} AS fast
RUN mkdir -p /var/lock && apk update && apk add rpcd-mod-ucode blkid e2fsprogs exfat-mkfs

# For run-plugins.sh: the ucode modules that the plugins import.
FROM fast AS plugins
RUN apk add ucode-mod-fs ucode-mod-uci ucode-mod-ubus ucode-mod-uloop ucode-mod-socket ucode-mod-nl80211

# For run-disk.sh: also the servers that share the disk.
FROM fast AS disk
RUN apk add losetup block-mount sfdisk blockdev dosfstools samba4-server samba4-client minidlna wsdd2
CMD ["/sbin/init"]

# For the tests in milkflint/ui/tests/router: network namespaces are the devices and the internet.
FROM plugins AS network
RUN apk add ip-full wireguard-tools
# network-boot.sh installs the milkflint-ui package with its own Makefile, and all its services run.
RUN apk add make bash coreutils-install ucode-mod-resolv ucode-mod-rtnl
CMD ["ash", "/repo/milkflint/router-tests/network-boot.sh"]
