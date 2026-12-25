# SPDX-License-Identifier: GPL-2.0
#
# AmneziaWG: WireGuard with its packets disguised, for networks that block
# VPNs. A module of its own beside the kernel's wireguard.ko, for the VPN
# client page. Packaging after https://github.com/2Grey/awg-openwrt.
# Move it together with amneziawg-tools, and build it against every new kernel.

include $(TOPDIR)/rules.mk
include $(INCLUDE_DIR)/kernel.mk

PKG_NAME:=kmod-amneziawg
# tag v3.1.20261113-02
PKG_VERSION:=3.1.20261113.02
PKG_RELEASE:=1
PKG_SOURCE_COMMIT:=63ed35de3d3f135b17e8eae0b84949e7700303be

PKG_SOURCE:=$(PKG_NAME)-$(PKG_VERSION).tar.gz
PKG_SOURCE_URL:=https://codeload.github.com/amnezia-vpn/amneziawg-linux-kernel-module/tar.gz/$(PKG_SOURCE_COMMIT)?
PKG_HASH:=e5c598f9dcfc8815a2fcce2a3557ae46456df2bcfd894287e0871f1220fbbd89
PKG_BUILD_DIR:=$(KERNEL_BUILD_DIR)/amneziawg-linux-kernel-module-$(PKG_SOURCE_COMMIT)

PKG_LICENSE:=GPL-2.0
PKG_LICENSE_FILES:=COPYING
PKG_BUILD_PARALLEL:=1

include $(INCLUDE_DIR)/package.mk

define KernelPackage/amneziawg
  SUBMENU:=Network Support
  TITLE:=AmneziaWG disguised WireGuard tunnel
  URL:=https://github.com/amnezia-vpn/amneziawg-linux-kernel-module
  DEPENDS:= \
	  +kmod-crypto-lib-chacha20poly1305 \
	  +kmod-crypto-lib-curve25519 \
	  +kmod-udptunnel4 \
	  +IPV6:kmod-udptunnel6
  FILES:=$(PKG_BUILD_DIR)/src/amneziawg.ko
  AUTOLOAD:=$(call AutoProbe,amneziawg)
endef

define KernelPackage/amneziawg/description
  AmneziaWG is WireGuard with random padding, junk packets, and changed
  headers, so that a network cannot recognise and block the VPN.
endef

define Build/Compile
	+$(KERNEL_MAKE) $(PKG_JOBS) M="$(PKG_BUILD_DIR)/src" \
		WIREGUARD_VERSION="$(PKG_VERSION)" modules
endef

$(eval $(call KernelPackage,amneziawg))
