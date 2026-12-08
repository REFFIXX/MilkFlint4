# MilkFlint4 1.11.0

MilkFlint4 **1.11.0** focuses on reliable startup, persistent service history, and a smoother native **Monokai dark** interface for the GL.iNet GL-BE14000 (Flint 4).

## Fixes and improvements

- **Faster 5 GHz startup:** Automatic channel selection excludes DFS channels by default, avoiding a long channel availability check before Wi-Fi starts. A manually selected DFS channel still follows the required regulatory check; the user can opt automatic selection back into DFS channels in **Networks & radios**.
- **AdGuard Home history survives reboot:** Upgrades migrate MilkFlint's legacy `/tmp/adguardhome` work directory and file-backed query log to persistent `/srv/adguardhome` storage. Existing custom work directories and query-log paths are preserved.
- **Stable router clock:** The time page now anchors display updates to one router epoch sample and formats it in the configured IANA time zone, avoiding wobble caused by subtracting independently rounded status replies.
- **Mesh daemon is quiet until configured:** `mesh11sd` is disabled on fresh installs. Upgrades disable it only when its old configuration enables the daemon without auto-configuration or a mesh interface.
- **Front-panel LCD initialization:** Corrects the GL-BE14000 panel reset GPIO polarity to match the upstream board description.
- **Clearer reboot control:** The sidebar reboot action uses a reload-style icon.
- **Dashboard layout:** Tightens the scheduled-tasks widget spacing to prevent overflow at compact sizes.
- **More reliable page audit:** The all-pages browser check waits for DOM content instead of network idle, so the router UI's live polling does not stall navigation checks.

## OpenWrt and wireless source status

- The pinned mt76 source is unchanged in this release. Upstream has newer MT7996 work, but current reports include WED-related MT7988/MT7992 failures and duplicate Wi-Fi UDP traffic; this release avoids an untested bulk driver update.
- The panel reset change follows the GL-BE14000 DTS currently in OpenWrt mainline. The separate upstream `glinet-panel-ui` stack is not substituted for MilkFlint's own LCD controls.

## Upgrade files

- **Keep settings (Sysupgrade):** `milkflint4-1.11.0-*-glinet_gl-be14000-squashfs-sysupgrade.bin`
- **Fresh install (Factory):** `milkflint4-1.11.0-*-glinet_gl-be14000-squashfs-factory.bin`

Verify the published SHA-256 checksum for your chosen file before flashing.
