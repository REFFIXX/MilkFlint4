// Run this against an isolated lab with both clients online. The same fw4
// rule must affect the same packets on both guest implementations.
import assert from 'node:assert/strict';
import type { Router } from './router.ts';

export async function runPackets(router: Router): Promise<void> {
  const check = async (command: string): Promise<void> => {
    const result = await router.exec(command);
    if (result.code !== 0) throw new Error(`Guest failed (${result.code}): ${command}\n${result.stderr} ${result.stdout}`);
  };
  const wan = router.backend === 'vm' ? '203.0.113.1' : '203.0.113.2';
  const baseline = async (): Promise<void> => {
    assert.equal(await router.addressOf('phone'), wan, 'phone reaches the ISP through NAT');
    assert.equal(await router.addressOf('laptop'), wan, 'laptop reaches the ISP through NAT');
  };
  await baseline();
  const section = 'firewall.milkflint_lab_phone';
  await check(`changes=$(uci changes firewall) && [ -z "$changes" ] && ! uci -q get ${section}`);
  try {
    await check(`set -e
uci set ${section}=rule
uci set ${section}.src=lan
uci set ${section}.dest=wan
uci set ${section}.proto=tcp
uci set ${section}.dest_port=80
uci set ${section}.src_mac=${router.mac.phone}
uci set ${section}.target=REJECT
uci commit firewall
/etc/init.d/firewall reload`);
    assert.equal(await router.online('phone'), false, 'phone blocked');
    assert.equal(await router.addressOf('laptop'), wan, 'laptop still online');
  } finally {
    await check(`uci delete ${section} && uci commit firewall && /etc/init.d/firewall reload`);
  }
  await baseline();
}
