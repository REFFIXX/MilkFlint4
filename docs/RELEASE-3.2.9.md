# MilkFlint4 3.2.9

OpenWrt `main` · kernel **6.18.68** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

The Wi-Fi release: mesh and roaming that work by themselves, and a calmer look for the whole UI.

**In short**

- **Mesh works**, with or without a cable, and a **live map** shows your routers.
- **Wi-Fi Roaming** moves a phone with a weak signal, and the phone stays online.
- **A calmer UI**: names and controls first, explanations behind a small **?**.
- **Packages** that you installed come back after an upgrade.
- **Languages** for LuCI and for the front panel.

## New

### A live map of your network

- **Mesh** starts with **Your network**: your main router in the middle, and each access point around it. A solid line is a cable, a dotted line is Wi-Fi.
- The colour and the ring show how strong each link is. The light on a line moves faster when there is more traffic.
- Click a router for its address, signal, speed, and devices.
- To see access points on a cable too, turn on **Wi-Fi Roaming** on both routers.

### A calmer UI

- Pages show the settings, and not a wall of text. Press the **?** next to a name for what it does, what we recommend, and the UCI option.
- **Wi-Fi Driver** is new from the ground up: each setting once, with your bands side by side.
- **Networks & Radios**, **Mesh**, **banIP**, and **AdGuard Home** keep the settings that you rarely need folded away. If one of them is not as usual, the fold says so.
- **Live Traffic** and the mesh map have one look, with thin lines and soft lights.

### Packages come back after an upgrade

- The router remembers the packages that you installed, with their sources. After an upgrade with **Keep settings**, it installs them again when it is online, and tells you if one did not work.
- This starts with 3.2.9. When you upgrade **to** 3.2.9, install your packages one more time. From the next upgrade on, they come back by themselves.
- A backup file has the list too.

### Languages

- **LuCI Access** has a language picker for LuCI. The router gets the texts from OpenWrt.
- **LCD Setup** has a language for the weather and the date on the front panel: English and 18 more, also with Cyrillic letters.
- The pages of MilkFlint4 itself are in English for now.

## Fixed

### Mesh

- **Mesh without Auto-config** started again and again and never came up. Now it runs.
- About 1 in 16 access points never found the main router, because of a zero in its address.
- Devices behind a wireless access point get their address from the main router. Before, the main router could stop giving out addresses when an access point joined.

### Roaming

- **Devices with a weak signal were never moved**, because the limits for it were off. Now they are on. If you set your own values, they stay.
- A device that the router asked to move could lose its connection, because its keys were deleted. Now it keeps them and moves without a break.

### Wi-Fi Health and Nearby Networks

- A fast roam counts as one roam, and a phone that sleeps is not a weak one.
- **Nearby Networks** suggests only channels that your country allows, and knows 40 MHz on 2.4 GHz. It no longer waits for a scan that has ended.

## Thank you

- **Format88**, for asking for the packages and the languages.

## Upgrade

- Keep settings from 2.0.0 up to 3.2.8. From stock, official OpenWrt, or 1.x, leave Keep settings off.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
