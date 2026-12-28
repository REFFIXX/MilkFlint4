// Import many DHCP reservations at once from a GL.iNet or OpenWrt dhcp file.
import { FolderOpenIcon, TriangleAlertIcon, UploadIcon } from 'lucide-react';
import { type ReactElement, useId, useRef, useState } from 'react';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import type { Change, Section } from '@/lib/api/uci';
import { str } from '@/lib/api/uci';
import type { Device } from './api';
import { type ImportRow, importChanges, parseReservationText, planImport } from './import-reservations';

const LIMIT = 1_000_000;

function existingOf(devices: readonly Device[]): { section: string; mac: string; ip: string | undefined; name: string }[] {
  const out: { section: string; mac: string; ip: string | undefined; name: string }[] = [];
  for (const device of devices) {
    const section: Section | undefined = device.reservation;
    if (section === undefined) continue;
    out.push({
      section: section['.name'],
      mac: device.mac,
      ip: str(section, 'ip'),
      name: str(section, 'name') ?? str(section, 'hostname') ?? '',
    });
  }
  return out;
}

function counts(rows: readonly ImportRow[]): { fresh: number; same: number; conflict: number; address: number; outside: number } {
  return {
    fresh: rows.filter((row) => row.kind === 'new').length,
    same: rows.filter((row) => row.kind === 'same').length,
    conflict: rows.filter((row) => row.kind === 'conflict').length,
    address: rows.filter((row) => row.kind === 'address').length,
    outside: rows.filter((row) => row.outside).length,
  };
}

export function ImportDialog({
  devices,
  routerIp,
  prefix,
  ap,
  busy,
  onApply,
}: {
  devices: readonly Device[];
  routerIp: string;
  prefix: number;
  /** An access point: the main router gives out the addresses. */
  ap: boolean;
  busy: boolean;
  onApply: (changes: Change[]) => Promise<boolean>;
}): ReactElement {
  const fileId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string>();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [rows, setRows] = useState<ImportRow[]>();
  const [replace, setReplace] = useState(false);
  const tally = rows === undefined ? undefined : counts(rows);
  const preview = (rows ?? []).filter((row) => row.kind !== 'same').slice(0, 8);
  const applying = tally === undefined ? 0 : tally.fresh + (replace ? tally.conflict : 0);

  const close = (): void => {
    setOpen(false);
    setError(undefined);
    setRows(undefined);
    setReplace(false);
    setFileName(undefined);
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
        }}
      >
        <UploadIcon /> Import reservations
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
          else setOpen(true);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Import DHCP reservations</DialogTitle>
            <DialogDescription>
              A dhcp config from GL.iNet or OpenWrt, or a JSON list of mac, ip, and name.{' '}
              {ap
                ? 'This is an access point, so the main router gives out the addresses. Only the names are used here.'
                : `This LAN is ${routerIp}/${String(prefix)}.`}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <label htmlFor={fileId} className="text-sm font-medium">
              DHCP file
            </label>
            <div className="flex min-w-0 items-center gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  picker.current?.click();
                }}
              >
                <FolderOpenIcon /> Choose file
              </Button>
              <span className="min-w-0 truncate text-sm text-muted-foreground">{fileName ?? 'No file chosen'}</span>
            </div>
            <input
              ref={picker}
              id={fileId}
              type="file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file === undefined) return;
                setFileName(file.name);
                if (file.size > LIMIT) {
                  setRows(undefined);
                  setError('That file is too large. Choose etc/config/dhcp from the backup.');
                  return;
                }
                void file
                  .text()
                  .then((text) => {
                    const parsed = parseReservationText(text);
                    if (parsed.error !== undefined || parsed.hosts.length === 0) {
                      setRows(undefined);
                      setError(parsed.error ?? 'No reservations with a MAC address and an IPv4 address were found.');
                      return;
                    }
                    setError(undefined);
                    setRows(planImport(parsed.hosts, existingOf(devices), routerIp, prefix));
                  })
                  .catch(() => {
                    setRows(undefined);
                    setError('Could not read that file.');
                  });
              }}
            />
            {error !== undefined && <p className="text-sm text-destructive">{error}</p>}
            {tally !== undefined && (
              <>
                <p className="text-sm">
                  {String(tally.fresh)} new, {String(tally.same)} already the same, {String(tally.conflict)} differ
                  {tally.address > 0 ? `, ${String(tally.address)} use an address another device already has` : ''}.
                </p>
                {!ap && tally.outside > 0 && (
                  <Note tone="warning" icon={<TriangleAlertIcon />}>
                    {String(tally.outside)} {tally.outside === 1 ? 'address is' : 'addresses are'} outside {routerIp}/
                    {String(prefix)}. GL.iNet often uses 192.168.8.0/24. You can still import them, but they have no effect until
                    the LAN matches.
                  </Note>
                )}
                {preview.length > 0 && (
                  <ul className="max-h-40 overflow-auto text-xs text-muted-foreground">
                    {preview.map((row) => (
                      <li key={`${row.mac}-${row.ip}`}>
                        {row.name === '' ? row.mac : row.name} · {row.ip} · {row.kind === 'new' ? 'new' : row.kind}
                      </li>
                    ))}
                  </ul>
                )}
                {tally.conflict > 0 && (
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span id={`${fileId}-replace`}>Replace ones that differ</span>
                    <Switch checked={replace} aria-labelledby={`${fileId}-replace`} onCheckedChange={setReplace} />
                  </div>
                )}
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button
              disabled={busy || rows === undefined || applying === 0}
              onClick={() => {
                if (rows === undefined) return;
                void onApply(importChanges(rows, replace)).then((ok) => {
                  if (ok) close();
                  else setError('The reservations were not applied. Check the status message above.');
                });
              }}
            >
              Import {applying > 0 ? String(applying) : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
