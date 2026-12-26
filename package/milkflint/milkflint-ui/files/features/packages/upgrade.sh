# Read by sysupgrade. The names of the packages someone added go along with the
# settings, for an upgrade and in every backup. See packages-keep.uc.
milkflint_keep_packages() {
	rm -f /etc/milkflint/packages-added
	[ "$(uci -q get milkflint.packages.restore)" != 0 ] || return 0
	[ -d /etc/milkflint ] || mkdir -m 700 /etc/milkflint
	ucode -e 'import { keep } from "/usr/libexec/milkflint/packages-keep.uc";
		for (let file in keep()) print(file, "\n");' >> "$1" 2>/dev/null
	return 0
}
sysupgrade_init_conffiles="$sysupgrade_init_conffiles milkflint_keep_packages"
