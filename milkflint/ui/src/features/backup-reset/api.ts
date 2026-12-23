import { z } from 'zod';
import { call, exec, getSessionId, routerHealth } from '@/lib/ubus';

const RESTORE_PATH = '/tmp/milkflint-restore.tar.gz';
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

/** Download a configuration backup (OpenWrt's cgi-io, like LuCI). */
export async function downloadBackup(): Promise<Blob> {
  const res = await fetch('/cgi-bin/cgi-backup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sessionid: getSessionId() }),
  });
  if (!res.ok) throw new Error(`The router answered ${String(res.status)}.`);
  return res.blob();
}

/** Download a backup and hand it to the browser as router-backup-<date>.tar.gz. */
export async function saveBackup(): Promise<void> {
  const url = URL.createObjectURL(await downloadBackup());
  const a = document.createElement('a');
  a.href = url;
  a.download = `router-backup-${new Date().toISOString().slice(0, 10)}.tar.gz`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Upload an OpenWrt backup to router RAM through the authenticated cgi-io endpoint. */
export function uploadBackup(file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('sessionid', getSessionId());
    form.append('filename', RESTORE_PATH);
    form.append('filemode', '0600');
    form.append('filedata', file);
    const request = new XMLHttpRequest();
    request.open('POST', '/cgi-bin/cgi-upload');
    request.timeout = 60_000;
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(`Upload failed (${String(request.status)}).`));
        return;
      }
      try {
        const reply: unknown = JSON.parse(request.responseText);
        if (typeof reply === 'object' && reply !== null && 'failure' in reply) {
          const message =
            'message' in reply && typeof reply.message === 'string' ? reply.message : 'The router rejected the backup upload.';
          reject(new Error(message));
          return;
        }
      } catch {
        reject(new Error('The router returned an invalid response to the backup upload.'));
        return;
      }
      resolve();
    };
    request.onerror = () => {
      reject(new Error('Upload failed: the router stopped responding.'));
    };
    request.ontimeout = () => {
      reject(new Error('Upload timed out before the router finished receiving the backup.'));
    };
    request.onabort = () => {
      reject(new Error('Upload was cancelled.'));
    };
    request.send(form);
  });
}

/** Restore the uploaded archive through sysupgrade's supported restore path. */
export async function restoreBackup(): Promise<void> {
  const result = await call(
    'milkflint.maintenance',
    'restore',
    {},
    z.object({ scheduled: z.boolean().optional(), error: z.string().optional() }),
  );
  if (result.error !== undefined) throw new Error(result.error);
  if (result.scheduled !== true) throw new Error('The router did not start the restore.');
}

export interface ConfigSnapshot {
  id: string;
  label: string;
  created: number;
  size: number;
}

const snapshotSchema = z.object({
  id: z.string(),
  label: z.string(),
  created: z.number(),
  size: z.number(),
});

export async function listSnapshots(): Promise<ConfigSnapshot[]> {
  return call('milkflint.maintenance', 'snapshots', {}, z.object({ snapshots: z.array(snapshotSchema) })).then(
    (r) => r.snapshots,
  );
}

export async function saveSnapshot(label: string): Promise<ConfigSnapshot[]> {
  const res = await call(
    'milkflint.maintenance',
    'snapshot_save',
    { label: label.trim() },
    z.object({ ok: z.boolean().optional(), snapshots: z.array(snapshotSchema).optional(), error: z.string().optional() }),
  );
  if (res.error !== undefined) throw new Error(res.error);
  return res.snapshots ?? [];
}

export async function restoreSnapshot(id: string): Promise<void> {
  const res = await call(
    'milkflint.maintenance',
    'snapshot_restore',
    { id },
    z.object({ scheduled: z.boolean().optional(), error: z.string().optional() }),
  );
  if (res.error !== undefined) throw new Error(res.error);
  if (res.scheduled !== true) throw new Error('The router did not start restoring this snapshot.');
}

export async function deleteSnapshot(id: string): Promise<ConfigSnapshot[]> {
  const res = await call(
    'milkflint.maintenance',
    'snapshot_delete',
    { id },
    z.object({ ok: z.boolean().optional(), snapshots: z.array(snapshotSchema).optional(), error: z.string().optional() }),
  );
  if (res.error !== undefined) throw new Error(res.error);
  return res.snapshots ?? [];
}

/**
 * Erase all settings and restart. The router replies first, then resets
 * (milkflint.maintenance in this feature's rpcd plugin).
 */
export function factoryReset(): Promise<void> {
  return exec('milkflint.maintenance', 'factory_reset');
}

/** Where a restart has got to, as seen from the browser. */
export type RestartPhase = 'starting' | 'offline' | 'back';

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));

/**
 * Follow the router through a restart, then reload the page. It checks the
 * router every 2 s: it's back once it answers but no longer knows this
 * page's login (sessions don't survive a restart), so a check that lands
 * before it has gone down can't reload into the old firmware. If it still
 * knows the login after `giveUpMs` it never restarted: the page reloads
 * anyway and can say so.
 */
export async function waitForRouterAndReload(onPhase?: (phase: RestartPhase) => void, giveUpMs = 240_000): Promise<never> {
  const session = getSessionId();
  const start = Date.now();
  let offline = false;
  for (;;) {
    await sleep(2000);
    const health = await routerHealth(session, 3000);
    if (health === 'restarted') break;
    if (health === 'down') {
      if (!offline) onPhase?.('offline');
      offline = true;
    } else if (Date.now() - start > giveUpMs) {
      break;
    }
  }
  onPhase?.('back');
  await sleep(1000);
  window.location.reload();
  return new Promise<never>(() => undefined);
}
