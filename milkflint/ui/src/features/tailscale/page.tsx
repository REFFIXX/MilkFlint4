// Tailscale stays off until the switch is on. Log in shows Tailscale's own
// link. The daemon is not asked to take over DNS or accept other nodes' routes.
import { LoaderCircleIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { explain } from '@/components/explain';
import { NeedsPackage } from '@/components/needs-package';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ApplyState } from '@/hooks/use-apply';
import { usePoll } from '@/hooks/use-poll';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { authUrl, phaseText, tailscaleStates } from './model';

const statusSchema = z.object({
  installed: z.boolean(),
  enabled: z.boolean(),
  running: z.boolean(),
  state: z.enum(tailscaleStates),
  name: z.string(),
  ip: z.string(),
  url: z.string(),
});

type TailscaleStatus = z.output<typeof statusSchema>;

function loadStatus(): Promise<TailscaleStatus> {
  return call('milkflint.tailscale', 'status', {}, statusSchema);
}

export function TailscalePage(): ReactElement {
  const { data, error, loading, refresh } = usePoll(loadStatus, 3000);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [loginHint, setLoginHint] = useState<string>();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const login = authUrl(data?.url ?? '') ?? authUrl(loginHint ?? '');

  const run = async (fn: () => Promise<TailscaleStatus>, message: string, doneNote?: string): Promise<void> => {
    setBusy(true);
    setToast({ phase: 'applying' });
    try {
      const next = await fn();
      if (next.state === 'connected' || next.state === 'stopped') setLoginHint(undefined);
      else if (next.url !== '') setLoginHint(next.url);
      setToast({ phase: 'done', nothingChanged: false, note: doneNote });
      refresh();
    } catch (err) {
      const detail = errorMessage(err);
      setToast({ phase: 'failed', message: detail !== '' ? detail : message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Tailscale" description="Join a tailnet from this router." />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={refresh} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            {!data.installed && (
              <NeedsPackage
                page="tailscale"
                name="Tailscale"
                what="Tailscale joins your devices into one private network. It stays off until you turn it on, and takes about 40 MB."
                onDone={refresh}
              >
                <Alert>
                  <AlertTitle>Tailscale is not installed</AlertTitle>
                  <AlertDescription>This firmware image does not include the Tailscale program.</AlertDescription>
                </Alert>
              </NeedsPackage>
            )}
            <Card>
              <CardContent>
                <Field
                  id="tailscale-on"
                  label="Tailscale"
                  {...explain(
                    'Turning this on starts Tailscale now and after every restart. Until then, it does not run or open a port. Turning it off keeps the sign-in, so Tailscale reconnects next time. Tailscale does not replace the router’s DNS and does not accept other nodes’ routes. Exit node and subnet routing stay on the command line, because each one changes who can see this network.',
                    [],
                  )}
                >
                  <Switch
                    id="tailscale-on"
                    checked={data.enabled}
                    disabled={busy || !data.installed}
                    onCheckedChange={(on) => {
                      void run(
                        () => call('milkflint.tailscale', 'set_enabled', { enabled: on }, statusSchema),
                        'Tailscale could not be switched.',
                        on ? 'Tailscale enabled.' : 'Tailscale turned off.',
                      );
                    }}
                  />
                </Field>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-medium">{phaseText(data.state)}</h2>
                  <Badge
                    variant={
                      !data.running
                        ? data.enabled
                          ? 'destructive'
                          : 'secondary'
                        : data.state === 'connected'
                          ? 'success'
                          : data.state === 'login' || data.state === 'starting'
                            ? 'warning'
                            : 'secondary'
                    }
                  >
                    Live: {phaseText(data.running ? data.state : data.enabled ? 'stopped' : 'off').toLowerCase()}
                  </Badge>
                </div>
                {data.state === 'off' && <p className="text-sm text-muted-foreground">Tailscale is off. Nothing is joined.</p>}
                {data.state === 'starting' && <p className="text-sm text-muted-foreground">Tailscale is starting.</p>}
                {data.state === 'stopped' && (
                  <p className="text-sm text-muted-foreground">Tailscale is turned on, but it is not running.</p>
                )}
                {data.state === 'login' && (
                  <p className="text-sm text-muted-foreground">
                    Open the sign-in link and sign in. This page updates when the router joins.
                  </p>
                )}
                {data.state === 'connected' && (
                  <p className="text-sm">
                    {data.name !== '' ? data.name : 'This router'}
                    {data.ip !== '' ? ` · ${data.ip}` : ''}
                  </p>
                )}
                {login !== undefined && (
                  <a href={login} target="_blank" rel="noreferrer" className="font-medium break-all link">
                    {login}
                  </a>
                )}
                <div className="flex flex-wrap gap-2">
                  {(data.state === 'login' || data.state === 'stopped') && (
                    <Button
                      disabled={busy || !data.installed}
                      onClick={() => {
                        void run(
                          () => call('milkflint.tailscale', 'login', {}, statusSchema),
                          'Tailscale could not start a sign-in.',
                          data.state === 'login' ? 'Sign-in link requested.' : 'Reconnect requested.',
                        );
                      }}
                    >
                      {busy && <LoaderCircleIcon className="animate-spin" />}
                      {data.state === 'login' ? 'Sign in' : 'Connect'}
                    </Button>
                  )}
                  {data.state === 'connected' && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setConfirmLogout(true);
                      }}
                    >
                      {busy && <LoaderCircleIcon className="animate-spin" />}
                      Sign out
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
      <Dialog
        open={confirmLogout}
        onOpenChange={(open) => {
          if (!busy) setConfirmLogout(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sign out of Tailscale?</DialogTitle>
            <DialogDescription>This router leaves your tailnet and needs a new sign-in link to reconnect.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setConfirmLogout(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                setConfirmLogout(false);
                void run(
                  () => call('milkflint.tailscale', 'logout', {}, statusSchema),
                  'Tailscale could not sign out.',
                  'Signed out of Tailscale.',
                );
              }}
            >
              {busy && <LoaderCircleIcon className="animate-spin" />}
              Sign out
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
