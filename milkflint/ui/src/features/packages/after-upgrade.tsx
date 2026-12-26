// What an upgrade does with the packages someone added: the switch, the ones
// it is putting back right now, and the ones it could not.
import { LoaderCircleIcon, RotateCcwIcon } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { z } from 'zod';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { usePoll } from '@/hooks/use-poll';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { whyNot } from './why-not';

const statusSchema = z.object({
  enabled: z.boolean(),
  added: z.array(z.object({ name: z.string(), file: z.boolean() })),
  pending: z.array(z.string()),
  failed: z.array(z.object({ name: z.string(), reason: z.string() })),
});

/** `changed` is a new value after each install or removal, and the list is read again. */
export function AfterUpgradeCard({ changed }: { changed: unknown }): ReactElement | null {
  const { data, refresh } = usePoll(() => call('milkflint.packages', 'restore_status', {}, statusSchema), 10_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (changed !== undefined) refresh();
  }, [changed, refresh]);

  async function act(method: 'set_restore' | 'restore', args: Record<string, boolean>): Promise<void> {
    setBusy(true);
    setError('');
    try {
      await call('milkflint.packages', method, args, statusSchema);
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (data === undefined) return null;
  return (
    <Card>
      <CardHeading
        title="After an upgrade"
        description={
          !data.enabled
            ? 'Packages you add here are gone after a firmware upgrade.'
            : data.added.length === 0
              ? 'Packages you add here come back by themselves after a firmware upgrade.'
              : 'You added these. They come back by themselves after a firmware upgrade.'
        }
      />
      <CardContent className="flex flex-col gap-4">
        {data.added.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Packages you added">
            {data.added.map((p) => (
              <li key={p.name}>
                <Badge variant={p.file ? 'outline' : 'secondary'} className="font-mono">
                  {p.name}
                  {p.file && <span className="font-sans text-muted-foreground"> · from a file</span>}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <Field
          id="pkg-restore"
          label="Put my packages back"
          {...explain(
            'A firmware upgrade replaces the whole system, so packages you added are gone after it. With this on, the router installs them again once it is online, from the same package sources. It needs Keep settings. A package installed from a file has no source, so it can only be named here.',
            ['milkflint.packages.restore'],
            { recommended: 'On' },
          )}
          error={error !== '' ? error : undefined}
        >
          <Switch
            id="pkg-restore"
            checked={data.enabled}
            disabled={busy}
            onCheckedChange={(enabled) => {
              void act('set_restore', { enabled });
            }}
          />
        </Field>
        {data.pending.length > 0 && (
          <Alert>
            <LoaderCircleIcon className="animate-spin" />
            <AlertTitle>Putting your packages back</AlertTitle>
            <AlertDescription>
              <p>Still to do: {data.pending.join(', ')}. You can leave this page. Without internet, the router keeps trying.</p>
            </AlertDescription>
          </Alert>
        )}
        {data.failed.length > 0 && (
          <Alert variant="warning">
            <AlertTitle>Not back after the upgrade</AlertTitle>
            <AlertDescription>
              <ul className="flex flex-col gap-1">
                {data.failed.map((f) => (
                  <li key={f.name} className="wrap-anywhere">
                    <span className="font-mono">{f.name}</span>: {whyNot(f.reason)}
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.failed.some((f) => f.reason !== 'file') && (
                  <Button size="sm" disabled={busy} onClick={() => void act('restore', { again: true })}>
                    <RotateCcwIcon />
                    Try again
                  </Button>
                )}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('restore', { again: false })}>
                  Dismiss
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
