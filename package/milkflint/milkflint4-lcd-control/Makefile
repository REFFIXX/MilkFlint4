include $(TOPDIR)/rules.mk

PKG_NAME:=milkflint4-lcd-control
PKG_VERSION:=1.1.0
PKG_RELEASE:=1
PKG_LICENSE:=MIT OFL-1.1

include $(INCLUDE_DIR)/package.mk

define Package/milkflint4-lcd-control
  SECTION:=utils
  CATEGORY:=Utilities
  TITLE:=MilkFlint controls for the upstream GL.iNet panel
  DEPENDS:=+glinet-panel-ui
endef

define Package/milkflint4-lcd-control/description
  Schedule-compatible controls for the GL-BE14000 touchscreen controller.
  The upstream glinet-panel-ui package owns the DRM display and touch input.
endef

define Build/Configure
endef

define Build/Compile
endef

define Package/milkflint4-lcd-control/install
	$(INSTALL_DIR) $(1)/usr/libexec/milkflint
	$(INSTALL_BIN) ./files/lcd-ctl $(1)/usr/libexec/milkflint/lcd-ctl
	# the languages of the weather and the date, and Inter with their letters
	$(INSTALL_DIR) $(1)/usr/share/milkflint/lcd/fonts
	$(INSTALL_DATA) ./files/languages.json $(1)/usr/share/milkflint/lcd/
	$(INSTALL_DATA) ./files/fonts/* $(1)/usr/share/milkflint/lcd/fonts/
endef

$(eval $(call BuildPackage,milkflint4-lcd-control))
