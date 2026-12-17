# MilkFlint4 2.2.3

MilkFlint4 2.2.3 stops `apk` on a Burrow index OpenWrt does not publish, removes the LuCI theme page that crashed, and lets a Burrow tunnel connect so it can register a key. Keep settings from 2.0.0 through 2.2.2.

## Packages

- **`apk` no longer stops on Burrow.** The image listed Burrow as an OpenWrt snapshot feed. That address returns 404, and `apk` then refuses every command unless `--force-missing-repositories` is added. Burrow is already compiled into this image. The feed stays available while the image is built and is commented out of `/etc/apk/repositories.d/distfeeds.list`. There is no Burrow index on the OpenWrt download server to add back.
- **The snapshot signing key stays selected.** Official snapshot indexes are signed by `openwrt-snapshots.pem`, and 2.2.2 already included that file. This release selects `openwrt-keyring` in the image config so a later change cannot drop it. The 404 was the failure that made `apk` ask for `--force-missing-repositories`. An index that is actually unsigned still needs `--allow-untrusted`.

## LuCI

- **The Footstrap theme page is gone.** System → Footstrap called `prefs.listAxis`, which this theme does not provide, so the page died on open. MilkFlint's look is Monokai milk. The menu entry is removed. An old bookmark shows that note and does not offer theme controls.

## Burrow

- **Proton sign-in sends the current client version.** Login reported Proton's "Incorrect login credentials" (code 8002, HTTP 422) on 2.2.2. The same account could sign in on 2.1.5. The package still told Proton it was `linux-vpn-gui@6.3.0`. Proton's API library is `7.0.0`. The stamp is updated. A wrong password, or a human check Proton now requires, is unchanged by this stamp.
- **Connect registers a key.** After sign-in the tunnel stayed on Needs setup, because Connect was disabled until a WireGuard key already existed. Connecting is what registers that key. Sign in on the account, then connect. The page says so when the tunnel has no key yet.

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
