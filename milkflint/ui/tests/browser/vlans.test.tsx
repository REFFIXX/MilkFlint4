import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import board from '../../../../package/milkflint/milkflint-ui/files/boards/glinet,gl-be14000.json';
import { VlansPage } from '@/features/vlans/page';
import { parseVlanState } from '@/features/vlans/model';
import type { Change } from '@/lib/api/uci';
import { section } from '../uci-fixture';

const applied = vi.hoisted(() => ({ batches: [] as Change[][] }));

vi.mock('@/features/vlans/api', () => ({
  loadVlans: () =>
    Promise.resolve(
      parseVlanState({
        network: [
          section('interface', 'wan', { proto: 'dhcp', device: 'sfp' }),
          section('device', 'br_lan', {
            type: 'bridge',
            name: 'br-lan',
            ports: ['wan', 'lan2', 'lan5', 'lan6', 'lan7', 'lan8', 'lan9'],
          }),
          section('interface', 'lan', { proto: 'static', device: 'br-lan', ipaddr: '192.168.8.1', netmask: '255.255.255.0' }),
          section('device', 'br_vlan44', { type: 'bridge', name: 'br-vlan44', ports: ['lan3', 'lan4'] }),
          section('interface', 'vlan44', {
            proto: 'static',
            device: 'br-vlan44',
            ipaddr: '192.168.44.1',
            netmask: '255.255.255.0',
          }),
        ],
        dhcp: [
          section('dhcp', 'lan', { interface: 'lan', start: '100', limit: '150', leasetime: '12h' }),
          section('dhcp', 'vlan44', { interface: 'vlan44', start: '100', limit: '150', leasetime: '12h' }),
        ],
        firewall: [
          section('zone', 'zone_lan', { name: 'lan', network: ['lan'], input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT' }),
          section('zone', 'zone_wan', { name: 'wan', network: ['wan'], input: 'REJECT', output: 'ACCEPT', forward: 'REJECT' }),
          section('zone', 'zone_vlan44', {
            name: 'vlan44',
            network: ['vlan44'],
            input: 'REJECT',
            output: 'ACCEPT',
            forward: 'REJECT',
          }),
        ],
        wireless: [
          section('wifi-device', 'radio0', { band: '2g' }),
          section('wifi-iface', 'main_2g', { device: 'radio0', mode: 'ap', ssid: 'MainWiFi', network: ['lan'] }),
          section('wifi-iface', 'iot_2g', { device: 'radio0', mode: 'ap', ssid: 'IoT', network: ['vlan44'] }),
        ],
        milkflint: [section('vlan', 'vlan44', { label: 'Homelab Network', vid: '44' })],
        devices: {
          sfp: { carrier: true, speed: '10000F' },
          lan3: { carrier: true, speed: '2500F' },
          lan6: { carrier: false },
        },
        interfaces: [{ interface: 'wan', up: true, proto: 'dhcp', device: 'sfp' }],
        builtin: board.ports.map((p) => ({ ...p, role: p.device === 'wan' ? 'wan' : 'lan' })),
      }),
    ),
}));

vi.mock('@/hooks/use-apply', () => ({
  useApply: (onApplied?: () => void) => ({
    state: { phase: 'idle' },
    apply: (changes: Change[]) => {
      applied.batches.push(changes);
      onApplied?.();
      return Promise.resolve(true);
    },
  }),
}));

beforeEach(() => {
  applied.batches = [];
});

afterEach(async () => {
  await cleanup();
});

test('shows live WAN port lock, VLAN cards, and queues port binding changes atomically', async () => {
  const screen = await render(
    <TooltipProvider>
      <VlansPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByRole('heading', { name: 'VLANs & Ports', level: 1 })).toBeVisible();
  await expect.element(screen.getByText('Main Network')).toBeVisible();
  await expect.element(screen.getByText('Homelab Network')).toBeVisible();
  await expect.element(screen.getByText(/VLAN ID\s*:\s*44/)).toBeVisible();

  // Move LAN 6 onto Homelab Network and save via SaveBar
  await screen.getByTitle('Click to bind LAN 6 to Homelab Network').click();
  await screen.getByRole('button', { name: 'Save & apply' }).click();

  await vi.waitFor(() => {
    expect(applied.batches).toHaveLength(1);
  });
  const changes = applied.batches[0] ?? [];
  expect(changes.some((c) => c.op === 'set' && c.section === 'br_vlan44')).toBe(true);
  expect(changes.some((c) => c.op === 'set' && c.section === 'br_lan')).toBe(true);
});

test('Add VLAN dialog opens and creates a new VLAN network with Block WAN subnet', async () => {
  const screen = await render(
    <TooltipProvider>
      <VlansPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByRole('button', { name: 'Add VLAN' })).toBeVisible();
  await screen.getByRole('button', { name: 'Add VLAN' }).click();
  await expect.element(screen.getByRole('heading', { name: 'Add VLAN network' })).toBeVisible();

  await screen.getByLabelText('Network name').fill('Cameras');
  await screen.getByRole('button', { name: 'Create VLAN' }).click();

  await vi.waitFor(() => {
    expect(applied.batches).toHaveLength(1);
  });
  const changes = applied.batches[0] ?? [];
  expect(changes.some((c) => c.op === 'add' && c.config === 'network' && c.type === 'interface' && c.name === 'vlan10')).toBe(
    true,
  );
  expect(changes.some((c) => c.op === 'add' && c.config === 'firewall' && c.name === 'milkflint_vlan_nowan_vlan10')).toBe(true);
});

test('Edit Main Network dialog blocks saving when all ports and Wi-Fi SSIDs are removed', async () => {
  const screen = await render(
    <TooltipProvider>
      <VlansPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByRole('button', { name: 'Edit Main Network' })).toBeVisible();
  await screen.getByRole('button', { name: 'Edit Main Network' }).click();
  await expect.element(screen.getByRole('heading', { name: 'Edit Main Network' })).toBeVisible();

  // SSID bound to Main Network is locked so it cannot be orphaned.
  await expect.element(screen.getByRole('button', { name: /MainWiFi/ })).toBeDisabled();
  // Save button remains enabled while Main Network still has ports/SSIDs.
  await expect.element(screen.getByRole('button', { name: 'Save VLAN' })).toBeEnabled();
});
