import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/wifi-roaming/api';
import { WifiRoamingPage } from '@/features/wifi-roaming/page';
import type * as System from '@/lib/api/system';
import type * as Uci from '@/lib/api/uci';

vi.mock('@/lib/api/uci', async (importOriginal) => ({
  ...(await importOriginal<typeof Uci>()),
  getConfig: (name: string) =>
    Promise.resolve(
      name === 'wireless'
        ? [{ '.name': 'wifinet0', '.type': 'wifi-iface', mode: 'ap', ssid: 'Home', device: 'radio0', network: 'lan' }]
        : name === 'usteer'
          ? [{ '.name': 'cfg01', '.type': 'usteer', enabled: '0' }]
          : [],
    ),
}));
vi.mock('@/lib/api/system', async (importOriginal) => ({
  ...(await importOriginal<typeof System>()),
  getBoard: () => Promise.resolve({ release: { distribution: 'MilkFlint4', version: '3.2.8' } }),
}));
vi.mock('@/features/wifi-roaming/api', async (importOriginal) => ({
  ...(await importOriginal<typeof Api>()),
  getRoamingStatus: () =>
    Promise.resolve({
      wpadFull: true,
      usteerRunning: true,
      neighbors: [{ node: '192.168.1.2#hostapd.phy1-ap0', bssid: 'aa:bb:cc:dd:ee:01', ssid: 'Home', freq: 5180 }],
    }),
}));

afterEach(async () => {
  await cleanup();
});

test('one switch turns roaming on; the parts are folded away and can be changed', async () => {
  const screen = await render(
    <TooltipProvider>
      <WifiRoamingPage />
    </TooltipProvider>,
  );
  const smooth = screen.getByRole('switch', { name: 'Smooth roaming' });
  await expect.element(smooth).not.toBeChecked();
  await expect.element(screen.getByText('192.168.1.2 · 5 GHz')).toBeVisible();
  await expect.element(screen.getByText('Same Wi-Fi name')).toBeVisible();
  await expect.element(screen.getByText('Fast Transition (802.11r)', { exact: true })).not.toBeVisible();

  await smooth.click();
  await expect.element(smooth).toBeChecked();

  await screen.getByRole('button', { name: /More settings/ }).click();
  await expect.element(screen.getByRole('textbox', { name: /Roaming ID/ })).toHaveValue('');
  await screen.getByRole('switch', { name: /802\.11r/ }).click();
  await expect.element(screen.getByText('Partly on')).toBeVisible();
  await screen.getByRole('button', { name: 'Turn on all of them' }).click();
  await expect.element(screen.getByText('Partly on')).not.toBeInTheDocument();
});
