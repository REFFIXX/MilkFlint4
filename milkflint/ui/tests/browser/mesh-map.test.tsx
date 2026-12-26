import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import type * as Api from '@/features/mesh/api';
import { NetworkCard } from '@/features/mesh/network-card';

const node = (id: string, more: Partial<Api.MeshNode>): Api.MeshNode => ({
  id,
  name: null,
  ip: null,
  link: 'mesh',
  signal: null,
  rate: null,
  rx: null,
  tx: null,
  hops: 1,
  via: null,
  devices: null,
  ...more,
});
const HOUSE: Api.MeshMap = {
  self: { name: 'MilkFlint4', ip: '192.168.1.1', devices: 7 },
  online: true,
  main: null,
  nodes: [
    node('94:83:c4:77:88:99', { name: 'Office', ip: '192.168.1.4', link: 'wire', hops: null, devices: 5 }),
    node('94:83:c4:11:22:33', { name: 'Living room', ip: '192.168.1.2', signal: -52, rate: 1201, devices: 4 }),
    node('94:83:c4:44:55:66', { name: 'Attic', ip: '192.168.1.3', hops: 2, via: '94:83:c4:11:22:33', devices: 2 }),
    node('94:83:c4:aa:bb:cc', { name: 'Garage', ip: '192.168.1.5', signal: -76, rate: 86, devices: 1 }),
  ],
  roaming: true,
};
let answer: Api.MeshMap = HOUSE;
vi.mock('@/features/mesh/api', async (importOriginal) => ({
  ...(await importOriginal<typeof Api>()),
  getMeshMap: () => Promise.resolve(answer),
}));

afterEach(async () => {
  await cleanup();
});

test('shows how each router is connected, and more on the one that is picked', async () => {
  answer = HOUSE;
  const screen = await render(
    <div style={{ width: 1000 }}>
      <NetworkCard status={undefined} />
    </div>,
  );
  await expect.element(screen.getByRole('button', { name: 'Main router: MilkFlint4, 7 on its Wi-Fi' })).toBeVisible();
  const strengths = [...screen.container.querySelectorAll('[data-link]')].map((e) => e.getAttribute('data-strength'));
  expect(strengths.sort()).toEqual(['cable', 'strong', 'unknown', 'weak']);

  await screen.getByRole('button', { name: 'Access point: Attic, 2 on its Wi-Fi' }).click();
  await expect.element(screen.getByText(/On the wireless mesh · through Living room/)).toBeVisible();
  await expect.element(screen.getByRole('link', { name: 'Open its page' })).toHaveAttribute('href', 'http://192.168.1.3/');
});

test('a lone router says how to add one', async () => {
  answer = { ...HOUSE, nodes: [], roaming: false };
  const screen = await render(<NetworkCard status={undefined} />);
  await expect.element(screen.getByText(/No other routers yet/)).toBeVisible();
  await expect.element(screen.getByRole('link', { name: 'Wi-Fi Roaming' })).toBeVisible();
});
