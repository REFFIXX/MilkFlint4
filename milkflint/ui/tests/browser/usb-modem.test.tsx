import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UsbModemCard } from '@/features/modem/card';
import type * as Uci from '@/lib/api/uci';
import type { Change } from '@/lib/api/uci';
import type * as Ubus from '@/lib/ubus';

type Obj = Record<string, unknown>;
interface Router {
  status: Obj;
  configs: Record<string, Obj>;
  interfaces: unknown[];
  running: boolean;
  staged: unknown[];
  controls: unknown[];
}
const router = vi.hoisted((): Router => ({ status: {}, configs: {}, interfaces: [], running: false, staged: [], controls: [] }));

vi.mock('@/lib/ubus', async (importOriginal) => {
  const real = await importOriginal<typeof Ubus>();
  return {
    ...real,
    call: (object: string, method: string, params: Obj, schema: { parse: (v: unknown) => unknown }) => {
      const reply = (): unknown => {
        switch (`${object} ${method}`) {
          case 'milkflint.modem status':
            return router.status;
          case 'uci get':
            return { values: router.configs[String(params['config'])] ?? {} };
          case 'network.interface dump':
            return { interface: router.interfaces };
          case 'milkflint.mwan3 service':
            return { installed: true, enabled: router.running, running: router.running };
          case 'milkflint.mwan3 control':
            router.controls.push(params['action']);
            return { ok: true };
          default:
            throw new real.UbusError(object, method, real.UbusStatus.methodNotFound);
        }
      };
      return Promise.resolve().then(() => schema.parse(reply()));
    },
  };
});

vi.mock('@/lib/api/uci', async (importOriginal) => ({
  ...(await importOriginal<typeof Uci>()),
  stage: (changes: readonly Change[]) => {
    router.staged.push(...changes);
    return Promise.resolve();
  },
  applyUnchecked: () => Promise.resolve(true),
  applyWithRollback: () => Promise.resolve(true),
  confirm: () => Promise.resolve(),
  firewallError: () => Promise.resolve(undefined),
}));

const phone = { netdev: 'usb0', proto: 'dhcp', control: '', maker: 'Google', product: 'Pixel 9', usb_id: '18d1:4eeb' };
const stick = {
  netdev: 'wwan0',
  proto: 'qmi',
  control: '/dev/cdc-wdm0',
  maker: 'Quectel',
  product: 'EG25-G',
  usb_id: '2c7c:0125',
};

const lan = { interface: 'lan', up: true, proto: 'static', 'ipv4-address': [{ address: '192.168.8.1', mask: 24 }] };

beforeEach(() => {
  router.status = { devices: [phone], iphone: false, dialers: { qmi: true, mbim: true } };
  router.configs = {
    network: { wan: { '.type': 'interface', '.name': 'wan', proto: 'dhcp', device: 'wan' } },
    firewall: { wan: { '.type': 'zone', '.name': 'wan', name: 'wan', network: ['wan'] } },
    mwan3: {},
  };
  router.interfaces = [lan];
  router.running = false;
  router.staged = [];
  router.controls = [];
});

afterEach(async () => {
  await cleanup();
});

const card = () =>
  render(
    <TooltipProvider>
      <UsbModemCard />
    </TooltipProvider>,
  );

test('a phone becomes the backup without typing anything, and Multi-WAN is turned on', async () => {
  const screen = await card();
  await expect.element(screen.getByText('Google Pixel 9')).toBeVisible();
  await screen.getByRole('button', { name: 'Use as backup…' }).click();
  await expect.element(screen.getByLabelText('APN')).not.toBeInTheDocument();
  await screen.getByRole('button', { name: 'Use as backup', exact: true }).click();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(router.staged).toContainEqual({
    op: 'set',
    config: 'firewall',
    section: 'wan',
    values: { network: ['wan', 'modem'] },
  });
  expect(router.controls).toEqual(['enable']);
});

test('a running Multi-WAN is not started again', async () => {
  router.running = true;
  const screen = await card();
  await screen.getByRole('button', { name: 'Use as backup…' }).click();
  await screen.getByRole('button', { name: 'Use as backup', exact: true }).click();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(router.staged.length).toBeGreaterThan(0);
  expect(router.controls).toEqual([]);
});

test('a QMI modem needs its APN first', async () => {
  router.status = { ...router.status, devices: [stick] };
  const screen = await card();
  await screen.getByRole('button', { name: 'Use as backup…' }).click();
  const save = screen.getByRole('button', { name: 'Use as backup', exact: true });
  await expect.element(save).toBeDisabled();
  await screen.getByLabelText('APN').fill('internet');
  await expect.element(save).toBeEnabled();
  await screen.getByLabelText('SIM PIN').fill('12');
  await expect.element(screen.getByText('A SIM PIN has 4 to 8 digits.')).toBeVisible();
  await expect.element(save).toBeDisabled();
});

test('a refusal stays in the dialog and changes nothing', async () => {
  router.configs['firewall'] = {};
  const screen = await card();
  await screen.getByRole('button', { name: 'Use as backup…' }).click();
  await screen.getByRole('button', { name: 'Use as backup', exact: true }).click();
  await expect.element(screen.getByText(/no internet \(wan\) zone/)).toBeVisible();
  expect(router.staged).toEqual([]);
});

test('the modem in use: its address, a clash with the home network, and removal', async () => {
  router.configs['network'] = {
    ...router.configs['network'],
    modem: { '.type': 'interface', '.name': 'modem', proto: 'dhcp', device: 'usb0', metric: '20' },
  };
  router.interfaces = [
    lan,
    { interface: 'modem', up: true, proto: 'dhcp', 'ipv4-address': [{ address: '192.168.8.100', mask: 24 }] },
  ];
  const screen = await card();
  await expect.element(screen.getByText('Ready')).toBeVisible();
  await expect.element(screen.getByText(/Address 192\.168\.8\.100\/24/)).toBeVisible();
  await expect.element(screen.getByText('Same address range as your own network')).toBeVisible();
  await screen.getByRole('button', { name: 'Remove…' }).click();
  await screen.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(router.staged).toEqual([{ op: 'delete', config: 'network', section: 'modem' }]);
});

test('a modem that came back under another name can take over the settings', async () => {
  router.configs['network'] = {
    modem: { '.type': 'interface', '.name': 'modem', proto: 'dhcp', device: 'eth3', metric: '20' },
  };
  const screen = await card();
  await expect.element(screen.getByText('Not plugged in')).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Use this one instead…' })).toBeVisible();
});

test('why a SIM does not connect, and an iPhone', async () => {
  router.status = { ...router.status, devices: [stick], iphone: true };
  router.configs['network'] = {
    modem: { '.type': 'interface', '.name': 'modem', proto: 'qmi', device: '/dev/cdc-wdm0', apn: 'internet' },
  };
  router.interfaces = [lan, { interface: 'modem', up: false, proto: 'qmi', errors: [{ code: 'PUK_NEEDED' }] }];
  const screen = await card();
  await expect.element(screen.getByText(/Unlock it in a phone with its PUK code/)).toBeVisible();
  await expect.element(screen.getByText('An iPhone is connected')).toBeVisible();
});
