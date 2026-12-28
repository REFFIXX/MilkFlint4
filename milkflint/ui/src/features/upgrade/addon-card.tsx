// MilkUI itself: its version, and a newer one from its signed source.
import { CheckCircle2Icon, LoaderCircleIcon, SparklesIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { z } from 'zod';
import { CardHeading } from '@/components/card-heading';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { addonVersion } from './version';

const statusSchema = z.object({
  installed: z.string(),
  available: z.string().nullable(),
  newer: z.boolean(),
  busy: z.boolean(),
  error: z.string(),
});
type Status = z.output<typeof statusSchema>;
const getStatus = (): Promise<Status> => call('milkflint.upgrade', 'addon_status', {}, statusSchema);

const GIVE_UP_MS = 180_000;

export function AddonCard({
  reload = () => {
    window.location.reload();
  },
}: {
  reload?: () => void;
}): ReactElement {
  const [status, setStatus] = useState<Status>();
  const [busy, setBusy] = useState<'check' | 'update'>();
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // what the router's own list of packages says already: this asks nothing on the internet
    void getStatus()
      .then(setStatus)
      .catch(() => undefined);
  }, []);

  const check = async (): Promise<void> => {
    setBusy('check');
    setError('');
    try {
      const s = await call('milkflint.upgrade', 'addon_check', {}, statusSchema);
      setStatus(s);
      setAsked(true);
      setError(s.error);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(undefined);
    }
  };

  const update = async (): Promise<void> => {
    const before = status?.installed;
    setBusy('update');
    setError('');
    try {
      await call('milkflint.upgrade', 'addon_update', {}, z.object({ started: z.boolean() }));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(undefined);
      return;
    }
    const end = Date.now() + GIVE_UP_MS;
    const look = async (): Promise<void> => {
      // the web server restarts with the new version, so some questions get no answer
      const s = await getStatus().catch(() => undefined);
      if (s !== undefined && !s.busy && s.installed !== before) {
        // it restarts two seconds after the install
        window.setTimeout(reload, 4000);
        return;
      }
      if ((s !== undefined && !s.busy && s.error !== '') || Date.now() > end) {
        setError(s?.error === undefined || s.error === '' ? 'The update did not finish. Check the router’s log.' : s.error);
        setBusy(undefined);
        return;
      }
      window.setTimeout(() => void look(), 2000);
    };
    window.setTimeout(() => void look(), 2000);
  };

  return (
    <Card>
      <CardHeading
        title="MilkFlint4"
        description="This interface comes from its own signed source. Updates keep your settings."
      />
      <CardContent className="flex flex-col gap-4">
        {status?.newer === true && status.available !== null && (
          <Note tone="info" icon={<SparklesIcon />} title={`MilkFlint4 ${addonVersion(status.available)} is out`}>
            <a href="https://github.com/REFFIXX/MilkUI/releases" target="_blank" rel="noreferrer" className="font-medium link">
              What is new
            </a>
          </Note>
        )}
        {asked && error === '' && status?.newer === false && (
          <Note tone="success" icon={<CheckCircle2Icon />} title="You have the newest version">
            Smooth. Milky.
          </Note>
        )}
        {error !== '' && (
          <Note tone="destructive" icon={<TriangleAlertIcon />} title="That did not work">
            {error}
          </Note>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <span className="text-muted-foreground">Version</span>{' '}
            <span className="font-medium tabular">{status === undefined ? '—' : addonVersion(status.installed)}</span>
          </p>
          {status?.newer === true ? (
            <Button disabled={busy !== undefined} onClick={() => void update()}>
              {busy === 'update' && <LoaderCircleIcon className="animate-spin" />}
              {busy === 'update' ? 'Updating… The page reloads by itself' : 'Update'}
            </Button>
          ) : (
            <Button variant="outline" disabled={busy !== undefined} onClick={() => void check()}>
              {busy === 'check' && <LoaderCircleIcon className="animate-spin" />}
              Look for an update
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
