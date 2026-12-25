// Opens every page of the UI on a real router, with every feature on:
//   VM_PASSWORD=... node pages.mjs http://127.0.0.1:2301 FOLDER
// A page fails for an exception, a file that is missing, a ubus call that the
// router refuses, an empty page, and a text that says something went wrong.
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ui = fileURLToPath(new URL("../ui/", import.meta.url));
const { chromium } = createRequire(join(ui, "package.json"))("playwright");
const [address, out] = process.argv.slice(2);
const base = `${address}/milkflint/`;
const ids = [
  ...readFileSync(join(ui, "src/features/ids.ts"), "utf8").matchAll(
    /^ {2}'([a-z0-9-]+)',/gm,
  ),
].map((m) => m[1]);
if (ids.length < 40) throw new Error("src/features/ids.ts has a new form");
mkdirSync(out, { recursive: true });

const BAD =
  /.{0,60}(something went wrong|couldn.t (?:read|load)|method not found|is not a function|\bundefined\b|\bNaN\b|\[object |invalid argument|permission denied|unknown error).{0,80}/i;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1300, height: 1000 },
});
context.setDefaultTimeout(15_000);
const first = await context.newPage();
await first.goto(base);
await first
  .locator("input[type=password]")
  .first()
  .fill(process.env.VM_PASSWORD ?? "");
await first.keyboard.press("Enter");
await first.locator("main").waitFor();
await first.waitForTimeout(1500);
const session = await first.evaluate(() =>
  JSON.stringify(Object.entries(sessionStorage)),
);
await first.close();

let failed = 0;
async function worker() {
  const page = await context.newPage();
  await page.addInitScript((entries) => {
    try {
      for (const [key, value] of JSON.parse(entries))
        sessionStorage.setItem(key, value);
    } catch {
      // about:blank has no storage
    }
  }, session);
  let problems = [];
  page.on("pageerror", (error) =>
    problems.push(`exception: ${error.message.slice(0, 200)}`),
  );
  page.on("response", (response) => {
    if (response.status() >= 400)
      problems.push(
        `HTTP ${response.status()} ${new URL(response.url()).pathname}`,
      );
    if (!response.url().endsWith("/ubus") && !response.url().includes("/ubus?"))
      return;
    void (async () => {
      try {
        const asked = [
          JSON.parse(response.request().postData() ?? "[]"),
        ].flat();
        for (const answer of [await response.json()].flat()) {
          const params =
            asked.find((call) => call.id === answer.id)?.params ?? [];
          // -32002 is "access denied": the page calls what its access list does not have
          if (answer.error)
            problems.push(
              `ubus ${params[1]} ${params[2]}: ${answer.error.message}`,
            );
        }
      } catch {
        // the page was closed before the answer
      }
    })();
  });
  for (;;) {
    const id = ids.shift();
    if (id === undefined) break;
    problems = [];
    await page.goto("about:blank");
    await page.goto(`${base}#/${id}`);
    const main = page.locator("main");
    try {
      await main.waitFor();
      await page.waitForTimeout(3500);
      const text = await main.innerText();
      if (text.trim().length < 20) problems.push("the page is empty");
      // a line of the router's log is not what the page says
      const bad = BAD.exec(
        text.replace(/^.*\b\w+\.(err|warn|notice|info|debug|crit)\b.*$/gm, ""),
      );
      if (bad) problems.push(`it says: ${bad[0].trim()}`);
    } catch (error) {
      problems.push(`it does not open: ${String(error).slice(0, 120)}`);
    }
    if (problems.length > 0) {
      failed++;
      await page.screenshot({ path: join(out, `${id}.png`), fullPage: true });
      for (const problem of new Set(problems))
        console.log(`not ok - page ${id}: ${problem}`);
    }
  }
  await page.close();
}
const count = ids.length;
await Promise.all([worker(), worker(), worker()]);
await browser.close();
console.log(`${count - failed} of ${count} pages are ok`);
process.exit(failed > 0 ? 1 : 0);
