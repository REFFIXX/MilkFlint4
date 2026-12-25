// Cloudflare Tunnel. The program is an optional install, the token goes to the
// router and never comes back, and the tunnel stays off until the switch is on.
import { DownloadIcon, LoaderCircleIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, type SubmitEvent, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import type { ApplyState } from '@/hooks/use-apply';
import { usePoll } from '@/hooks/use-poll';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { errorAdvice, errorText, phaseText, refusals, refusalText, tokenIn, tunnelStates, type TunnelState } from './model';

const statusSchema = z.object({
  installed: z.boolean(),
  installing: z.boolean(),
  install_error: z.string(),
  enabled: z.boolean(),
  has_token: z.boolean(),
  tunnel: z.string(),
  state: z.enum(tunnelStates),
  connections: z.number(),
  error_time: z.number(),
  error_text: z.string(),
});
const replySchema = statusSchema.extend({ refused: z.enum(refusals) });

type TunnelStatus = z.output<typeof statusSchema>;
type TunnelReply = z.output<typeof replySchema>;

const badges: Record<TunnelState, 'secondary' | 'warning' | 'success' | 'destructive'> = {
  off: 'secondary',
  starting: 'warning',
  connected: 'success',
  failing: 'destructive',
  stopped: 'destructive',
};

function loadStatus(): Promise<TunnelStatus> {
  return call('milkflint.cloudflared', 'status', {}, statusSchema);
}

function stateLine(data: TunnelStatus): string {
  switch (data.state) {
    case 'off':
      return 'The tunnel is off. Nothing at home is reachable through Cloudflare.';
    case 'starting':
      return 'cloudflared is running and has no connection to Cloudflare yet.';
    case 'connected':
      return `${String(data.connections)} ${data.connections === 1 ? 'connection' : 'connections'} to Cloudflare. Choose what the tunnel reaches in the Cloudflare dashboard.`;
    case 'failing':
      return 'cloudflared is running, but Cloudflare did not accept a connection. It keeps trying.';
    case 'stopped':
      return data.installed
        ? 'The tunnel is on, but cloudflared is not running. The router tries again every 30 seconds.'
        : 'The tunnel is on, but its program is not installed.';
  }
}

export function CloudflaredPage(): ReactElement {
  const { data, error, loading, refresh } = usePoll(loadStatus, 3000);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [pasted, setPasted] = useState('');
  const [tokenError, setTokenError] = useState<string>();
  const [confirmRemove, setConfirmRemove] = useState(false);

  /** Runs a change. True when the router made it. */
  const run = async (fn: () => Promise<TunnelReply>, note: string): Promise<boolean> => {
    setBusy(true);
    setToast({ phase: 'applying' });
    try {
      const { refused } = await fn();
      if (refused !== '') {
        setToast({ phase: 'failed', message: refusalText(refused) });
        return false;
      }
      setToast({ phase: 'done', nothingChanged: false, note });
      return true;
    } catch (err) {
      setToast({ phase: 'failed', message: errorMessage(err) });
      return false;
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const saveToken = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const token = tokenIn(pasted);
    if (token === undefined) {
      setTokenError(refusalText('bad_token'));
      return;
    }
    const saved = await run(
      () => call('milkflint.cloudflared', 'set_token', { token }, replySchema),
      'The token is saved on the router.',
    );
    if (saved) setPasted('');
  };

  return (
    <>
      <PageHeader title="Cloudflare Tunnel" description="Reach services at home through Cloudflare, with no open port." />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={refresh} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            {!data.installed && (
              <Alert variant={data.enabled ? 'destructive' : 'default'}>
                <AlertTitle>{data.enabled ? 'Install cloudflared again' : 'cloudflared is not installed'}</AlertTitle>
                <AlertDescription>
                  <p>
                    {data.enabled
                      ? 'A firmware upgrade removes programs that are not part of the image. The router installs it again by itself when the internet is up, and the tunnel starts then. You can also start the install here.'
                      : 'It is not part of the image, because it is large and most routers do not need it. The download is about 9 MB and uses about 26 MB of storage. A firmware upgrade removes it, and the router then downloads it again by itself. Do not rely on the tunnel as your only way in.'}
                  </p>
                  {data.install_error !== '' && (
                    <>
                      <p className="mt-2 font-medium text-destructive">The install did not work.</p>
                      <pre className="mt-1 max-h-40 overflow-auto font-mono text-xs whitespace-pre-wrap">
                        {data.install_error}
                      </pre>
                    </>
                  )}
                  <Button
                    className="mt-3"
                    disabled={busy || data.installing}
                    onClick={() => {
                      void run(() => call('milkflint.cloudflared', 'install', {}, replySchema), 'The install has started.');
                    }}
                  >
                    {data.installing ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
                    {data.installing ? 'Installing…' : 'Install cloudflared'}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <Card>
              <CardContent>
                <Field
                  id="cloudflared-on"
                  label="Cloudflare Tunnel"
                  {...explain(
                    'Off until you turn it on. The router then connects out to Cloudflare, and starts the tunnel again after a reboot. No port is opened in the firewall. Anyone who can change the tunnel in your Cloudflare account can reach devices on this network, so protect that account with two-step login. If you publish this router’s own page, put Cloudflare Access in front of it.',
                    ['milkflint.cloudflared.enabled'],
                    { recommended: 'Off, unless you use a tunnel' },
                  )}
                  status={
                    data.enabled
                      ? undefined
                      : !data.installed
                        ? 'Install cloudflared first.'
                        : !data.has_token
                          ? 'Save a tunnel token first.'
                          : undefined
                  }
                >
                  <Switch
                    id="cloudflared-on"
                    checked={data.enabled}
                    disabled={busy || (!data.enabled && (!data.installed || !data.has_token))}
                    onCheckedChange={(on) => {
                      void run(
                        () => call('milkflint.cloudflared', 'set_enabled', { enabled: on }, replySchema),
                        on ? 'The tunnel is turned on.' : 'The tunnel is turned off.',
                      );
                    }}
                  />
                </Field>
                <form onSubmit={(event) => void saveToken(event)}>
                  <Field
                    id="cloudflared-token"
                    label="Tunnel token"
                    {...explain(
                      'Paste the token, or the whole install command, from the Cloudflare dashboard. Make a tunnel there under Zero Trust, Networks, and choose cloudflared. The token is a password for your tunnel. It is saved in a file that only the router’s root account can read, and it is never shown again. It is kept through upgrades, and it is in the backups you download.',
                      [],
                    )}
                    status={data.has_token && data.tunnel !== '' ? <>Saved for tunnel {data.tunnel}</> : undefined}
                    error={tokenError}
                  >
                    <Input
                      id="cloudflared-token"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={pasted}
                      placeholder={data.has_token ? 'Saved. Paste a new token to replace it.' : 'eyJ…'}
                      onChange={(event) => {
                        setPasted(event.target.value);
                        setTokenError(undefined);
                      }}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="sm" disabled={busy || pasted.trim() === ''}>
                        Save token
                      </Button>
                      {data.has_token && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setConfirmRemove(true);
                          }}
                        >
                          Remove token
                        </Button>
                      )}
                    </div>
                  </Field>
                </form>
              </CardContent>
            </Card>
            <Card>
              <CardHeading
                title={phaseText(data.state)}
                status={stateLine(data)}
                action={<Badge variant={badges[data.state]}>Live: {data.state}</Badge>}
              />
              {data.error_text !== '' && (
                <CardContent>
                  <Note
                    tone={data.state === 'connected' ? 'info' : 'destructive'}
                    icon={<TriangleAlertIcon />}
                    title={`Last error, ${new Date(data.error_time * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })}`}
                  >
                    <p className="break-words">{errorText(data.error_text)}</p>
                    {data.state !== 'connected' && errorAdvice(data.error_text) !== undefined && (
                      <p className="mt-1 text-foreground">{errorAdvice(data.error_text)}</p>
                    )}
                  </Note>
                </CardContent>
              )}
            </Card>
          </>
        )}
      </div>
      <Dialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove the tunnel token?</DialogTitle>
            <DialogDescription>
              The tunnel is turned off and the token is deleted from the router. If you are connected through this tunnel, you
              lose the connection. The tunnel itself stays in your Cloudflare account.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmRemove(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmRemove(false);
                void run(
                  () => call('milkflint.cloudflared', 'set_token', { token: '' }, replySchema),
                  'The token is removed and the tunnel is off.',
                );
              }}
            >
              Remove token
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
