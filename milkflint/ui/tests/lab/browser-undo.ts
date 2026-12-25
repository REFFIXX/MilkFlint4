import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { Router } from './router.ts';

const status = z.object({ left: z.number().nullable(), undone: z.object({ configs: z.array(z.string()) }).nullable() });

// Closing Chromium while Undo is armed rolls back even a successful cleanup.
// Observe only. The application must confirm its own save.
export async function waitForConfirmation(router: Router): Promise<void> {
  const until = Date.now() + 30_000;
  for (;;) {
    const response = await router.exec('ubus call milkflint.undo status');
    if (response.code !== 0) throw new Error('Cannot check automatic Undo status');
    const { left, undone } = status.parse(JSON.parse(response.stdout));
    if (undone) throw new Error(`Router reports an automatic rollback of ${undone.configs.join(', ')}`);
    if (left === null) return;
    if (Date.now() > until) throw new Error('The UI did not confirm its last save');
    await delay(500);
  }
}
