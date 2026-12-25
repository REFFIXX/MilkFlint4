import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/notifications/api';
import { NotificationsPage } from '@/features/notifications/page';

const router = vi.hoisted(() => ({
  settings: {
    enabled: false,
    server: 'https://ntfy.sh',
    topic: '',
    token_set: true,
    new_device: true,
    internet_down: true,
    firmware: true,
    attack: true,
    weekly: true,
    interface_down: false,
  },
  saves: [] as unknown[],
  tests: [] as unknown[],
}));

vi.mock('@/features/notifications/api', async (importOriginal) => {
  const real = await importOriginal<typeof Api>();
  return {
    ...real,
    getNotificationSettings: () => Promise.resolve({ ...router.settings }),
    saveNotificationSettings: (value: Api.NotificationSettings & { token: string }) => {
      router.saves.push(value);
      const { token, ...settings } = value;
      router.settings = { ...settings, token_set: value.token_set ? token !== '' : router.settings.token_set };
      return Promise.resolve();
    },
    sendTestNotification: (value?: Api.TestNotificationInput) => {
      router.tests.push(value ?? {});
      return Promise.resolve();
    },
  };
});

beforeEach(() => {
  router.settings = {
    enabled: false,
    server: 'https://ntfy.sh',
    topic: '',
    token_set: true,
    new_device: true,
    internet_down: true,
    firmware: true,
    attack: true,
    weekly: true,
    interface_down: false,
  };
  router.saves = [];
  router.tests = [];
});

afterEach(async () => {
  await cleanup();
});

async function drawPage(): Promise<Awaited<ReturnType<typeof render>>> {
  const screen = await render(
    <TooltipProvider>
      <NotificationsPage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
  return screen;
}

test('saved token stays hidden and ordinary saves preserve it', async () => {
  const screen = await drawPage();
  const token = screen.getByLabelText('Access token');
  await expect.element(token).toHaveValue('');
  await expect.element(token).toHaveAttribute('placeholder', 'Saved on router');

  await screen.getByLabelText('Topic').fill('private-router-topic');
  await screen.getByRole('button', { name: 'Save notifications' }).click();

  await vi.waitFor(() => {
    expect(router.saves).toHaveLength(1);
  });
  expect(router.saves[0]).toMatchObject({ topic: 'private-router-topic', token: '', token_set: false });
  await expect.element(screen.getByText('Notification settings saved.')).toBeVisible();
  await expect.element(screen.getByLabelText('Topic')).toHaveValue('private-router-topic');
  await expect.element(screen.getByRole('heading', { name: 'ntfy connection' })).toBeVisible();
});

test('test notification is available after entering a topic', async () => {
  const screen = await drawPage();
  await screen.getByLabelText('Topic').fill('private-router-topic');
  await screen.getByRole('button', { name: 'Send test' }).click();

  await vi.waitFor(() => {
    expect(router.tests).toHaveLength(1);
  });
  expect(router.tests[0]).toMatchObject({
    server: 'https://ntfy.sh',
    topic: 'private-router-topic',
    token: '',
    token_set: false,
  });
  await expect.element(screen.getByText('Test notification sent.')).toBeVisible();
});

test('each alert has its own switch, and a save keeps the others', async () => {
  const screen = await drawPage();
  await screen.getByLabelText('Topic').fill('private-router-topic');
  await screen.getByRole('switch', { name: 'An attack is blocked' }).click();
  await screen.getByRole('button', { name: 'Save notifications' }).click();
  await vi.waitFor(() => {
    expect(router.saves).toHaveLength(1);
  });
  expect(router.saves[0]).toMatchObject({
    attack: false,
    internet_down: true,
    firmware: true,
    weekly: true,
    interface_down: false,
  });
});
