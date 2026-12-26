# MilkFlint4 3.2.8

OpenWrt `main` · kernel **6.18.68** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

**In short**

- **You choose when the fan starts.**
- **An icon for each device.**
- **iPerf3** in Network Diagnostics, for speed tests at home.
- **Content Filtering** blocks the apps that you choose, and says so when it cannot.
- **Main Network** can use a DNS server on another VLAN.
- **Home** shows the right name for each Wi-Fi temperature.
- A Time Machine backup no longer fills the system log.

## New

### Fan

- **Performance Tuning** has a **Fan** card. It shows the speed of the fan now.
- Choose **Quiet**, which is how it was, **Cooler**, or **Coolest**, or set your own temperatures for low, medium, and high speed.
- The fan can start earlier than normal, never later. The router still switches itself off when it is much too hot.

### Icons for devices

- Open a device in **All Devices**, choose **Name and address**, and pick an icon: phone, TV, printer, camera, and 19 more.

### A clearer Burrow VPN page

- Your tunnels come first, each on a card of its own. The colour shows its state: green is connected, amber needs attention.
- The settings of a tunnel are folded, and in groups: networks, server, protection, and server rotation.

### iPerf3

- **Network Diagnostics** has an **iPerf3** tab. Install it with one click, turn it on, and measure the speed between a device at home and the router.
- It is off until you turn it on, and off again after a restart. The internet and your guests cannot reach it.

## Fixed

- **Content Filtering did not block most apps.** You could block **Social media**, the page said that it was applied, and TikTok still opened. Only **Chat & messaging** worked. The cause was a few app names that AdGuard Home does not know. Now all seven categories work, also the ones that you saved before.
- After a save, **Content Filtering** waits for AdGuard Home. If it does not accept your settings, the page tells you.
- Some apps are no longer in the categories, because AdGuard Home has no name for them: Threads, Bumble, Hinge, bet365, and others. You can still block them as a site.
- **VLANs & Ports: Main Network has DNS servers too.** The other networks had this field, and the main network had it only on the **DNS** page. A server on another VLAN works: the router opens only port 53 of that server.
- **VLANs & Ports** no longer shows `br-guest` and `br-guest2` as the name of your guest and IoT networks. **Interfaces & Devices** shows your own name next to them. In LuCI they keep their internal names, because the firewall and Wi-Fi settings refer to them.
- **Home** and **System Overview** called all three Wi-Fi temperatures "2.4 GHz". Now they say 2.4, 5, and 6 GHz. The three radios are close together, so their temperatures are often the same.
- A Time Machine backup wrote the same harmless Samba message to the system log about 50 times each minute, so other messages were lost. A harmless message about USB disks is gone too.

## Safer releases

- New tests send real packets through the firewall, Device Control, and the VPN, with the code of the pages.
- A release now also waits for these tests, and for the tests of the router's own services.

## Thank you

- **[oztech74l](https://forum.gl-inet.com/u/oztech74l)** on the GL.iNet forum, for epic feedback. The Wi-Fi temperatures, the DNS servers of Main Network, the names of the guest and IoT networks, and the iPerf3 tab all come from those posts.
- **simonsolts**, for the Content Filtering and log fixes and the packet tests.
- **Format88**, for the ideas of the fan control and the icons.

## Upgrade

- Keep settings from 2.0.0 up to 3.2.7. From stock, official OpenWrt, or 1.x, leave Keep settings off.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
