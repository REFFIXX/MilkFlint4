// On an isolated lab with both clients online, identical fw4 rules must
// affect the same packets on both guest implementations.
import assert from 'node:assert/strict';
import type { Router } from './router.ts';

async function check(router: Router, command: string): Promise<void> {
  const result = await router.exec(command);
  if (result.code !== 0) throw new Error(`Guest failed (${result.code}): ${command}\n${result.stderr} ${result.stdout}`);
}

// One temporary section at a time. Refuse to commit pending changes in an
// interactive lab, or overwrite a pre-existing section.
async function withFirewall(
  router: Router,
  kind: 'rule' | 'redirect',
  values: Record<string, string>,
  test: (enable: (on: boolean) => Promise<void>) => Promise<void>,
): Promise<void> {
  const section = 'firewall.milkflint_lab';
  const apply = (change: string): Promise<void> =>
    check(router, `set -e\n${change}\nuci commit firewall\n/etc/init.d/firewall reload`);
  await check(router, `changes=$(uci changes firewall) && [ -z "$changes" ] && ! uci -q get ${section}`);
  try {
    const options = Object.entries(values).map(([key, value]) => `uci set ${section}.${key}=${value}`);
    await apply([`uci set ${section}=${kind}`, ...options].join('\n'));
    await test((on) => apply(`uci set ${section}.enabled=${on ? 1 : 0}`));
  } finally {
    await apply(`uci delete ${section}`);
  }
}

async function forwarding(router: Router, wan: string): Promise<void> {
  const vm = router.backend === 'vm';
  const phone = vm ? 'home' : 'phone';
  const ip = vm ? '192.168.1.50' : '192.168.1.101';
  const isp = vm ? 'isp' : 'internet';
  const fetch = vm ? 'curl -fsS -m 3' : 'uclient-fetch -q -T 2 -O -';
  const open = async (port: number, expected: boolean): Promise<void> => {
    const command = `ip netns exec ${isp} ${fetch} http://${wan}:${port}/`;
    const result = await router.exec(command);
    if (!expected) {
      assert.ok(
        vm ? [7, 28].includes(result.code) : result.code === 4,
        `expected ${port} closed: ${result.code} ${result.stderr} ${result.stdout}`,
      );
      // A blocked connection only counts with a working ISP route and LAN server.
      await check(
        router,
        `ip -n ${isp} route get ${wan} >/dev/null && ip netns exec laptop ${fetch} http://${ip}:18080/ | grep -qx milkflint-phone`,
      );
    } else {
      assert.equal(result.code, 0, `${command}: ${result.stderr}`);
      assert.equal(result.stdout.trim(), 'milkflint-phone');
    }
  };
  const root = '/tmp/milkflint-lab-web';
  await check(router, `mkdir ${root}`);
  try {
    await check(
      router,
      `echo milkflint-phone >${root}/index.html
ip netns exec ${phone} uhttpd -f -h ${root} -p 18080 </dev/null >/dev/null 2>&1 &
echo $! >${root}/pid`,
    );
    await open(18081, false);
    await withFirewall(
      router,
      'redirect',
      {
        src: 'wan',
        dest: 'lan',
        src_dport: '18081',
        dest_ip: ip,
        dest_port: '18080',
        proto: 'tcp',
        target: 'DNAT',
      },
      async (enable) => {
        await open(18081, true);
        await open(18082, false);
        await enable(false);
        await open(18081, false);
        await enable(true);
        await open(18081, true);
      },
    );
    await open(18081, false);
  } finally {
    await check(
      router,
      `pid=$(cat ${root}/pid)
if tr '\\0' '\\n' <"/proc/$pid/cmdline" | grep -qxF '${root}'; then kill "$pid"; fi
rm -f ${root}/pid ${root}/index.html
rmdir ${root}`,
    );
  }
}

export async function runPackets(router: Router): Promise<void> {
  const wan = router.backend === 'vm' ? '203.0.113.1' : '203.0.113.2';
  const baseline = async (): Promise<void> => {
    assert.equal(await router.addressOf('phone'), wan, 'phone reaches the ISP through NAT');
    assert.equal(await router.addressOf('laptop'), wan, 'laptop reaches the ISP through NAT');
  };
  await baseline();
  await withFirewall(
    router,
    'rule',
    {
      src: 'lan',
      dest: 'wan',
      proto: 'tcp',
      dest_port: '80',
      src_mac: router.mac.phone,
      target: 'REJECT',
    },
    async () => {
      assert.equal(await router.online('phone'), false, 'phone blocked');
      assert.equal(await router.addressOf('laptop'), wan, 'laptop still online');
    },
  );
  await baseline();
  await forwarding(router, wan);
}
