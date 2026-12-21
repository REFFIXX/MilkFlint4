import { z } from 'zod';
import { call } from '@/lib/ubus';

const settings = z.object({
  enabled: z.boolean(),
  server: z.string(),
  topic: z.string(),
  token_set: z.boolean(),
  new_device: z.boolean(),
  interface_down: z.boolean(),
});
export type NotificationSettings = z.output<typeof settings>;

export function getNotificationSettings(): Promise<NotificationSettings> {
  return call('milkflint.notifications', 'get', {}, settings);
}

export function saveNotificationSettings(value: {
  enabled: boolean;
  server: string;
  topic: string;
  token: string;
  token_set: boolean;
  new_device: boolean;
  interface_down: boolean;
}): Promise<void> {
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
