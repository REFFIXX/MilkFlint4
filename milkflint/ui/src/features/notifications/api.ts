import { z } from 'zod';
import { call } from '@/lib/ubus';

/** What the router can tell a phone about, by its option there. */
export const ALERTS = ['new_device', 'internet_down', 'firmware', 'attack', 'weekly', 'interface_down'] as const;
export type Alert = (typeof ALERTS)[number];

const settings = z.object({
  enabled: z.boolean(),
  server: z.string(),
  topic: z.string(),
  token_set: z.boolean(),
  new_device: z.boolean(),
  internet_down: z.boolean(),
  firmware: z.boolean(),
  attack: z.boolean(),
  weekly: z.boolean(),
  interface_down: z.boolean(),
});
export type NotificationSettings = z.output<typeof settings>;

export function getNotificationSettings(): Promise<NotificationSettings> {
  return call('milkflint.notifications', 'get', {}, settings);
}

export function saveNotificationSettings(value: NotificationSettings & { token: string }): Promise<void> {
  return call(
    'milkflint.notifications',
    'set',
    value,
    z.object({ saved: z.boolean().optional(), error: z.string().optional() }),
  ).then((r) => {
    if (r.error !== undefined) throw new Error(r.error);
  });
}

export interface TestNotificationInput {
  server: string;
  topic: string;
  token: string;
  token_set: boolean;
}

export function sendTestNotification(value?: TestNotificationInput): Promise<void> {
  return call(
    'milkflint.notifications',
    'test',
    value === undefined ? {} : { server: value.server, topic: value.topic, token: value.token, token_set: value.token_set },
    z.object({ sent: z.boolean().optional(), error: z.string().optional() }),
  ).then((r) => {
    if (r.error !== undefined) throw new Error(r.error);
  });
}
