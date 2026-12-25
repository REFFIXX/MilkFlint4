# SPDX-License-Identifier: GPL-2.0
#
# awg, AmneziaWG's wg, and netifd's protocol for it. See kmod-amneziawg.

include $(TOPDIR)/rules.mk

PKG_NAME:=amneziawg-tools
# tag v3.1.20260812
PKG_VERSION:=3.1.20260812
PKG_RELEASE:=1
PKG_SOURCE_COMMIT:=ee0f0a9aa34ff0a0da4b3433b9512781cfe02843

PKG_SOURCE:=$(PKG_NAME)-$(PKG_VERSION).tar.gz
PKG_SOURCE_URL:=https://codeload.github.com/amnezia-vpn/amneziawg-tools/tar.gz/$(PKG_SOURCE_COMMIT)?
PKG_HASH:=22438f231d39ea27e4bdc69707ec3103357f3cecc9ad3eecba18a61e5b39c9b9
PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_NAME)-$(PKG_SOURCE_COMMIT)

PKG_LICENSE:=GPL-2.0
PKG_LICENSE_FILES:=COPYING
PKG_BUILD_PARALLEL:=1

include $(INCLUDE_DIR)/package.mk

MAKE_PATH:=src
MAKE_VARS += PLATFORM=linux

define Package/amneziawg-tools
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=VPN
  URL:=https://github.com/amnezia-vpn/amneziawg-tools
  TITLE:=AmneziaWG control program (awg) and netifd protocol
  DEPENDS:=+kmod-amneziawg +wireguard-tools
endef

define Package/amneziawg-tools/description
  The control program of AmneziaWG, and the protocol "amneziawg" for
  /etc/config/network.
endef

define Package/amneziawg-tools/install
	$(INSTALL_DIR) $(1)/usr/bin $(1)/usr/lib/amneziawg $(1)/lib/netifd/proto
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/src/wg $(1)/usr/bin/awg
	$(LN) /usr/bin/awg $(1)/usr/lib/amneziawg/wg
	$(INSTALL_DATA) ./files/amneziawg.uc $(1)/lib/netifd/proto/
endef

$(eval $(call BuildPackage,amneziawg-tools))
