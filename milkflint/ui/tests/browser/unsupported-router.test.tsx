import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { UnsupportedRouter } from '@/components/unsupported-router';

test('an old router is told plainly that it is not supported', async () => {
  const screen = await render(<UnsupportedRouter model="TP-Link Archer C7" />);
  await expect.element(screen.getByText('This router isn’t supported')).toBeVisible();
  await expect.element(screen.getByText(/TP-Link Archer C7/)).toBeVisible();
});
