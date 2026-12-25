on() { rpc milkflint.tailscale set_enabled '{"enabled":true}' @.state; }
check() {
	want "it starts with the router" 'enabled tailscale'
	want "it runs" 'running tailscaled'
}
