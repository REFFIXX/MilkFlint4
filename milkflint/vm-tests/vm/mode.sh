# To access point mode and back, with every feature on. The LAN keeps its
# address, so that ../run.py still reaches the router.
feature=mode
switched() { [ "$(rpc milkflint.mode status @.switching)" = false ] && [ "$(rpc milkflint.mode status @.mode)" = "$1" ]; }
rpc milkflint.mode switch '{"mode":"ap","proto":"static","ipaddr":"192.168.1.1","netmask":"255.255.255.0","gateway":"192.168.1.2","dns":["192.168.1.2"],"bridge_offload":false}' @
want "it is an access point" 'switched ap' 180
want "that gives no addresses" '[ "$(uci -q get dhcp.lan.ignore)" = 1 ]' 10
never "without Smart Queue" 'tc qdisc show | grep -q "^qdisc cake"'
rpc milkflint.mode switch '{"mode":"router"}' @
want "it is a router again" 'switched router' 120
