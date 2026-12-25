# Open a local MilkFlint router

From `milkflint/ui`, run these commands with Node 24.11 or later in the 24.x series, the project's pnpm version, Python 3.10+, OpenSSH and QEMU with x86 system emulation. On macOS, Homebrew's `qemu` provides the emulator. Linux x86 uses KVM when available. An Apple Silicon Mac emulates the same x86 image using TCG, so allow a minute or more to boot.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
gh run list -R REFFIXX/MilkFlint4 --branch vm-test/release-gate
# Choose a trusted recent run with a vm-images artifact
pnpm lab image pull --run RUN_ID
pnpm lab doctor
pnpm lab up
pnpm lab open
```

Sign in as **root** with the generated password printed by `pnpm lab up` or `pnpm lab status` in an interactive terminal. You can also paste the printed loopback URL into any browser. This is the UI packaged in the VM. Change a setting and reload the page to see it persist. No Vite server is needed.

For local React changes, run `pnpm lab dev` and open the development URL it prints. Vite proxies to the same guest. Local backend edits still require an image containing them. Compare the guest revision with your checkout before diagnosing differences. A virtual x86 image exercises MilkFlint services but cannot qualify the Flint 4 radios, PHY, LCD, hardware acceleration or performance.

## Manage a guest

- `pnpm lab ssh` and `pnpm lab logs` open a guest shell and follow the guest log.
- `pnpm lab restart` and `pnpm lab down` preserve the writable disk. Use `up` to resume it.
- **`pnpm lab reset` discards the instance**, including its virtual USB disk, and boots the selected image. Supply `--instance NAME` on each command to use a separate router.
- The default `family` fixture adds a phone, laptop and simulated ISP. Use `up --fixture clean` to omit this topology or `--fixture configured` to add a sample port forward. All instances provision SSH and a local password. Guest internet access is disabled.
- Actions artifacts expire. `pnpm lab image import /path/to/new.img.gz` accepts a trusted VM image, never a Flint flash image. Use `image list`, `image select SHA_PREFIX` and `image info` to manage the cache. Keep these files private. The default root is `~/.cache/milkflint-lab`, overridden by an absolute `MILKFLINT_LAB_HOME`.

## Run a test

```sh
pnpm lab test smoke
pnpm lab test pages --mobile
pnpm lab test port-forwards
pnpm lab test device-control --ui development --headed
pnpm lab test packets
pnpm lab test packets --backend docker
pnpm lab test all
```

By default each test command creates and removes its own instance. `all` runs shared packet assertions, page checks, port forwarding and the Device Control journey. The latter creates a group, pauses its phone, checks both clients, reboots, resumes and removes the group. `--instance NAME` targets an already running test router and can change its configuration. Use separate clean family instances for tests that modify state. Docker supports packet checks only and needs additional container capabilities for namespaces. Run trusted checkouts only.

The separate `dns`, `vpn-client`, `sqm` and `usb-share` scenarios reuse the release suite's guest setup and assertions across a restart on disposable VMs. The USB test formats the virtual disk. These are service checks. To test a Save button, drive it through Playwright instead.

`pnpm lab test fresh` runs the longer release suite, including Undo, power cut and backup restore. `pnpm lab test upgrade` uses the release image paired by the download and upgrades with Keep settings. For imported disks select the new one and pass `--old SHA_PREFIX`. These suites exercise every feature together. Inspect failures against the image revision, especially timing-sensitive checks under TCG.

The CLI prints a private report folder. Browser failures include screenshots and action traces. Review files for sensitive content before sharing. Use `--keep-on-failure` on a disposable browser test to inspect the retained guest with `pnpm lab ssh --instance NAME`. Instance logs include QEMU and serial output. The release suites retain only a phase summary.

## Add coverage

Use `tests/lab/router.ts` for guest inspection and logical device names. Keep SSH and Docker execution inside the adapters. Follow `browser-device-control.ts` for a rendered workflow, register it in the browser and CLI scenario lists, and wait for observable state. Confirm a working peer before declaring traffic blocked. Run both packaged and development modes. Keep hardware exclusions narrow and visible in the report.

Run the Python cache and lifecycle tests from `milkflint/vm-tests` with `python3 -B -m unittest test_images test_lifecycle`. The lab is separate from `pnpm check`.
