import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { NetworkCard } from '@/features/usb-share/network-card';

afterEach(async () => {
  await cleanup();
});

test('only the home network can reach the shares', async () => {
  const screen = await render(<NetworkCard />);
  await expect.element(screen.getByRole('heading', { name: 'Who can reach the shares' })).toBeVisible();
  await expect.element(screen.getByRole('switch', { name: 'Home network' })).toBeChecked();
  expect(screen.getByText('Coming soon').elements()).toHaveLength(3);
  for (const zone of screen.getByRole('switch').elements()) expect(zone).toBeDisabled();
});
