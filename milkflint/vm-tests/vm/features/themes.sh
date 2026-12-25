on() { rpc milkflint.themes set '{"theme":"custom-vm","custom":[{"id":"custom-vm","name":"VM","base":"monokai-milk","colors":{"dark":{"accent":"#112233"}}}]}' @.saved; }
check() {
	want "the theme is kept" '[ "$(rpc milkflint.themes get @.theme)" = custom-vm ]' 10
	want "with its colours" '[ "$(rpc milkflint.themes get "@.custom[0].colors.dark.accent")" = "#112233" ]' 10
}
