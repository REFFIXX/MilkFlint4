// Exercise the UI the guest actually serves, or the same routes through Vite's proxy.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Page, type Response } from 'playwright';
import { z } from 'zod';
import { featureIds } from '../../src/features/ids.ts';
import { pausePhone, resumePhone } from './browser-device-control.ts';
import { testForwards } from './browser-forwards.ts';
import type { BrowserOptions, Router } from './router.ts';

const calls = z.array(z.object({ id: z.number(), params: z.tuple([z.unknown(), z.string(), z.string()]).rest(z.unknown()) }));
const reply = z.object({ id: z.number(), error: z.object({ code: z.number() }).optional() });
const replies = z.union([reply.array(), reply.transform((item) => [item])]);

async function inspect(response: Response, issues: Set<string>, unavailable: Set<string>): Promise<void> {
  const { pathname } = new URL(response.url());
  if (response.status() >= 400) {
    issues.add(`HTTP ${response.status()} on ${pathname}`);
  } else if (pathname === '/ubus') {
    // Never put the request, session id, raw result or free-form error text into the report.
    const parsed = replies.safeParse(await response.json());
    if (!parsed.success) {
      issues.add('Malformed ubus reply');
      return;
    }
    for (const { error, id } of parsed.data) {
      if (!error) continue;
      const sent = calls.parse([response.request().postDataJSON()].flat());
      const params = sent.find((item) => item.id === id)?.params;
      // usteer does not run on a guest without radios. Still fail on any ACL error.
      if (error.code === -32000 && params?.[1] === 'usteer') {
        unavailable.add(`usteer.${params[2]}`);
        continue;
      }
      issues.add(`ubus ${params?.[1] ?? '?'}.${params?.[2] ?? '?'} error ${error.code}`);
    }
  }
}

async function login(page: Page, router: Router): Promise<void> {
  await page.goto(`${router.url}/milkflint/#/dashboard`);
  await page.locator('input[type=password]').first().fill(router.password);
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Home', exact: true, level: 1 }).waitFor();
}

async function checkPage(page: Page): Promise<void> {
  const main = page.getByRole('main');
  await main.getByRole('heading', { level: 1 }).first().waitFor();
  await main.locator('[data-slot=skeleton]:visible').first().waitFor({ state: 'hidden' });
  const text = (await main.innerText()).trim();
  if (text.length < 20) throw new Error('Empty page');
  const bad =
    /something went wrong|couldn.t (?:read|load)|method not found|is not a function|\bundefined\b|\bNaN\b|\[object |invalid argument|permission denied|unknown error/i.exec(
      text,
    );
  if (bad) throw new Error(`Page shows “${bad[0]}”`);
  if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) {
    throw new Error('Horizontal overflow');
  }
}

export async function runBrowser(router: Router, options: BrowserOptions): Promise<void> {
  const { out, scenario, mobile } = options;
  if (!['smoke', 'pages', 'device-control', 'port-forwards'].includes(scenario))
    throw new Error('Expected smoke, pages, device-control or port-forwards');
  const ids =
    scenario === 'pages'
      ? featureIds
      : scenario === 'device-control'
        ? ['dashboard', 'device-control', 'after-restart']
        : scenario === 'port-forwards'
          ? ['dashboard', 'port-forwards']
          : ['dashboard'];
  const unavailable = new Set<string>();
  await mkdir(out, { recursive: true, mode: 0o700 });
  const browser = await chromium.launch({ headless: !options.headed });
  const results: { id: string; issues: string[]; ms: number }[] = [];
  try {
    const page = await browser.newPage({
      viewport: mobile ? { width: 375, height: 812 } : { width: 1300, height: 1000 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    page.setDefaultTimeout(30_000);
    const issues = new Set<string>();
    const pending = new Set<Promise<void>>();
    page.on('pageerror', (e) => issues.add(`Browser exception: ${e.name}`));
    page.on('requestfailed', (request) => {
      if (request.failure()?.errorText === 'net::ERR_ABORTED') return;
      const { origin, pathname } = new URL(request.url());
      if (origin === router.url) issues.add(`Request failed: ${pathname}`);
    });
    page.on('response', (response) => {
      const route = page.url();
      const task = inspect(response, issues, unavailable).catch(() => {
        // Chromium discards response bodies for the previous document on navigation.
        if (route !== page.url() || response.request().failure()) return;
        issues.add('Unreadable ubus reply');
      });
      pending.add(task);
      void task.finally(() => pending.delete(task));
    });

    for (const id of ids) {
      const start = Date.now();
      const tracing = page.context().tracing;
      let traced = false;
      try {
        if (id === 'after-restart') {
          await page.evaluate(() => {
            sessionStorage.clear();
          });
          await Promise.all(pending);
          await page.goto('about:blank');
          await router.restart();
        }
        if (id === 'dashboard' || id === 'after-restart') await login(page, router);
        if (id === 'after-restart') await checkPage(page);
        // Record actions only, after login. Snapshots would include ubus traffic and session data.
        await tracing.start({ snapshots: false, screenshots: false, sources: false });
        traced = true;
        if (id !== 'dashboard') {
          // Force an independent app mount, retaining only this tab's session.
          await Promise.all(pending);
          await page.goto('about:blank');
          await page.goto(`${router.url}/milkflint/#/${id === 'after-restart' ? 'device-control' : id}`);
        }
        await checkPage(page);
        if (scenario === 'port-forwards' && id === 'port-forwards') await testForwards(page, router);
        if (scenario === 'device-control' && id === 'device-control') await pausePhone(page, router);
        if (id === 'after-restart') await resumePhone(page, router);
      } catch (e) {
        issues.add(
          e instanceof Error ? (e.message.split('\n')[0]?.replaceAll(router.password, '[redacted]') ?? e.name) : 'Page failed',
        );
      }
      await Promise.all(pending);
      const problems = [...issues];
      if (problems.length > 0) {
        await page
          .screenshot({ path: join(out, `${id}.png`), mask: [page.locator('input[type=password], textarea')] })
          .catch(() => undefined);
      }
      if (traced) await tracing.stop(problems.length > 0 ? { path: join(out, `${id}.zip`) } : {});
      results.push({ id, issues: problems, ms: Date.now() - start });
      console.log(problems.length > 0 ? `not ok - ${id}: ${problems.join(', ')}` : `ok - ${id}`);
      if ((id === 'dashboard' && !traced) || (scenario !== 'pages' && problems.length > 0)) break;
      issues.clear();
    }
  } finally {
    await browser.close();
    await writeFile(
      join(out, 'browser.json'),
      JSON.stringify(
        { backend: router.backend, url: router.url, scenario, mobile, unavailable: [...unavailable], results },
        null,
        2,
      ),
      { mode: 0o600 },
    );
  }
  const failed = results.filter((r) => r.issues.length > 0);
  if (failed.length > 0) throw new Error(`${failed.length} browser checks failed. See ${join(out, 'browser.json')}`);
}
