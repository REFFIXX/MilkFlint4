// Internet over Wi-Fi, on the Internet page and on Multi-WAN: join another
// Wi-Fi network (a phone, a hotel, the neighbour) and use it as a line that
// takes over when the main one is gone.
import { InfoIcon, LoaderCircleIcon, LockIcon, SearchIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { SignalBars } from '@/components/charts/signal-bars';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { usePoll } from '@/hooks/use-poll';
import { inAnySubnet, ipv4, localIpv4Subnets } from '@/lib/api/network';
import type { Change } from '@/lib/api/uci';
import { href } from '@/lib/router';
import { errorMessage } from '@/lib/utils';
import { ensureMwan3Running } from '../modem/api';
import { getScan, loadRadios, startScan } from '../wifi-scan/api';
import { scanIfaces } from '../wifi-scan/model';
import { bandLabel } from '../wifi-scan/spectrum';
import { loadUplink, loadUplinkConfigs, type UplinkData, type UplinkRadio } from './api';
import {
  type Joinable,
  joinable,
  needsKey,
  removeUplinkChanges,
  SECURITY,
  type Security,
  type UplinkConfigs,
  type UplinkDraft,
  uplinkChanges,
  validateUplink,
} from './model';

const SCAN_LIMIT_MS = 100_000;

const pause = (ms: number): Promise<void> =>
  new Promise((done) => {
    window.setTimeout(done, ms);
  });

/** Listen on every band, and give back what can be joined. */
async function listen(): Promise<Joinable[]> {
  const ifaces = scanIfaces(await loadRadios());
  if (ifaces.length === 0) throw new Error('No Wi-Fi is on, so the router can’t listen. Turn it on first.');
  const before = await getScan();
  await startScan(ifaces);
  const end = Date.now() + SCAN_LIMIT_MS;
  while (Date.now() < end) {
    await pause(1500);
    // the phone or PC that shows this page can lose the Wi-Fi for a moment while the router listens
    const s = await getScan().catch(() => undefined);
    if (s === undefined || s.state === 'running' || s.seq === before.seq) continue;
    if (s.state === 'failed') throw new Error('The router could not listen. Try again in a moment.');
    return joinable(s.networks ?? []);
  }
  throw new Error('The router took too long to listen. Try again in a moment.');
}

function stateOf(data: UplinkData): { badge: ReactElement; detail: string; clash: string | undefined } | undefined {
  const { saved } = data;
  if (saved === undefined) return undefined;
  const iface = data.interfaces.find((i) => i.interface === saved.network);
  const radio = data.radios.find((r) => r.name === saved.radio);
  const address = iface?.['ipv4-address']?.[0];
  const clash =
    address === undefined
      ? undefined
      : localIpv4Subnets(data.interfaces).find(
          (s) => inAnySubnet(address.address, [s]) || inAnySubnet(s.address, [{ name: saved.network, ...address }]),
        )?.name;
  const role = !saved.failover
    ? 'It takes over when the main connection loses its link or address.'
    : data.service.running
      ? 'It takes over when the main connection stops answering.'
      : 'Multi-WAN is off, so it takes over only when the main connection loses its link or address.';
  if (!saved.enabled) return { badge: <Badge variant="outline">Off</Badge>, detail: role, clash };
  if (radio?.enabled === false) {
    return {
      badge: <Badge variant="warning">Wi-Fi is off</Badge>,
      detail: `Turn on the ${bandLabel(radio.band)} radio first.`,
      clash,
    };
  }
  if (iface?.up === true) {
    return { badge: <Badge variant="success">Ready</Badge>, detail: `Address ${ipv4(iface) ?? '—'}. ${role}`, clash };
  }
  // not the BSSID: while it is not joined, that is the radio's own address
  return data.link?.signal === undefined
    ? {
        badge: <Badge variant="warning">Not joined</Badge>,
        detail:
          'It is not in reach, or the password is wrong. The router tries again every few minutes, and your own Wi-Fi goes on.',
        clash,
      }
    : {
        badge: <Badge variant="warning">Waiting for an address</Badge>,
        detail: 'Joined. The network has not given an address yet.',
        clash,
      };
}

export function WifiUplinkCard({ busy = false, onChanged }: { busy?: boolean; onChanged?: () => void }): ReactElement | null {
  const { data, refresh } = usePoll(loadUplink, 10_000);
  const [draft, setDraft] = useState<UplinkDraft>();
  const [removing, setRemoving] = useState(false);
  const [refused, setRefused] = useState<string>();
  const close = useCallback(() => {
    setDraft(undefined);
    setRemoving(false);
    setRefused(undefined);
  }, []);
  const onApplied = useCallback(() => {
    close();
    refresh();
    onChanged?.();
  }, [close, refresh, onChanged]);
  const { state, apply, reset } = useApply(onApplied);
  const applying = state.phase === 'applying';
  const failed = refused ?? (state.phase === 'failed' ? state.message : undefined);

  // read again first: the config can have changed since the last poll
  const save = async (make: (c: UplinkConfigs) => Change[], failover: boolean): Promise<void> => {
    setRefused(undefined);
    try {
      await apply(make(await loadUplinkConfigs()), failover ? { after: ensureMwan3Running } : undefined);
    } catch (err) {
      setRefused(errorMessage(err));
    }
  };

  // a router without Wi-Fi has nothing to join with
  if (data === undefined || data.radios.length === 0) return null;
  const { saved } = data;
  const live = stateOf(data);
  const on = data.radios.some((r) => r.enabled);

  const open = (): void => {
    reset();
    setRefused(undefined);
    setDraft(saved ?? { radio: '', ssid: '', security: 'psk2', key: '', failover: data.service.installed });
  };

  return (
    <>
      {draft === undefined && !removing && <ApplyStatus state={state} />}
      <Card>
        <CardHeading
          title="Internet over Wi-Fi"
          description="Join another Wi-Fi network, such as your phone’s hotspot, as a backup for the main connection."
        />
        <CardContent className="flex flex-col gap-4">
          {saved !== undefined && live !== undefined && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3">
              <div className="min-w-0 flex-1 basis-60">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  <span className="min-w-0 break-words">{saved.ssid}</span>
                  {data.link?.signal !== undefined && <SignalBars dbm={data.link.signal} />}
                  {live.badge}
                </span>
                <span className="block text-sm text-muted-foreground">{live.detail}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={busy || applying} onClick={open}>
                  Change…
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || applying}
                  onClick={() => {
                    reset();
                    setRefused(undefined);
                    setRemoving(true);
                  }}
                >
                  Remove…
                </Button>
              </div>
            </div>
          )}
          {live?.clash !== undefined && (
            <Note tone="warning" icon={<TriangleAlertIcon />} title="Both networks use the same addresses">
              {saved?.ssid} and your own network ({live.clash}) have the same range. Give your own network another address on{' '}
              <a href={href('lan')} className="font-medium link">
                LAN
              </a>
              .
            </Note>
          )}
          {saved === undefined &&
            (on ? (
              <div>
                <Button type="button" size="sm" disabled={busy || applying} onClick={open}>
                  Join a network…
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Your Wi-Fi is off. Turn it on under{' '}
                <a href={href('wifi')} className="font-medium link">
                  Networks &amp; Radios
                </a>{' '}
                first.
              </p>
            ))}
        </CardContent>
      </Card>

      <Dialog
        open={draft !== undefined}
        onOpenChange={(next) => {
          if (!next && !applying) close();
        }}
      >
        {draft !== undefined && (
          <JoinDialog
            draft={draft}
            radios={data.radios.filter((r) => r.enabled)}
            canFailover={data.service.installed}
            isNew={saved === undefined}
            busy={applying}
            failed={failed}
            onChange={setDraft}
            onClose={close}
            onSave={() => {
              void save((c) => {
                const result = uplinkChanges(c, draft);
                if (!result.ok) throw new Error(result.error);
                return result.changes;
              }, draft.failover);
            }}
          />
        )}
      </Dialog>

      <Dialog
        open={removing}
        onOpenChange={(next) => {
          if (!next && !applying) close();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave {saved?.ssid}?</DialogTitle>
            <DialogDescription>
              The router forgets this network and its password. Your own Wi-Fi stays as it is.
            </DialogDescription>
          </DialogHeader>
          {failed !== undefined && <p className="text-sm text-destructive">{failed}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={applying} onClick={close}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={applying} onClick={() => void save(removeUplinkChanges, false)}>
              {applying && <LoaderCircleIcon className="animate-spin" />}
              {applying ? 'Leaving…' : 'Leave'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function JoinDialog({
  draft: d,
  radios,
  canFailover,
  isNew,
  busy,
  failed,
  onChange,
  onClose,
  onSave,
}: {
  draft: UplinkDraft;
  radios: readonly UplinkRadio[];
  canFailover: boolean;
  isNew: boolean;
  busy: boolean;
  failed: string | undefined;
  onChange: (next: UplinkDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const [heard, setHeard] = useState<Joinable[]>();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string>();
  const [byHand, setByHand] = useState(!isNew);
  const set = <K extends keyof UplinkDraft>(key: K, value: UplinkDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateUplink(d);
  const picked = heard?.find((n) => n.ssid === d.ssid && radios.some((r) => r.name === d.radio && r.band === n.band));
  const chosen = byHand || picked !== undefined;

  const scan = async (): Promise<void> => {
    setListening(true);
    setError(undefined);
    try {
      // a scan can miss a network that is there: listen twice before it says that nothing is
      let now = await listen();
      if (now.length === 0) now = await listen();
      setHeard((before) => [...now, ...(before ?? []).filter((n) => !now.some((x) => x.ssid === n.ssid && x.band === n.band))]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setListening(false);
    }
  };

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{isNew ? 'Join a Wi-Fi network' : 'Internet over Wi-Fi'}</DialogTitle>
        <DialogDescription>
          The firewall treats the other network as the internet. The main connection stays first.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="outline" disabled={listening || busy} onClick={() => void scan()}>
          {listening ? <LoaderCircleIcon className="animate-spin" /> : <SearchIcon />}
          {listening ? 'Listening…' : 'Look for networks'}
        </Button>
        {!byHand && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setByHand(true);
            }}
          >
            Type its name
          </Button>
        )}
        <span className="text-xs text-muted-foreground">Your Wi-Fi can pause for a few seconds.</span>
      </div>
      {error !== undefined && <p className="text-sm text-destructive">{error}</p>}

      {heard?.length === 0 && (
        <p className="text-sm text-muted-foreground">No other network was heard. A phone’s hotspot must be on and close by.</p>
      )}
      {heard !== undefined && heard.length > 0 && (
        <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border" aria-label="Networks in reach">
          {heard.map((n) => {
            const radio = radios.find((r) => r.band === n.band);
            const { security } = n;
            const usable = radio !== undefined && security !== undefined;
            return (
              <li key={`${n.band}/${n.ssid}`}>
                <button
                  type="button"
                  disabled={!usable || busy}
                  aria-pressed={n === picked}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/60 disabled:opacity-60 aria-pressed:bg-primary/10"
                  onClick={() => {
                    if (radio === undefined || security === undefined) return;
                    setByHand(false);
                    onChange({ ...d, radio: radio.name, ssid: n.ssid, security, key: n.ssid === d.ssid ? d.key : '' });
                  }}
                >
                  <SignalBars dbm={n.signal ?? undefined} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{n.ssid}</span>
                    <span className="block text-xs text-muted-foreground">
                      {bandLabel(n.band)} ·{' '}
                      {security === undefined ? 'needs a username, or is too old: can’t be joined here' : SECURITY[security]}
                    </span>
                  </span>
                  {security !== undefined && needsKey(security) && <LockIcon className="size-3.5 text-muted-foreground" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {chosen && (
        <div className="divide-y">
          {byHand && (
            <>
              <Field id="uplink-ssid" label="Network name" error={d.ssid === '' ? undefined : errors.ssid}>
                <Input
                  id="uplink-ssid"
                  autoComplete="off"
                  spellCheck={false}
                  value={d.ssid}
                  onChange={(e) => {
                    set('ssid', e.target.value);
                  }}
                />
              </Field>
              <Field id="uplink-radio" label="Band">
                <Select
                  value={d.radio}
                  onValueChange={(v) => {
                    set('radio', v);
                  }}
                >
                  <SelectTrigger id="uplink-radio">
                    <SelectValue placeholder="Choose" />
                  </SelectTrigger>
                  <SelectContent>
                    {radios.map((r) => (
                      <SelectItem key={r.name} value={r.name}>
                        {bandLabel(r.band)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="uplink-security" label="Security">
                <Select
                  value={d.security}
                  onValueChange={(v) => {
                    if (v in SECURITY) set('security', v as Security);
                  }}
                >
                  <SelectTrigger id="uplink-security">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SECURITY) as Security[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {SECURITY[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </>
          )}
          {needsKey(d.security) && (
            <Field
              id="uplink-key"
              label={byHand ? 'Password' : `Password of ${d.ssid}`}
              error={d.key === '' ? undefined : errors.key}
            >
              <Input
                id="uplink-key"
                type="password"
                autoComplete="off"
                value={d.key}
                aria-invalid={d.key !== '' && errors.key !== undefined}
                onChange={(e) => {
                  set('key', e.target.value);
                }}
              />
            </Field>
          )}
          <Field
            id="uplink-failover"
            label="Switch over by itself"
            {...explain(
              canFailover
                ? 'Multi-WAN tests both connections, and moves traffic to the Wi-Fi network when the main one stops answering, also while its cable is in. Without this, it takes over only when the main connection loses its link or address. IPv6 is not backed up.'
                : 'This needs Multi-WAN. Install it on its page first. Without it, the Wi-Fi network takes over only when the main connection loses its link or address.',
              ['mwan3', 'network.wwan.metric'],
              canFailover ? { recommended: 'on' } : undefined,
            )}
          >
            <Switch
              id="uplink-failover"
              checked={d.failover && canFailover}
              disabled={!canFailover}
              onCheckedChange={(v) => {
                set('failover', v);
              }}
            />
          </Field>
        </div>
      )}
      {chosen && (
        <Note tone="info" icon={<InfoIcon />} title="Your own Wi-Fi on this band follows it">
          One radio has one channel, so your Wi-Fi on this band moves to the channel of the other network. The other bands stay as
          they are.
        </Note>
      )}
      {failed !== undefined && <p className="text-sm text-destructive">{failed}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={busy || !chosen || Object.keys(errors).length > 0} onClick={onSave}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          {busy ? 'Joining…' : isNew ? 'Join' : 'Save'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
