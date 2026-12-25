# MilkFlint4 3.2.7

OpenWrt `main` · kernel **6.18.68** · GL.iNet GL-BE14000 (Flint 4) only · **Monokai milk** theme.

**In short**

- **Undo by itself**: a change that locks you out goes back after a minute.
- **A page for each device**: its data, blocked sites, VPN, pause, and a new **speed limit**.
- **Alerts on your phone**: a new device, internet down, an attack blocked, new firmware.
- **Weekly Report**: data used, outages, blocked threats, and Wi-Fi health.
- **Smart Queue measures your line** and suggests the limits.

## Highlights

### Undo by itself

- Before a change to the network, Wi-Fi, or firewall, the router keeps a copy of your settings. If your browser cannot reach the router after the change, the old settings come back.
- That takes 60 seconds. Changes to Wi-Fi, HTTPS, or the router's address get longer, because a device needs time to connect again.
- The page counts down while it waits, and tells you when something was undone.

### A page for each device

- Click a device in **All Devices**. One page shows if it is online, the data it used, and the sites that were blocked for it.
- **Speed limit**: the most that one device gets from the internet, down and up. Copying between devices at home is not limited.
- Pause its internet for an hour or until you resume it, and switch the VPN on or off for only this device.
- While a device has a speed limit, hardware flow offload is off. It comes back when the last limit is gone.

### Alerts on your phone

- In **Notifications**: a new device, the internet was down, an attack was blocked, new MilkFlint firmware, and the weekly report. Each has its own switch.
- A new device is reported once. Before, each connect of a known device sent a message too.
- A message that cannot leave because the internet is down waits, and arrives when the line is back.
- **A network interface goes down** is off for a new setup. It is meant for finding a fault.

### Weekly Report

- A new page under **Devices**: this week so far, and the last 12 weeks.
- Data used by each device, internet outages with their times, blocked threats, new devices, and the devices with weak Wi-Fi.
- The report stays on the router. It is on from the start, and you can turn it off or delete it.

### Smart Queue measures your line

- Press **Measure** in **Smart Queue**. The router fills the line for about 25 seconds, and shows the speeds and how much slower everything gets.
- It suggests limits, and tells you if you can leave Smart Queue off. Nothing changes before you save.

## Fixed

- **Send Through a VPN with Kill switch off: devices could go around a VPN that worked.** When nobody used the VPN for about three minutes, the router took it for dead, and nothing woke it again. Now the router asks the server first, and devices go out directly only when it does not answer. With **Kill switch** on, nothing went around the VPN.

## Safer releases

- Before a release, a test turns the features on in a virtual machine, restarts it, cuts its power, and upgrades it from the last release with the settings kept. A release waits for that test.
- The build stops when a package is missing from the image.

## Upgrade

- Keep settings from 2.0.0 up to 3.2.6. From stock, official OpenWrt, or 1.x, leave Keep settings off.

## On-router checks

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
