# MilkFlint4 2.2.7

- Moving the internet port carries over MAC, MTU, and Smart Queue
- Home and mode switching follow the live internet port
- Fixed empty Home layout replies
- Fixed Wi-Fi driver switch label clicks

Coming from 2.0.0 through 2.2.6, keep your settings.

The Ethernet driver, the two switches, Wireless Ethernet Dispatch, and the Wi-Fi driver are the same ones as 2.2.6.

## Moving the internet port

When you move the internet role to another Flint 4 port on the Internet page:

- A custom MAC or MTU moves to the new internet device and is cleared from the old LAN port
- On a port with no custom MAC saved, the old port's live hardware MAC is kept as an override so the provider keeps seeing the same address
- A provider VLAN keeps the MAC on the VLAN device
- Smart Queue follows the new internet port automatically (unless it is on PPPoE or another interface)
- The Internet page refreshes connection state right after saving
- Home's port list and AP/router mode switching now read the live `wan.device` instead of the factory `board.json` role

## UI fixes

- `homeReply` accepts an empty `{}` reply when no Home layout has been saved yet
- Wi-Fi driver band headings no longer collide with switch IDs, so clicking a switch label toggles the switch
- Internet Ports copy uses consistent **Port** / **Name** wording

## On the router

- A wired device and a phone both show online.
- The WAN link is up.
- Settings from the previous version are still there.
