import { z } from 'zod';
import { call } from '@/lib/ubus';
import { watchUndo } from '@/lib/undo';

const stepSchema = z.object({ id: z.number(), at: z.number(), page: z.string(), configs: z.array(z.string()) });
export type Step = z.infer<typeof stepSchema>;

const changeSchema = z.object({
  config: z.string(),
  section: z.string(),
  kind: z.enum(['added', 'removed', 'changed']),
  options: z.array(z.object({ name: z.string(), from: z.string().nullable(), to: z.string().nullable(), secret: z.boolean() })),
});
export type SectionChange = z.infer<typeof changeSchema>;

/** Newest first. A change from outside this page is found first, so it is in the list. */
export async function loadSteps(): Promise<Step[]> {
  await call('milkflint.history', 'note', { page: '' }, z.object({ ok: z.boolean().optional() }));
  const { steps } = await call('milkflint.history', 'list', {}, z.object({ steps: z.array(stepSchema) }));
  return steps.reverse();
}

export async function loadChanges(id: number): Promise<SectionChange[]> {
  const r = await call(
    'milkflint.history',
    'changes',
    { id },
    z.object({ changes: z.array(changeSchema).optional(), error: z.string().optional() }),
  );
  if (r.changes === undefined) throw new Error(r.error ?? 'The router cannot read this step.');
  return r.changes;
}

/** The settings as they were before this step. False when they are the same already. */
export async function goBack(id: number): Promise<boolean> {
  const r = await call(
    'milkflint.history',
    'go_back',
    { id },
    z.object({
      ok: z.boolean().optional(),
      configs: z.array(z.string()).optional(),
      seconds: z.number().optional(),
      error: z.string().optional(),
    }),
  );
  if (r.ok !== true) throw new Error(r.error ?? 'The router did not restore the old settings.');
  const configs = r.configs ?? [];
  if (configs.length === 0) return false;
  watchUndo(r.seconds ?? 60, configs.includes('wireless'));
  return true;
}

export async function clearHistory(): Promise<void> {
  const { ok } = await call('milkflint.history', 'clear', {}, z.object({ ok: z.boolean() }));
  if (!ok) throw new Error('The router could not clear the history.');
}
