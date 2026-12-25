# Feed packages selected in milkflint/diffconfig whose Makefiles are not in
# this tree. The wiring check reads DEPENDS and the init script installed
# under /etc/init.d. A new CONFIG_PACKAGE line for a feed package fails that
# check until a block is added here.
#
# Kernel modules named with +kmod- have to be selected in diffconfig too.
# The public kmod feed is built for another kernel, so a missing module is
# not something opkg can fetch later. Init scripts are classified in
# milkflint/boot-policy.txt.

define Package/luci
  DEPENDS:=+luci-light +luci-app-package-manager
endef

define Package/luci-ssl
  DEPENDS:=+luci-light +libustream-mbedtls +px5g-mbedtls +luci-app-package-manager
endef

define Package/luci-theme-footstrap
  DEPENDS:=+luci-base
endef

define Package/luci-app-ddns
  DEPENDS:=+luci-base +ddns-scripts +ucode-mod-math
endef

define Package/luci-proto-wireguard
  DEPENDS:=+wireguard-tools +ucode +luci-lib-uqr +resolveip
endef

define Package/luci-app-burrow
  DEPENDS:=+luci-base +burrow
endef

define Package/curl
  DEPENDS:=+libcurl
endef

# GeoLite2 Country CSV is a zip. The feed package has no init script.
define Package/unzip
  DEPENDS:=
endef

# awg and netifd's protocol "amneziawg", for Send Through a VPN. No init script.
define Package/amneziawg-tools
  DEPENDS:=+kmod-amneziawg
endef

define Package/tailscale
  DEPENDS:=+ca-bundle +kmod-tun
endef

define Package/tailscale/install
	$(INSTALL_BIN) ./files/tailscale.init $(1)/etc/init.d/tailscale
endef

define Package/sqm-scripts
  DEPENDS:=+tc +ip +kmod-sched-cake +kmod-ifb +nftables
endef

# Upstream installs the init script from its OpenWrt platform files.
define Package/sqm-scripts/install
	$(INSTALL_BIN) ./platform/openwrt/sqm.init $(1)/etc/init.d/sqm
endef

define Package/ddns-scripts
  DEPENDS:=+ddns-scripts-services +resolveip +ip
endef

define Package/ddns-scripts/install
	$(INSTALL_BIN) ./files/etc/init.d/ddns $(1)/etc/init.d/ddns
endef

define Package/ddns-scripts-cloudflare
  DEPENDS:=+ddns-scripts +curl
endef

define Package/mwan3
  DEPENDS:=+ip +ipset +iptables +iptables-mod-conntrack-extra +iptables-mod-ipopt +rpcd-mod-ucode +jshn
endef

define Package/mwan3/install
	$(INSTALL_BIN) ./files/etc/init.d/mwan3 $(1)/etc/init.d/mwan3
endef

define Package/usteer
  DEPENDS:=+libubox +libubus +libblobmsg-json +libnl-tiny
endef

define Package/usteer/install
	$(INSTALL_BIN) ./files/etc/init.d/usteer $(1)/etc/init.d/usteer
endef

define Package/mesh11sd
  DEPENDS:=
endef

define Package/mesh11sd/install
	$(INSTALL_BIN) ./files/etc/init.d/mesh11sd $(1)/etc/init.d/mesh11sd
endef

define Package/glinet-panel-ui
  DEPENDS:=+ucode-mod-lvgl +ucode +ucode-mod-ubus +ucode-mod-uloop +ucode-mod-uci +ucode-mod-fs +ucode-mod-math +ucode-mod-nl80211
endef

define Package/glinet-panel-ui/install
	$(INSTALL_BIN) ./files/etc/init.d/glinet-panel-ui $(1)/etc/init.d/glinet-panel-ui
endef

# The Connected devices panel page loads only while ubus has dhcpsnoop.
# Its own ifb is not the Smart Queue ifb. Devices stay commented out, so it
# publishes the object and reads DHCP leases without attaching tc filters.
define Package/udhcpsnoop
  DEPENDS:=+libubox +libubus +kmod-ifb +tc
endef

define Package/udhcpsnoop/install
	$(INSTALL_BIN) ./files/dhcpsnoop.init $(1)/etc/init.d/dhcpsnoop
endef

define Package/samba4-server
  DEPENDS:=+samba4-libs
endef

define Package/samba4-server/install
	$(INSTALL_BIN) ./files/samba.init $(1)/etc/init.d/samba4
endef

define Package/wsdd2
  DEPENDS:=
endef

define Package/wsdd2/install
	$(INSTALL_BIN) ./files/wsdd2.init $(1)/etc/init.d/wsdd2
endef

define Package/nfs-kernel-server
  DEPENDS:=+libblkid +libuuid +libtirpc +libsqlite3 +libxml2 +libnl +kmod-fs-nfsd +kmod-fs-nfs +rpcbind +libevent2-core +libreadline
endef

define Package/nfs-kernel-server/install
	$(INSTALL_BIN) ./files/nfsd.v3.init $(1)/etc/init.d/nfsd
endef

define Package/burrow
  DEPENDS:=+ca-bundle +curl +ip +kmod-wireguard +openssl-util +rpcd +rpcd-mod-ucode +ucode +ucode-mod-fs +ucode-mod-math +ucode-mod-ubus +ucode-mod-uci +ucode-mod-uloop +wireguard-tools
endef

define Package/burrow/install
	$(INSTALL_BIN) ./files/etc/init.d/burrow $(1)/etc/init.d/burrow
	$(INSTALL_BIN) ./files/etc/init.d/burrow-tunnel $(1)/etc/init.d/burrow-tunnel
endef

define Package/burrow-proton
  DEPENDS:=+burrow
endef

define Package/burrow-nord
  DEPENDS:=+burrow
endef

define Package/burrow-mullvad
  DEPENDS:=+burrow
endef

define Package/burrow-wireguard
  DEPENDS:=+burrow
endef

define Package/burrow-airvpn
  DEPENDS:=+burrow
endef

# Firewall log. The pinned logviewer feed ships both packages. libmaxminddb
# has no init script. The watch and the tmpfs collector stay off until the
# Firewall Log page turns them on.
define Package/libmaxminddb
  DEPENDS:=
endef

define Package/luci-app-log-viewer
  DEPENDS:=+luci-base +logd +ucode +ucode-mod-fs +jsonfilter +libmaxminddb +firewall4
endef

define Package/luci-app-log-viewer/install
	$(INSTALL_BIN) ./root/etc/init.d/infra-port-watch $(1)/etc/init.d/infra-port-watch
	$(INSTALL_BIN) ./root/etc/init.d/log-viewer-history $(1)/etc/init.d/log-viewer-history
endef

# USB format: exFAT for disks that also plug into a PC. No init script.
define Package/exfat-mkfs
  DEPENDS:=+libblkid
endef

# DLNA for TVs. The daemon stays off until USB sharing turns it on.
define Package/minidlna
  DEPENDS:=+libpthread +libexif +libjpeg +libsqlite3 +libffmpeg +libid3tag +libflac +libvorbis
endef

define Package/minidlna/install
	$(INSTALL_BIN) ./files/minidlna.init $(1)/etc/init.d/minidlna
endef
