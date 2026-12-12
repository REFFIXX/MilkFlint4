# MilkFlint4 2.1.1

MilkFlint4 2.1.1 is a page-load fix on the same image as 2.1.0. Keep settings from 2.0.0 or 2.1.0.

## Fixes

- **Performance tuning.** `milkflint.tuning.status` crashed (`unknownError`) because the script called `readfile()` and `lsdir()` without importing them. The page opens again. Flow offload, packet steering, and the CPU governor are unchanged.
- **USB sharing.** The same missing import crashed `milkflint.usb.status` while listing disks. The page opens again. Sharing stays off until you turn it on.

## Checked

Every MilkFlint page calls a ubus method that exists in its rpcd script, and that method is in an ACL the admin session is granted. ACCESS Luci is unchanged: off until you turn it on, then `/cgi-bin/luci/` is served by `uhttpd-mod-ucode` at `/usr/share/ucode/luci/uhttpd.uc`. Turning it off removes that prefix and the redirect CGI is back.

## Unchanged from 2.1.0

AdGuard Home v1.0.2, Burrow VPN v0.3.1, the `ap-mld` ethtool guard, US 6 GHz at 12 dBm LPI, Smart Queue installed and off, and the front-panel stack (`glinet-panel-ui`).
