# Stands in for OpenWrt's include/package.mk, which needs the whole build system. network-boot.sh
# uses it to install milkflint-ui in $(ROOT) with the real steps: the package's own Makefile says
# what goes where, and prepare_rootfs of the image build runs its postinst and enables the services.

include $(TOPDIR)/include/rootfs.mk

# The third argument of prepare_rootfs. check-milkflint.py checks that the image build has the same.
OFF:=$(shell awk '$$2 == "off" { print $$1 }' $(TOPDIR)/milkflint/boot-policy.txt)

define BuildPackage
$(call shexport,Package/$(1)/postinst)
install:
	$(call Package/$(1)/install,$(ROOT))
	echo "$$$$$(call shvar,Package/$(1)/postinst)" >$(ROOT)/lib/apk/db/$(1).post-install
	$$(call prepare_rootfs,$(ROOT),,$(OFF))
endef
