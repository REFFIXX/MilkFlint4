// MilkUI on someone's own OpenWrt: a page whose package isn't there offers to
// install it. MilkFlint's images have them all, so there the page says what to
// do in its own words (`children`).
import { DownloadIcon, LoaderCircleIcon, PackageIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { z } from 'zod';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ADDON } from '@/lib/product';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';

export type NeedPage =
  'adguardhome' | 'banip' | 'data-statistics' | 'dns' | 'iphone' | 'mwan3' | 'sqm' | 'tailscale' | 'upnp' | 'wireguard' | 'zram';

const statusSchema = z.object({ busy: z.boolean(), page: z.string(), ok: z.boolean(), error: z.string() });
type Status = z.output<typeof statusSchema>;

export function NeedsPackage({
  page,
  name,
  what,
  onDone,
  children,
  addon = ADDON,
}: {
  page: NeedPage;
  /** "AdGuard Home" */
  name: string;
  /** what the page can do with it, a sentence */
  what: string;
  /** it is there now: load the page again */
  onDone: () => void;
  /** in its place on MilkFlint */
  children?: ReactNode;
  addon?: boolean;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const done = useEffectEvent(onDone);

  // an install that was started before the page was left goes on in here
  useEffect(() => {
    if (!addon) return;
    void call('milkflint.packages', 'need_status', {}, statusSchema)
      .then((s) => {
        if (s.busy && s.page === page) setBusy(true);
      })
      .catch(() => undefined);
  }, [addon, page]);

  useEffect(() => {
    if (!busy) return;
    let timer = 0;
    let gone = false;
    const look = async (): Promise<void> => {
      const s: Status | undefined = await call('milkflint.packages', 'need_status', {}, statusSchema).catch(() => undefined);
      if (gone) return;
      if (s === undefined || s.busy) {
        timer = window.setTimeout(() => void look(), 1500);
        return;
      }
      setBusy(false);
      if (s.ok) done();
      else setError(s.error === '' ? 'The install did not finish. Try again.' : s.error);
    };
    timer = window.setTimeout(() => void look(), 1500);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [busy]);

  if (!addon) return <>{children}</>;

  const install = async (): Promise<void> => {
    setError('');
    try {
      const s = await call('milkflint.packages', 'need', { page }, statusSchema);
      if (s.busy && s.page === page) setBusy(true);
      else setError(s.error);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Alert>
      <PackageIcon />
      <AlertTitle>{name} is not on your router yet</AlertTitle>
      <AlertDescription>
        <p>{what} It comes from OpenWrt’s packages. Nothing else on your router changes.</p>
        {error !== '' && (
          <pre role="alert" className="mt-2 max-h-40 overflow-auto font-mono text-xs whitespace-pre-wrap text-destructive">
            {error}
          </pre>
        )}
        <Button size="sm" className="mt-3" disabled={busy} onClick={() => void install()}>
          {busy ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
          {busy ? 'Installing… this can take a minute' : `Install ${name}`}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
