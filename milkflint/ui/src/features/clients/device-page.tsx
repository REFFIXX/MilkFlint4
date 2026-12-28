// Everything about one device, at #/clients/<mac>: how it is connected, the
// data it used, a pause, its speed limit, the VPN, and what was blocked for it.
import { ArrowLeftIcon, SquarePenIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading, InfoRow } from '@/components/card-heading';
import { SignalReading } from '@/components/charts/signal-bars';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { type Change, getConfig } from '@/lib/api/uci';
import { formatBitrate, formatBytes, formatDuration, formatNumber } from '@/lib/format';
import { href } from '@/lib/router';
import { errorMessage } from '@/lib/utils';
import { fetchBlockedLog } from '../content-filtering/api';
import { getUsage } from '../data-statistics/api';
import { deviceStatus, getStatus, pause, resume } from '../device-control/api';
import { syncSmartQueue, withSqmSync } from '../sqm/sync';
import { loadClient } from '../vpn-client/api';
import { summary, toChanges } from '../vpn-client/model';
import { bySite } from './blocked';
import type { ClientsData, Device } from './api';
import { formatFirstSeen } from './first-seen';
import { type Limit, limitChanges, limitError, limitOf } from './limits';
import { connectionText, deviceLabel, placeLabel } from './model';
import { formatLiveSpeed } from './speed';
import { throughVpn, withVpn } from './vpn-share';

type Save = ReturnType<typeof useApply>['apply'];

function LimitCard({ mac, busy, apply }: { mac: string; busy: boolean; apply: Save }): ReactElement {
  const { data, error, reload } = useLoad(useCallback(() => getConfig('milkflint'), []));
  const [edit, setEdit] = useState<Limit>();
  const saved = data === undefined ? undefined : limitOf(data, mac);
  const form = edit ?? saved ?? { down: '', up: '' };
  const errors = { down: limitError(form.down), up: limitError(form.up) };
  const changes = data === undefined ? [] : limitChanges(data, mac, form);
  const dirty = saved !== undefined && (form.down !== saved.down || form.up !== saved.up);
  const save = async (list: Change[]): Promise<void> => {
    // hardware offload goes around a limit: the router turns it off while there is one
    if (await apply(list, { after: syncSmartQueue })) {
      setEdit(undefined);
      reload();
    }
  };
  const limited = saved !== undefined && (saved.down !== '' || saved.up !== '');
  return (
    <Card>
      <CardHeading
        title="Speed limit"
        action={<Badge variant={limited ? 'info' : 'outline'}>{limited ? 'Limited' : 'No limit'}</Badge>}
      />
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {(['down', 'up'] as const).map((way) => (
            <Field
              key={way}
              id={`limit-${way}`}
              label={way === 'down' ? 'Download' : 'Upload'}
              error={errors[way]}
              {...explain(
                'The most this device gets from the internet. Copying between devices at home is not limited. Empty means no limit. While any device has a limit, hardware flow offloading is off, so a very fast line uses more of the router’s CPU.',
                [`milkflint.@device_limit.${way}`],
                { recommended: 'Empty' },
              )}
            >
              <div className="flex items-center gap-2">
                <Input
                  id={`limit-${way}`}
                  inputMode="decimal"
                  className="tabular"
                  placeholder="No limit"
                  value={form[way]}
                  disabled={saved === undefined}
                  aria-invalid={errors[way] !== undefined}
                  onChange={(e) => {
                    setEdit({ ...form, [way]: e.target.value.trim() });
                  }}
                />
                <span className="shrink-0 text-sm text-muted-foreground">Mbit/s</span>
              </div>
            </Field>
          ))}
        </div>
        {error !== undefined && <p className="text-sm text-destructive">{errorMessage(error)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy || !dirty || errors.down !== undefined || errors.up !== undefined}
            onClick={() => {
              void save(changes);
            }}
          >
            Save limit
          </Button>
          {limited && !dirty && data !== undefined && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                void save(limitChanges(data, mac, { down: '', up: '' }));
              }}
            >
              Remove limit
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function VpnCard({ device, busy, apply }: { device: Device; busy: boolean; apply: Save }): ReactElement {
  const { data, error, reload } = useLoad(loadClient);
  const { mac, network } = device;
  const on = data !== undefined && throughVpn(data.form, mac, network);
  const other = data === undefined ? undefined : withVpn(data.form, mac, network, !on);
  let text: ReactNode = 'Reading…';
  if (error !== undefined) text = errorMessage(error);
  else if (data !== undefined) {
    if (!data.exists) text = 'No VPN is set up.';
    else if (!data.form.enabled) text = 'The VPN is off.';
    else if (other === undefined)
      text = on
        ? network === undefined || network === 'lan'
          ? 'This is the only device in the VPN. Turn the VPN off on its own page.'
          : 'Its whole network goes through the VPN.'
        : 'Its network does not go through the VPN.';
    else text = on ? 'Its internet goes through the VPN.' : 'Its internet goes straight out.';
  }
  return (
    <Card>
      <CardHeading
        title="VPN"
        action={
          other !== undefined &&
          data !== undefined && (
            <Switch
              aria-label="Send this device through the VPN"
              checked={on}
              disabled={busy}
              onCheckedChange={() => {
                const changes = toChanges(other, data);
                void apply(changes, withSqmSync(changes, { note: summary(data.form, other, data).join(' ') })).then((ok) => {
                  if (ok) reload();
                });
              }}
            />
          )
        }
      />
      <CardContent className="flex flex-col gap-2">
        <p className="text-sm">{text}</p>
        <GoLink href={href('vpn-client')}>Send Through a VPN</GoLink>
      </CardContent>
    </Card>
  );
}

function ControlCard({ mac }: { mac: string }): ReactElement {
  const load = useCallback(async () => ({ is: await deviceStatus(mac), status: await getStatus() }), [mac]);
  const { data, error, reload } = useLoad(load);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const paused = data?.status.paused[mac] !== undefined;
  const run = (task: () => Promise<void>): void => {
    setBusy(true);
    setFailed(undefined);
    task()
      .then(reload)
      .catch((err: unknown) => {
        setFailed(errorMessage(err));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const is = data?.is;
  return (
    <Card>
      <CardHeading title="Internet access" />
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm" aria-live="polite">
          {data === undefined
            ? error === undefined
              ? 'Reading…'
              : errorMessage(error)
            : is === undefined
              ? 'Always allowed: no schedule and no pause.'
              : `${is.who === undefined ? '' : `${is.who} · `}${is.text}${is.next === undefined ? '' : `. ${is.next}`}.`}
        </p>
        {failed !== undefined && <p className="text-sm text-destructive">{failed}</p>}
        <div className="flex flex-wrap gap-2">
          {paused ? (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                run(() => resume([mac]));
              }}
            >
              Resume
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || data === undefined}
                onClick={() => {
                  if (data !== undefined) run(() => pause([mac], data.status.now + 3600));
                }}
              >
                Pause for 1 hour
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || data === undefined}
                onClick={() => {
                  run(() => pause([mac], null));
                }}
              >
                Pause until I resume
              </Button>
            </>
          )}
        </div>
        <GoLink href={href('device-control', mac)}>Set a schedule</GoLink>
      </CardContent>
    </Card>
  );
}

const loadUsed = async (mac: string): Promise<{ down: number; up: number }> => {
  const mine = (await getUsage('', 'mac')).filter((r) => r.key.toLowerCase() === mac);
  return { down: mine.reduce((n, r) => n + r.rx, 0), up: mine.reduce((n, r) => n + r.tx, 0) };
};

function Shared({ device, busy, apply }: { device: Device; busy: boolean; apply: Save }): ReactElement {
  const { mac } = device;
  const used = useLoad(useCallback(() => loadUsed(mac), [mac]));
  const blocked = useLoad(useCallback(() => fetchBlockedLog({ mac, limit: 100 }), [mac]));
  const sites = bySite(blocked.data ?? []);
  return (
    <>
      <Answer columns={3} label="This device in short">
        <AnswerCell
          title="Now"
          value={<Badge variant={device.online ? 'success' : 'outline'}>{device.online ? 'Online' : 'Offline'}</Badge>}
        >
          {formatLiveSpeed(device.down, device.up, formatBitrate) ??
            (device.online ? 'No live speed for this device' : 'Not connected')}
        </AnswerCell>
        <AnswerCell
          title="Data this period"
          value={<Figure>{used.data === undefined ? '—' : formatBytes(used.data.down + used.data.up)}</Figure>}
          action={<GoLink href={href('data-statistics', mac)}>Data usage</GoLink>}
        >
          {used.data === undefined
            ? used.error === undefined
              ? 'Reading…'
              : 'Data usage is not counted now'
            : `${formatBytes(used.data.down)} down, ${formatBytes(used.data.up)} up`}
        </AnswerCell>
        <AnswerCell
          title="Blocked lately"
          value={<Figure>{blocked.data === undefined ? '—' : formatNumber(blocked.data.length)}</Figure>}
          action={<GoLink href={href('content-filtering')}>Content Filtering</GoLink>}
        >
          {sites.length === 0 ? 'Nothing' : `${formatNumber(sites.length)} ${sites.length === 1 ? 'site' : 'sites'}`}
        </AnswerCell>
      </Answer>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ControlCard mac={mac} />
        <LimitCard mac={mac} busy={busy} apply={apply} />
        <VpnCard device={device} busy={busy} apply={apply} />
        <Card>
          <CardHeading title="Blocked sites" />
          <CardContent>
            {blocked.error !== undefined && <p className="text-sm text-destructive">{errorMessage(blocked.error)}</p>}
            {blocked.data !== undefined && sites.length === 0 && (
              <p className="text-sm text-muted-foreground">Nothing lately. AdGuard Home lists what it blocks when it is on.</p>
            )}
            {sites.slice(0, 12).map((s) => (
              <InfoRow key={s.domain} label={s.domain}>
                {formatNumber(s.count)} {s.count === 1 ? 'time' : 'times'}
              </InfoRow>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export function DevicePage({
  device,
  data,
  router,
  onEdit,
  onSaved,
}: {
  device: Device;
  data: ClientsData;
  /** router mode: this router gives the device its internet */
  router: boolean;
  onEdit: () => void;
  onSaved: () => void;
}): ReactElement {
  const { state, apply } = useApply(onSaved);
  const { wifi } = device;
  return (
    <>
      <PageHeader
        title={deviceLabel(device.name)}
        status={<span className="font-mono break-all">{device.mac}</span>}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={href('clients')}>
                <ArrowLeftIcon /> All Devices
              </a>
            </Button>
            <Button variant="outline" onClick={onEdit}>
              <SquarePenIcon /> Name and address
            </Button>
          </>
        }
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {router && <Shared key={device.mac} device={device} busy={state.phase === 'applying'} apply={apply} />}
        <Card>
          <CardHeading title="Connection" />
          <CardContent>
            <InfoRow label="Connected by">{connectionText(device, data.vlanLabels)}</InfoRow>
            {device.network !== undefined && <InfoRow label="Network">{placeLabel(device.network, data.vlanLabels)}</InfoRow>}
            <InfoRow label="Address">
              {device.ip === undefined ? 'None yet' : <span className="font-mono">{device.ip}</span>}
            </InfoRow>
            {wifi !== undefined && (
              <>
                <InfoRow label="Signal">
                  <SignalReading dbm={wifi.signal} snr={wifi.snr} empty="—" className="justify-end" />
                </InfoRow>
                <InfoRow label="Link speed">{wifi.rate === undefined ? '—' : formatBitrate(wifi.rate)}</InfoRow>
                <InfoRow label="Connected for">{wifi.connected === undefined ? '—' : formatDuration(wifi.connected)}</InfoRow>
              </>
            )}
            <InfoRow label="First seen">{formatFirstSeen(device.firstSeen) ?? 'Not recorded yet'}</InfoRow>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
