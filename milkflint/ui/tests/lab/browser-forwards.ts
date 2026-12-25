// Use the VM's two independent clients. The home server returns the address
// of its caller, so an answer from the router itself cannot satisfy the test.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import type { Page } from 'playwright';
import { waitForConfirmation } from './browser-undo.ts';
import type { Router } from './router.ts';

const name = 'Lab web server';
const home = '192.168.1.50';
const root = '/tmp/lab-forward';

async function check(router: Router, command: string): Promise<string> {
  const result = await router.exec(command);
  if (result.code !== 0) throw new Error(`Forward fixture failed: ${result.stderr}`);
  return result.stdout.trim();
}

async function probe(router: Router, open: boolean, port = 8443): Promise<void> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const result = await router.exec(`ip netns exec isp curl -fsS -m 3 http://203.0.113.1:${port}/cgi-bin/ip`);
    if (result.code === 0) assert.equal(result.stdout.trim(), '203.0.113.2', 'Unexpected server or source address');
    else assert.ok([7, 28].includes(result.code), `Invalid WAN probe: ${result.stderr}`);
    if ((result.code === 0) === open) break;
    if (Date.now() > deadline) throw new Error(`Expected WAN port ${port} ${open ? 'open' : 'closed'}`);
    await delay(250);
  }
  if (!open) {
    // A broken LAN server or ISP route must not count as a successful block.
    assert.equal(
      await check(
        router,
        `ip -n isp route get 203.0.113.1 >/dev/null && ip netns exec laptop curl -fsS -m 3 http://${home}:8443/cgi-bin/ip`,
      ),
      '192.168.1.51',
    );
  }
}

async function openPort(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open a port' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Open a port' });
  await sheet.getByRole('button', { name: 'Type an address instead' }).click();
  await sheet.getByLabel('Device', { exact: true }).fill(home);
  const reserve = sheet.getByRole('switch', { name: /^Keep 192\.168\.1\.50 for/ });
  if (await reserve.isVisible()) await reserve.click();
  await sheet.getByLabel('Name', { exact: true }).fill(name);
  await sheet.getByRole('combobox', { name: 'Protocol' }).click();
  await page.getByRole('option', { name: 'TCP', exact: true }).click();
  await sheet.getByLabel('Internet port').fill('8443');
  await sheet.getByLabel('Device port').fill('8443');
  await sheet.getByRole('button', { name: 'Open the port' }).click();
}

export async function testForwards(page: Page, router: Router): Promise<void> {
  assert.equal(router.backend, 'vm');
  await waitForConfirmation(router);
  await check(
    router,
    `changes=$(uci changes firewall) && [ -z "$changes" ] && ! uci show firewall | grep -Eq "src_dport='8443'|name='${name}'" && mkdir ${root}`,
  );
  try {
    await check(
      router,
      `mkdir ${root}/cgi-bin && cp /tmp/isp/cgi-bin/ip ${root}/cgi-bin/ip || exit 1
ip netns exec home uhttpd -f -h ${root} -p ${home}:8443 -x /cgi-bin </dev/null >/dev/null 2>&1 &
echo $! >${root}/pid`,
    );
    await probe(router, false);
    await openPort(page);
    const toggle = page.getByRole('switch', { name: `${name} on` });
    await toggle.waitFor();
    await probe(router, true);
    await probe(router, false, 8444);
    for (const active of [false, true]) {
      await toggle.click();
      await page.getByRole('switch', { name: `${name} on`, checked: active }).waitFor();
      await probe(router, active);
    }
    await page.getByRole('button', { name: `Edit ${name}` }).click();
    await page.getByRole('dialog', { name }).getByRole('button', { name: 'Delete' }).click();
    await page
      .getByRole('dialog', { name: `Delete ${name}?` })
      .getByRole('button', { name: 'Delete' })
      .click();
    await toggle.waitFor({ state: 'hidden' });
    await probe(router, false);
    await waitForConfirmation(router);
    assert.equal(await check(router, `uci show firewall | grep -c "name='${name}'" || true`), '0');
  } finally {
    await check(
      router,
      `pid=$(cat ${root}/pid)
if tr '\\0' '\\n' <"/proc/$pid/cmdline" | grep -qxF '${root}'; then kill "$pid"; fi
rm -f ${root}/pid ${root}/cgi-bin/ip
rmdir ${root}/cgi-bin ${root}`,
    );
  }
}
