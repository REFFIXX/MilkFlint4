// UPnP: letting games and apps open ports on the internet address
// themselves (miniupnpd: UPnP IGD and NAT-PMP/PCP). It opens on the answer:
// on or off, secure mode, and the ports devices have open now, which Port
// forwards lists too. Settings are upnpd.config's; the open ports come from
// the router side (milkflint.upnp), live.
import { ChevronRightIcon, EraserIcon, LoaderCircleIcon, ShieldAlertIcon, XIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { NeedsPackage } from '@/components/needs-package';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useApply, type ApplyState } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getHostHints, getLeases } from '@/lib/api/network';
import { bool, type Change, getConfig, type Section } from '@/lib/api/uci';
import { formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import { call } from '@/lib/ubus';
import { MoreSettings } from '@/components/more-settings';
import { errorMessage } from '@/lib/utils';

const mappingSchema = z.object({
  family: z.enum(['ipv4', 'ipv6']).default('ipv4'),
  proto: z.string(),
  ext_port: z.number(),
  int_addr: z.string(),
  int_port: z.number(),
  remaining: z.number().nullable(),
  description: z.string(),
  remote_addr: z.string().optional(),
  uid: z.number().optional(),
});

type Mapping = z.output<typeof mappingSchema> & { device: string | undefined };

async function getMappings(): Promise<{ mappings: Mapping[]; running: boolean | undefined }> {
  const [res, leases, hints] = await Promise.all([
    call('milkflint.upnp', 'mappings', {}, z.object({ mappings: z.array(mappingSchema), running: z.boolean().optional() })),
    getLeases().catch(() => []),
    getHostHints().catch(() => ({})),
  ]);
  const names = new Map(leases.map((l) => [l.ipaddr, l.hostname]));
  for (const hint of Object.values(hints)) {
    if (hint.name === undefined || hint.name === '') continue;
    for (const ip of [...(hint.ipaddrs ?? []), ...(hint.ip6addrs ?? [])]) {
      if (!names.has(ip)) names.set(ip, hint.name);
    }
  }
  return { mappings: res.mappings.map((m) => ({ ...m, device: names.get(m.int_addr) })), running: res.running };
}

interface UpnpForm {
  enabled: boolean;
  upnp: boolean;
  natpmp: boolean;
  secure: boolean;
}

async function loadUpnp(): Promise<UpnpForm | null> {
  const s = (await getConfig('upnpd').catch((): Section[] => [])).find((x) => x['.name'] === 'config');
  if (s === undefined) return null;
  return {
    enabled: bool(s, 'enabled'),
    upnp: bool(s, 'enable_upnp', true),
    natpmp: bool(s, 'enable_natpmp', true),
    secure: bool(s, 'secure_mode', true),
  };
}

const toChanges = (f: UpnpForm): Change[] => [
  {
    op: 'set',
    config: 'upnpd',
    section: 'config',
    values: {
      enabled: f.enabled ? '1' : '0',
      enable_upnp: f.upnp ? '1' : '0',
      enable_natpmp: f.natpmp ? '1' : '0',
      secure_mode: f.secure ? '1' : '0',
    },
  },
];

const link = 'link inline-flex w-fit items-center gap-0.5 text-sm font-medium underline-offset-4';

function Cell({ title, status, children }: { title: string; status: ReactNode; children: ReactNode }): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-2 p-5">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      <div className="flex min-h-6 items-center">{status}</div>
      <div className="flex flex-col gap-2 text-sm text-foreground">{children}</div>
    </div>
  );
}

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** The answer: on or off as saved + live daemon state, secure mode, and open ports. */
function Answer({
  saved,
  mappings,
  running,
}: {
  saved: UpnpForm;
  mappings: readonly Mapping[] | undefined;
  running: boolean | undefined;
}): ReactElement {
  const open = mappings?.length;
  const devices = new Set(mappings?.map((m) => m.int_addr)).size;
  return (
    <Card className="gap-0 py-0">
      <div className="grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
        <Cell
          title="Automatic port opening"
          status={
            <span className="flex flex-wrap items-center gap-1.5">
              {running !== undefined ? (
                running ? (
                  <Badge variant={saved.enabled ? 'success' : 'warning'}>Live: running</Badge>
                ) : saved.enabled ? (
                  <Badge variant="destructive">Live: stopped</Badge>
                ) : (
                  <Badge variant="secondary">Live: off</Badge>
                )
              ) : saved.enabled ? (
                <Badge variant="success">On</Badge>
              ) : (
                <Badge variant="secondary">Off</Badge>
              )}
            </span>
          }
        >
          {saved.enabled
            ? 'Devices on your network can open ports on your internet address for a while. The router closes each port when the device lets go of it or its time runs out.'
            : 'Devices can’t open ports themselves, so games and consoles may report a strict NAT type. Ports you open by hand still work.'}
        </Cell>
        <Cell
          title="Secure mode"
          status={
            saved.secure ? (
              <Badge variant="success">On</Badge>
            ) : (
              <Badge variant={saved.enabled ? 'warning' : 'secondary'}>Off</Badge>
            )
          }
        >
          {saved.secure
            ? 'A device can only open ports to itself.'
            : 'Any device can open ports to any other device on your network.'}
        </Cell>
        <Cell
          title="Open now"
          status={
            <span className="text-lg font-semibold tabular">{open === undefined ? '–' : plural(open, 'port', 'ports')}</span>
          }
        >
          <p>
            {open === undefined
              ? 'Asking the router…'
              : open === 0
                ? saved.enabled
                  ? 'No device has opened a port.'
                  : 'None: UPnP is off.'
                : `Opened by ${plural(devices, 'device', 'devices')}, listed below.`}
          </p>
          <a href={href('port-forwards')} className={link}>
            Port Forwards, which lists them too
            <ChevronRightIcon className="size-4" />
          </a>
        </Cell>
      </div>
    </Card>
  );
}

const expires = (m: Mapping): string => (m.remaining === null ? 'when UPnP restarts' : `in ${formatDuration(m.remaining)}`);
const app = (m: Mapping): string => (m.description === '' ? 'No description' : m.description);
const mappingKey = (m: Mapping, i: number): string =>
  `${m.family}-${m.proto}-${String(m.ext_port)}-${m.int_addr}-${String(m.int_port)}-${String(m.uid ?? i)}`;
const endpointText = (m: Mapping): string =>
  m.family === 'ipv6' ? `[${m.int_addr}]:${String(m.int_port)}` : `${m.int_addr}:${String(m.int_port)}`;

/** The ports devices opened, live: a table on a wide screen, a list on a phone. */
function OpenPorts({
  mappings,
  enabled,
  clearing,
  onClear,
}: {
  mappings: readonly Mapping[] | undefined;
  enabled: boolean;
  clearing: boolean;
  onClear: () => void;
}): ReactElement {
  const rows = mappings ?? [];
  return (
    <Card className="pb-0">
      <CardHeading
        title="Ports devices opened"
        description="IPv4 mappings and IPv6 pinholes open now. To open a permanent port, use Port Forwards."
        action={
          <Button variant="outline" size="sm" disabled={clearing || rows.length === 0} onClick={onClear}>
            {clearing ? <LoaderCircleIcon className="animate-spin" /> : <EraserIcon />}
            {clearing ? 'Clearing…' : 'Clear all'}
          </Button>
        }
      />
      {rows.length === 0 ? (
        <CardContent className="border-t py-5">
          <p className="text-sm text-muted-foreground">
            {mappings === undefined
              ? 'Asking the router…'
              : enabled
                ? 'No device has opened a port right now.'
                : 'None: UPnP is off.'}
          </p>
        </CardContent>
      ) : (
        <>
          <div className="hidden border-t lg:block">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5">App</TableHead>
                  <TableHead>Internet path</TableHead>
                  <TableHead>Device</TableHead>
                  <TableHead className="pr-5">Closes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((m, i) => (
                  <TableRow key={mappingKey(m, i)}>
                    <TableCell className="max-w-56 truncate pl-5" title={m.description}>
                      {app(m)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="mr-2">
                        {m.family === 'ipv6' ? 'IPv6' : 'IPv4'}
                      </Badge>
                      {m.proto.toLowerCase()} {m.ext_port}
                      {m.remote_addr !== undefined && m.remote_addr !== '' && m.remote_addr !== '::' && (
                        <span className="ml-2 font-mono text-xs text-muted-foreground">from {m.remote_addr}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {m.device === undefined ? (
                        <span className="font-mono text-xs">{endpointText(m)}</span>
                      ) : (
                        <>
                          {m.device}
                          <span className="ml-2 font-mono text-xs text-muted-foreground">{endpointText(m)}</span>
                        </>
                      )}
                    </TableCell>
                    <TableCell className="pr-5 whitespace-normal text-muted-foreground">{expires(m)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="divide-y border-t lg:hidden">
            {rows.map((m, i) => (
              <li key={mappingKey(m, i)} className="flex flex-col gap-1 px-5 py-3">
                <span className="truncate text-sm font-medium">{app(m)}</span>
                <span className="text-xs break-all tabular">
                  <span className="mr-1 text-muted-foreground">{m.family === 'ipv6' ? 'IPv6' : 'IPv4'}</span>
                  {m.proto.toLowerCase()} {m.ext_port} to{' '}
                  {m.device === undefined ? (
                    <span className="font-mono">{endpointText(m)}</span>
                  ) : (
                    <>
                      {m.device} (<span className="font-mono">{endpointText(m)}</span>)
                    </>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">Closes {expires(m)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

const syncSchema = z.object({ enabled: z.boolean(), running: z.boolean().optional(), error: z.string().optional() });
const clearSchema = z.object({ ok: z.boolean().optional(), cleared: z.boolean().optional(), error: z.string().optional() });

function UpnpContent({ data, reload }: { data: UpnpForm; reload: () => void }): ReactElement {
  const mappings = usePoll(getMappings, 5000);
  const refreshMappings = mappings.refresh;
  const [edit, setEdit] = useState<UpnpForm>();
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string>();
  const [clearToast, setClearToast] = useState<ApplyState>({ phase: 'idle' });
  const [toastSource, setToastSource] = useState<'save' | 'clear'>('save');
  const onApplied = useCallback(() => {
    setEdit(undefined);
    reload();
    refreshMappings();
  }, [reload, refreshMappings]);
  const { state, apply } = useApply(onApplied);
  const form = edit ?? data;
  const set = <K extends keyof UpnpForm>(key: K, value: UpnpForm[K]): void => {
    setEdit((current) => {
      const base = current ?? data;
      return { ...base, [key]: value };
    });
  };
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(data);
  const unusual = [!form.upnp && 'UPnP IGD off', !form.natpmp && 'NAT-PMP off'].filter((x) => x !== false);

  return (
    <>
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toastSource === 'clear' ? clearToast : state} />
        {clearError !== undefined && (
          <Alert variant="destructive" role="alert">
            <ShieldAlertIcon />
            <AlertTitle className="flex items-center justify-between gap-2">
              <span>Could not clear open ports</span>
              <button
                type="button"
                aria-label="Dismiss"
                className="rounded cursor-pointer p-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setClearError(undefined);
                }}
              >
                <XIcon className="size-4" />
              </button>
            </AlertTitle>
            <AlertDescription>{clearError}</AlertDescription>
          </Alert>
        )}
        <Answer saved={data} mappings={mappings.data?.mappings} running={mappings.data?.running} />
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
          <Card>
            <CardHeading title="Settings" />
            <CardContent className="flex flex-col">
              <div className="divide-y border-t">
                <Field
                  id="upnp-enabled"
                  label="Automatic port opening"
                  {...explain(
                    'Lets games, consoles, and calls open temporary ports. When off, devices may report a strict NAT type. Manual port forwards still work.',
                    ['upnpd.config.enabled'],
                    { recommended: 'On for games and consoles, off for a locked-down network' },
                  )}
                >
                  <Switch
                    id="upnp-enabled"
                    checked={form.enabled}
                    onCheckedChange={(v) => {
                      set('enabled', v);
                    }}
                  />
                </Field>
                <Field
                  id="upnp-secure"
                  label="Secure mode"
                  {...explain(
                    'A device can only open ports to itself. When off, any device can open a port on your internet address to any other device, such as a camera or printer.',
                    ['upnpd.config.secure_mode'],
                    { recommended: 'On' },
                  )}
                >
                  <Switch
                    id="upnp-secure"
                    checked={form.secure}
                    onCheckedChange={(v) => {
                      set('secure', v);
                    }}
                  />
                </Field>
              </div>
              {form.enabled && !form.secure && (
                <Note tone="warning" icon={<ShieldAlertIcon />} className="pb-3">
                  Without secure mode, any device can open ports to any other device.
                </Note>
              )}
              <MoreSettings summary={unusual.length > 0 ? unusual.join(', ') : 'Both protocols on'}>
                <Field
                  id="upnp-upnp"
                  label="UPnP IGD"
                  {...explain(
                    'Most consoles, games and apps use it. Turn it off only if every device on your network uses NAT-PMP / PCP.',
                    ['upnpd.config.enable_upnp'],
                    { recommended: 'On' },
                  )}
                >
                  <Switch
                    id="upnp-upnp"
                    checked={form.upnp}
                    onCheckedChange={(v) => {
                      set('upnp', v);
                    }}
                  />
                </Field>
                <Field
                  id="upnp-natpmp"
                  label="NAT-PMP / PCP"
                  {...explain('Apple devices and modern apps use it to open temporary ports.', ['upnpd.config.enable_natpmp'], {
                    recommended: 'On',
                  })}
                >
                  <Switch
                    id="upnp-natpmp"
                    checked={form.natpmp}
                    onCheckedChange={(v) => {
                      set('natpmp', v);
                    }}
                  />
                </Field>
              </MoreSettings>
            </CardContent>
          </Card>
          <OpenPorts
            mappings={mappings.data?.mappings}
            enabled={data.enabled}
            clearing={clearing}
            onClear={() => {
              setConfirmClear(true);
            }}
          />
        </div>
      </div>
      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clear all UPnP mappings?</DialogTitle>
            <DialogDescription>
              This closes every port that games and apps have open. Devices that still need one may open it again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={clearing}
              onClick={() => {
                setConfirmClear(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={clearing}
              onClick={() => {
                setConfirmClear(false);
                setClearError(undefined);
                setClearing(true);
                setToastSource('clear');
                setClearToast({ phase: 'applying' });
                void call('milkflint.upnp', 'clear', {}, clearSchema)
                  .then((res) => {
                    if (res.ok === false || (res.error !== undefined && res.error !== '')) {
                      throw new Error(res.error ?? 'Could not clear UPnP mappings.');
                    }
                    setClearToast({ phase: 'done', nothingChanged: false, note: 'Cleared open UPnP mappings.' });
                    mappings.refresh();
                  })
                  .catch((err: unknown) => {
                    const msg = errorMessage(err);
                    setClearError(msg);
                    setClearToast({ phase: 'failed', title: 'Couldn’t clear mappings', message: msg });
                  })
                  .finally(() => {
                    setClearing(false);
                  });
              }}
            >
              Clear all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={false}
        onSave={() => {
          setToastSource('save');
          void apply(toChanges(form), {
            // enabled=1 does not start miniupnpd while its init script is disabled.
            after: async () => {
              const res = await call('milkflint.upnp', 'sync', {}, syncSchema);
              if (res.error !== undefined && res.error !== '') throw new Error(res.error);
            },
          });
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}

export function UpnpPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadUpnp);
  return (
    <>
      <PageHeader title="UPnP" description="Let games and apps open ports themselves (UPnP and NAT-PMP)." />
      {error !== undefined && data === undefined ? (
        <LoadError error={error} retry={reload} />
      ) : loading && data === undefined ? (
        <FormSkeleton />
      ) : data === undefined || data === null ? (
        <NeedsPackage
          page="upnp"
          name="UPnP"
          what="Games and consoles can then open the ports they need. It stays off until you turn it on."
          onDone={reload}
        >
          <Alert variant="warning">
            <ShieldAlertIcon />
            <AlertTitle>Not in this firmware</AlertTitle>
            <AlertDescription>
              <p>
                The miniupnpd package isn’t installed, so devices can’t open ports themselves. Open the ports a game or console
                needs by hand.
              </p>
              <Button variant="outline" size="sm" className="mt-2" asChild>
                <a href={href('port-forwards')}>
                  Port Forwards <ChevronRightIcon />
                </a>
              </Button>
            </AlertDescription>
          </Alert>
        </NeedsPackage>
      ) : (
        <UpnpContent data={data} reload={reload} />
      )}
    </>
  );
}
