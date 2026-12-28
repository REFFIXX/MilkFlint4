// Opens every page of MilkUI in a browser, and saves on some: node pages.mjs WEB-PORT SLOWNESS
// KIND (run.py). With SHOTS=FOLDER it keeps a picture of each page.
import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const { chromium } = createRequire(`${root}/milkflint/ui/package.json`)('playwright');
const [port, slowness, kind] = process.argv.slice(2);
const slow = Number(slowness);
const base = `http://127.0.0.1:${port}/milkui/`;
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

let failed = 0;
const check = (what, good, more = '') => {
  console.log(`${good ? 'ok' : 'not ok'} - ${what}${!good && more ? `\n    ${more}` : ''}`);
  if (!good) failed++;
};
const sh = (command) =>
  execSync(`${process.env.SSH} "${command.replaceAll('"', '\\"').replaceAll('$', '\\$')}"`, { encoding: 'utf8' }).trim();
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const until = async (f) => {
  for (let i = 0; i < 30 * slow; i++) {
    try {
      if (f()) return true;
    } catch {
      // the network of the router restarts
    }
    await wait(1000);
  }
  return false;
};

const features = resolve(root, 'milkflint/ui/src/features');
const ids = readdirSync(features, { withFileTypes: true }).flatMap((d) => {
  if (!d.isDirectory()) return [];
  try {
    const id = /\bid: '([^']+)'/.exec(readFileSync(`${features}/${d.name}/feature.ts`, 'utf8'))?.[1];
    return id === undefined ? [] : [id];
  } catch {
    return [];
  }
});

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1300, height: 1000 },
  colorScheme: 'dark',
});
context.setDefaultTimeout(25000 * slow);
const page = await context.newPage();
// while the web server starts again, Chrome's own error page is there for a moment, and has no storage
let reloading = false;
page.on('pageerror', (e) => {
  if (!(reloading && /'localStorage'.*Access is denied/.test(e.message))) check('no exception', false, e.message);
});
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForURL(/\/milkui\//);
await page.locator('input[type=password]').first().fill(process.env.PASSWORD);
await page.keyboard.press('Enter');
await page.getByRole('heading', { name: 'Home' }).first().waitFor();
const session = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage } }));
await context.addInitScript((j) => {
  const v = JSON.parse(j);
  for (const k in v.l) localStorage[k] ??= v.l[k];
  for (const k in v.s) sessionStorage[k] ??= v.s[k];
}, session);

const menu = (await page.locator('nav').first().innerText()).replace(/\s+/g, ' ');
check('the menu has no display page', !/LCD/.test(menu), menu);

const queue = [...ids];
const sorted = { open: 0, notForIt: [], needPackage: [] };
await Promise.all(
  Array.from({ length: slow > 1 ? 1 : 3 }, async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const p = await context.newPage();
      let error = '';
      p.on('pageerror', (e) => (error = `exception: ${e.message.slice(0, 200)}`));
      try {
        await p.goto(`${base}#/${id}`);
        await p.locator('main').waitFor();
        await p.waitForTimeout(3500 * slow);
        const text = await p.evaluate(() => document.querySelector('main')?.innerText.replace(/\s+/g, ' ') ?? '');
        error ||=
          /Couldn.t (?:load|read)[^.]{0,130}|Something went wrong.{0,100}|Access denied.{0,60}/.exec(text)?.[0] ??
          (text.length < 40 ? 'an empty page' : '');
        error ||= /.{0,40}(?:Milk-?Flint|Flint ?[24]|BE14000|MT79\d\d).{0,40}/i.exec(text)?.[0] ?? '';
        if (/Not for this router/.test(text)) sorted.notForIt.push(id);
        else if (/isn.t installed|not installed/.test(text)) sorted.needPackage.push(id);
        else sorted.open++;
        if (shots) await p.screenshot({ path: `${shots}/${id}.png` });
      } catch (e) {
        error = e.message.slice(0, 200);
      }
      if (error) check(`${id} opens`, false, error);
      await p.close();
    }
  }),
);
check(
  `${sorted.open} pages open, ${sorted.needPackage.length} offer a package (${sorted.needPackage.join(' ')}), ${sorted.notForIt.length} do not fit (${sorted.notForIt.join(' ')})`,
  sorted.open >= 20,
);

const saves = {
  // the name of the network, on the radio itself
  wifi: async () => {
    await page.goto(`${base}#/wifi`);
    await page.getByRole('textbox', { name: 'Network name' }).first().fill('Milk test');
    await page.getByRole('button', { name: 'Save & apply' }).click();
    check('the radio has the new name', await until(() => sh('iwinfo').includes('Milk test')));
    check('and nothing waits to be saved', await until(() => sh('uci changes') === ''));
  },
  ap: async () => {
    await page.goto(`${base}#/time`);
    check(
      'an access point has no DHCP or firewall started',
      sh('pidof dnsmasq odhcpd; nft list tables; true') === '',
      sh('ps w; nft list tables').slice(-1500),
    );
  },
  // three bands at once, and each has its own card
  radios: async () => {
    // the router may have started again since it was set up
    sh('[ -f /tmp/phone.pid ] || /root/phone on');
    await page.goto(`${base}#/wifi`);
    const names = page.getByRole('textbox', { name: 'Network name' });
    await names.first().waitFor();
    check('each of the three radios has its network', (await names.count()) === 3, String(await names.count()));
    for (let i = 0; i < 3; i++) await names.nth(i).fill(`Milk ${i}`);
    await page.getByRole('button', { name: 'Save & apply' }).click();
    check('and all three have the new name', await until(() => /Milk 0[^]*Milk 1[^]*Milk 2/.test(sh('uci show wireless'))));
    check(
      'two radios or more send it',
      await until(() => sh('iwinfo').split('ESSID: "Milk').length > 2),
      sh('iwinfo; logread | tail -n 30'),
    );
    await uplink();
    await networks();
  },
  pages: router,
};

const go = async (id) => {
  await page.goto(`${base}#/${id}`);
  // the web server may still be starting again, after the page that chose the start page
  reloading = true;
  for (let i = 0; ; i++) {
    try {
      await page.reload();
      reloading = false;
      return;
    } catch (e) {
      if (i === 5 || !/ERR_(CONNECTION|SOCKET|EMPTY_RESPONSE)/.test(e.message)) throw e;
      await wait(2000);
    }
  }
};

// A change to try: it goes back when nobody keeps it, and stays when somebody does.
async function trial() {
  const cache = page.locator('main #dns-cache-on');
  const file = () => sh('md5sum /etc/config/dhcp');
  const before = file();
  await go('dns');
  await cache.click();
  await page.getByRole('button', { name: 'Try it' }).click();
  await page.getByText('You are trying your change').waitFor();
  check('a change on trial is in force', await until(() => file() !== before));
  await page.reload();
  await page.getByText('You are trying your change').waitFor();
  await wait(3000);
  check('a page that opens does not keep it', JSON.parse(sh('ubus call milkui.undo status')).trial === true);
  check('and nothing else may take its copy', /trial/.test(sh(`ubus call milkui.undo arm '{"configs":["dhcp"],"seconds":60}'`)));
  await page.getByRole('button', { name: 'Undo now' }).click();
  await page.getByText('Your last change was undone').waitFor();
  check('without a yes, all is as it was', file() === before);
  await cache.click();
  await page.getByRole('button', { name: 'Try it' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.getByText('You are trying your change').waitFor({ state: 'hidden' });
  const after = JSON.parse(sh('ubus call milkui.undo status'));
  check('with a yes it stays', file() !== before && after.left === null && after.undone === null, JSON.stringify(after));
}

// The pages install what they need, and nothing of it starts by itself.
async function packages() {
  for (const [id, program, service] of [
    ['sqm', '/usr/lib/sqm/run.sh', ''],
    ['upnp', '/usr/sbin/miniupnpd', 'miniupnpd'],
    ['vpn-client', '/usr/bin/wg', ''],
    ['adguardhome', '/usr/bin/AdGuardHome', 'adguardhome'],
  ]) {
    await go(id);
    await page
      .locator('main')
      .getByRole('button', { name: /^Install / })
      .click();
    const there = await until(() => sh(`[ -x ${program} ] && ubus call milkui.packages need_status`).includes('"ok": true'));
    check(`${id} installs what it needs`, there, sh('cat /tmp/milkui-need; df /; true'));
    if (service) {
      // it was told to stop, and a big program needs a moment to end
      const left = () => sh(`/etc/init.d/${service} enabled && echo on; pidof ${program.split('/').pop()}; true`);
      check(`${service} waits for its switch`, await until(() => left() === ''), left());
    }
    await page.getByText('is not on your router yet').waitFor({ state: 'hidden' });
    check(`${id} is a page now`, !/Couldn.t (load|read)|Something went wrong/.test(await page.locator('main').innerText()));
  }
  check('only a page of the list can ask', /nothing to install/.test(sh(`ubus call milkui.packages need '{"page":"../x"}'`)));
}

// Internet over Wi-Fi: the phone next to the router is a line, and when it leaves, the router's own
// Wi-Fi on that band stays.
async function uplink() {
  const own = () => sh(`iwinfo | grep -A3 'ESSID: "Milk 0"' | grep -o 'Channel: [0-9]*'`);
  const routes = () => sh('ip -4 route show default');
  await go('internet');
  await page.getByRole('button', { name: 'Join a network…' }).click();
  for (let i = 0; i < 3 && !(await page.getByRole('button', { name: /^Phone/ }).count()); i++) {
    await page.getByRole('button', { name: 'Look for networks' }).click();
    await page.getByRole('button', { name: 'Listening…' }).waitFor();
    await page.getByRole('button', { name: 'Look for networks' }).waitFor({ timeout: 90000 });
  }
  await page.getByRole('button', { name: /^Phone/ }).click();
  await page.getByLabel('Password of Phone').fill('phone-password');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  check(
    'it joins another Wi-Fi',
    await until(() => routes().includes('10.77.0.1')),
    sh('uci show wireless; logread | tail -n 30'),
  );
  check('the main line stays first', !/^default.*10\.77/.test(routes()), routes());
  check('behind the firewall', sh('uci show firewall').includes("'wwan'"));
  check('its own Wi-Fi goes on beside it', await until(() => own() === 'Channel: 11'), own());
  check(
    'Multi-WAN knows it as the backup',
    await until(() => sh('mwan3 interfaces 2>&1; true').includes('wwan')),
    sh('uci show mwan3'),
  );

  sh('/root/phone off');
  await wait(15000);
  let back = false;
  for (let i = 0; i < 12 && !back; i++) {
    await wait(5000);
    back = /[1-9]/.test(own());
  }
  check('the phone leaves, and its own Wi-Fi stays', back, sh('iwinfo; logread | tail -n 30'));
  sh('/etc/init.d/mwan3 stop; ifdown wan; /root/phone on');
  let there = false;
  for (let i = 0; i < 24 && !there; i++) {
    await wait(5000);
    there = routes().includes('10.77.0.1');
  }
  check(
    'the phone returns, and is the line',
    there && sh('ping -c 1 -W 3 1.1.1.1; true').includes('1 packets received'),
    routes(),
  );
  sh('ifup wan');

  await go('internet');
  await page.getByRole('button', { name: 'Remove…' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  check(
    'it leaves without a trace',
    await until(
      () =>
        !/wwan|uplink|wifi_backup/.test(
          sh('uci show network; uci show firewall; uci show wireless; uci show mwan3; uci show milkui'),
        ),
    ),
    sh('uci show network; uci show mwan3'),
  );
}

// Five networks beside the main one, and one of them tagged for an access point that knows VLANs.
async function networks() {
  for (let i = 1; i <= 5; i++) {
    await go('wifi-guest');
    await page.getByRole('button', { name: 'Add guest network' }).first().click();
    await page.getByRole('textbox', { name: 'Wi-Fi name' }).first().fill(`Guests ${i}`);
    await page.locator('main input[type=password]').first().fill('cookies-and-milk');
    await page.getByRole('button', { name: 'Save & apply' }).click();
    const id = i === 1 ? 'guest' : `guest${i}`;
    check(
      `guest network ${i} is on the air`,
      await until(() => sh('iwinfo').includes(`"Guests ${i}"`)),
      sh('logread | tail -n 30'),
    );
    check(`and has addresses of its own`, await until(() => sh(`ip -4 addr show br-${id}`).includes('inet ')));
  }
  await go('wifi-guest');
  await page.getByRole('link', { name: 'Set VLAN ID and ports' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#vlan-vid').fill('20');
  const port = dialog.getByRole('button', { name: /eth2/ });
  for (let i = 0; i < 3 && !(await port.innerText()).includes('Tagged .20'); i++) await port.click();
  await dialog.getByRole('button', { name: /^Save/ }).click();
  check(
    'a guest network goes out tagged',
    await until(() => sh('ls /sys/class/net/br-guest/brif').includes('eth2.20')),
    sh('uci show network; ls /sys/class/net/br-guest/brif'),
  );
}

// OpenWrt's build service, played by this test: what is asked, a good image, a wrong checksum, a no.
async function build() {
  const file = Buffer.alloc(300000, 'milk');
  const sum = createHash('sha256').update(file).digest('hex');
  const release = Object.fromEntries(
    sh('cat /etc/openwrt_release')
      .split('\n')
      .map((l) => l.replaceAll("'", '').split('=')),
  );
  const [target, arch] = [release.DISTRIB_TARGET, release.DISTRIB_ARCH];
  const installed = Object.keys(JSON.parse(sh('ubus call rpc-sys packagelist \'{"all":true}\'')).packages);
  let asked,
    polls = 0,
    answer = 'good';
  const server = createServer((req, res) => {
    const say = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
      });
      res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    const url = req.url.replace('/json/v1/', '');
    if (req.method === 'OPTIONS') return say(200, {});
    if (url.startsWith('/store/')) return say(200, file);
    if (url === 'latest.json') return say(200, { latest: ['99.1.0', '24.10.8'] });
    if (url === 'overview.json') return say(200, { branches: { 99.1: { package_changes: [] } } });
    if (url.includes('/revision/')) return say(200, { revision: 'r99999-abc' });
    if (url.endsWith('/index.json'))
      return say(200, {
        packages: Object.fromEntries(installed.filter((n) => n !== 'miniupnpd-nftables').map((n) => [n, '1'])),
      });
    if (url.endsWith(`${arch}-index.json`)) return say(200, {});
    if (url.endsWith('.json'))
      return say(200, {
        arch_packages: arch,
        default_packages: ['base-files'],
        device_packages: [],
      });
    if (req.method === 'POST') {
      let text = '';
      req
        .on('data', (d) => (text += d))
        .on('end', () => {
          asked = JSON.parse(text);
          polls = 0;
          if (answer === 'no') say(400, { detail: 'Error: Impossible package selection' });
          else say(202, { request_hash: 'abc', queue_position: 2 });
        });
      return;
    }
    if (++polls < 2)
      return say(202, {
        request_hash: 'abc',
        imagebuilder_status: 'building_image',
      });
    const types = ['sysupgrade', 'combined', 'combined-efi'];
    const images = types.flatMap((type) =>
      ['squashfs', 'ext4'].map((filesystem) => ({
        name: `openwrt-99.1.0-${type}-${filesystem}.img`,
        type,
        filesystem,
        sha256: answer === 'good' ? sum : '0'.repeat(64),
      })),
    );
    say(200, { bin_dir: 'abc', images });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port: own } = server.address();
  sh(
    `touch /etc/config/attendedsysupgrade; uci set attendedsysupgrade.server=server; uci set attendedsysupgrade.server.url=http://10.0.2.2:${own}; uci commit attendedsysupgrade`,
  );
  await context.route(`http://10.0.2.2:${own}/**`, async (route) =>
    route.fulfill({
      response: await route.fetch({
        url: route.request().url().replace('10.0.2.2', '127.0.0.1'),
      }),
    }),
  );
  const make = async () => {
    await go('upgrade');
    await page.getByRole('button', { name: 'Look for a new version' }).click();
    await page.getByRole('button', { name: 'Build and download' }).click();
  };
  answer = 'no';
  await make();
  await page.getByText('Impossible package selection').waitFor();
  check('a no of the build service is shown', true);
  answer = 'wrong';
  await page.getByRole('button', { name: 'Build and download' }).click();
  await page.getByText('checksum of the image is wrong').waitFor();
  check('an image with a wrong checksum is thrown away', sh('ls /tmp/firmware.bin* 2>/dev/null; true') === '');
  answer = 'good';
  await make();
  await page.getByText(/The image fits this router|This image doesn.t look right/).waitFor();
  check('the image is on the router', sh('sha256sum /tmp/firmware.bin').startsWith(sum));
  check(
    'it was asked for this router',
    asked.version === '99.1.0' &&
      asked.target === target &&
      asked.diff_packages === true &&
      !asked.packages.includes('milkui') &&
      asked.packages.includes('dnsmasq'),
    JSON.stringify(asked),
  );
  check('a package that OpenWrt lost is not asked for', !asked.packages.includes('miniupnpd-nftables'));
  await page.getByRole('button', { name: 'Discard' }).click();
  await until(() => sh('ls /tmp/firmware.bin 2>/dev/null; true') === '');
  server.close();
}

async function router() {
  // a VLAN, from the page to the network card, and away again
  const lan = sh('uci -q get network.@device[0].ports').split(' ')[0];
  await page.goto(`${base}#/vlans`);
  await page.getByRole('button', { name: 'Add VLAN' }).click();
  const dialog = page.getByRole('dialog');
  const port1 = dialog.locator('button[aria-pressed]').filter({ hasText: /^LAN/ }).first();
  await port1.click();
  await port1.click();
  await dialog.getByRole('button', { name: 'Create VLAN' }).click();
  await dialog.waitFor({ state: 'hidden' });
  check('a VLAN has its port', await until(() => sh('ls /sys/class/net/br-vlan10/brif').split('\n').includes(`${lan}.10`)));
  check('and hands out addresses', await until(() => sh('cat /var/etc/dnsmasq.conf.*').includes('192.168.10.100')));
  check('and has its firewall zone', await until(() => sh('nft list ruleset').includes('chain input_vlan10')));
  await page.reload();
  await page
    .getByRole('button', { name: /Delete/ })
    .first()
    .click();
  await page
    .getByRole('alertdialog')
    .or(page.getByRole('dialog'))
    .getByRole('button', { name: /Delete/ })
    .click();
  check(
    'it goes without a trace',
    await until(
      () => !sh('ls /sys/class/net; uci show network; uci show firewall; uci show dhcp; uci show milkui').includes('vlan10'),
    ),
  );

  // the start page, from the page
  await page.goto(`${base}#/luci-access`);
  await page.getByRole('combobox', { name: 'Start page' }).click();
  await page.getByRole('option', { name: 'LuCI' }).click();
  check(
    'the page makes LuCI the start page',
    await until(() => sh('uci -q get milkui.luci.start') === 'luci' && !sh('uci show uhttpd').includes('milkui')),
  );
  await page.getByText('opens LuCI').first().waitFor();
  await page.getByRole('combobox', { name: 'Start page' }).click();
  await page.getByRole('option', { name: 'MilkUI' }).click();
  check('and MilkUI again', await until(() => sh('uci -q get uhttpd.main.index_page').startsWith('milkui.html')));

  await page.goto(`${base}#/upgrade`);
  await page.getByText('OpenWrt firmware selector').waitFor();
  const links = await page.locator('main a[href^=http]').evaluateAll((all) => all.map((a) => a.href));
  check(
    'Upgrade links to OpenWrt only',
    links.every((l) => l.includes('openwrt.org')),
    links.join(' '),
  );

  await trial();
  await packages();
  await build();
}

try {
  await saves[kind]();
  // the automatic undo waits for the page: a restart before that takes the change back
  check('the last change is confirmed', await until(() => !(JSON.parse(sh('ubus call milkui.undo status')).left > 0)));
} catch (e) {
  check('the pages save', false, e.message.split('\n').slice(0, 3).join(' '));
  if (shots) await page.screenshot({ path: `${shots}/failed.png` });
}
await browser.close();
process.exit(failed ? 1 : 0);
