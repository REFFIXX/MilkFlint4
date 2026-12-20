// First-boot AdGuard Home feed cleanup (issue #58): MilkFlint4 2.x does not
// publish its own @milkflint apk index, so uci-defaults must never add the
// stale 1.x milkflint-packages.pages.dev feed or tag adguardhome@milkflint,
// and must clean them up if kept across an upgrade.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = readFileSync(
  fileURLToPath(new URL('../../../package/milkflint/milkflint-ui/files/features/adguardhome/uci-defaults', import.meta.url)),
  'utf8',
);

function runCleanup(opts: { list?: string; world?: string }): {
  status: number | null;
  listExists: boolean;
  list: string;
  world: string;
} {
  const root = mkdtempSync(join(tmpdir(), 'agh-feed-'));
  try {
    const etcApk = join(root, 'etc/apk');
    const repos = join(etcApk, 'repositories.d');
    mkdirSync(repos, { recursive: true });
    const listFile = join(repos, 'milkflint.list');
    const worldFile = join(etcApk, 'world');
    if (opts.list !== undefined) writeFileSync(listFile, opts.list);
    if (opts.world !== undefined) writeFileSync(worldFile, opts.world);

    // Run only the apk feed/world section of uci-defaults against temp paths.
    const snippet = script
      .replace(/^\[ -x \/usr\/bin\/AdGuardHome \].*$/m, '')
      .replace(/^list=.*$/m, `list=${listFile}`)
      .replace(/^world=.*$/m, `world=${worldFile}`)
      .split('# what devices')[0];
    writeFileSync(join(root, 'run.sh'), snippet ?? '');
    const r = spawnSync('/bin/sh', [join(root, 'run.sh')], { encoding: 'utf8' });
    return {
      status: r.status,
      listExists: existsSync(listFile),
      list: existsSync(listFile) ? readFileSync(listFile, 'utf8') : '',
      world: existsSync(worldFile) ? readFileSync(worldFile, 'utf8') : '',
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('removes stale 1.x milkflint-packages.pages.dev feed and untags adguardhome@milkflint', () => {
  const r = runCleanup({
    list: '# MilkFlint\n@milkflint https://milkflint-packages.pages.dev/packages/aarch64_cortex-a53/milkflint/packages.adb\n',
    world: 'adguardhome@milkflint\nbase-files=1720\n',
  });
  assert.equal(r.status, 0);
  assert.equal(r.listExists, false);
  assert.equal(r.world, 'adguardhome\nbase-files=1720\n');
});

test('removes stale version-pinned adguardhome@milkflint=<ver> when feed is absent', () => {
  const r = runCleanup({
    world: 'adguardhome@milkflint=0.107.80-r1\nbanip=1.9.1-r2\n',
  });
  assert.equal(r.status, 0);
  assert.equal(r.listExists, false);
  assert.equal(r.world, 'adguardhome\nbanip=1.9.1-r2\n');
});

test('clean install leaves no milkflint.list and leaves bare adguardhome untouched', () => {
  const r = runCleanup({
    world: 'adguardhome\nbase-files=1720\n',
  });
  assert.equal(r.status, 0);
  assert.equal(r.listExists, false);
  assert.equal(r.world, 'adguardhome\nbase-files=1720\n');
});

test('preserves a custom non-pages.dev @milkflint repository and its world tag', () => {
  const custom =
    '@custom https://example.invalid/custom/packages.adb\n@milkflint https://example.invalid/milkflint/packages.adb\n';
  const r = runCleanup({
    list: custom,
    world: 'adguardhome@milkflint\n',
  });
  assert.equal(r.status, 0);
  assert.equal(r.listExists, true);
  assert.equal(r.list, custom);
  assert.equal(r.world, 'adguardhome@milkflint\n');
});
