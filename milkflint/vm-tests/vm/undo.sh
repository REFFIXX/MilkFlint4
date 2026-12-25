# The automatic undo: a change that locks everybody out goes back by itself.
feature=undo
rpc milkflint.undo arm '{"configs":["network"],"seconds":30}' @.armed
uci set network.lan.ipaddr='172.31.7.1/24'
uci commit network
/etc/init.d/network reload
want "the change is in force" 'ip -4 addr show br-lan | grep -q 172.31.7.1' 20
want "and it goes back by itself" 'ip -4 addr show br-lan | grep -q "192.168.1.1/"' 60
want "the page can say so" '[ "$(rpc milkflint.undo status "@.undone.configs[0]")" = network ]'
rpc milkflint.undo seen @.ok
rpc milkflint.undo arm '{"configs":["system"],"seconds":30}' @.armed
rpc milkflint.undo confirm @.in_time
never "a confirmed change has no copy left" '[ -e /etc/milkflint/undo ]'
# ../run.py pulls the plug after this, and features/basics.sh looks for it
rpc milkflint.undo arm '{"configs":["network"],"seconds":1200}' @.armed
uci set network.vmundo=interface
uci commit network
want "a change waits for the power cut" '[ "$(rpc milkflint.undo status @.left)" -gt 60 ]' 5
