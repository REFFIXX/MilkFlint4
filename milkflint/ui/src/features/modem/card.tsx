// The USB modem card, on the Internet page and on Multi-WAN: what is plugged
// in, whether it is connected, and the dialog that makes it the backup.
import { InfoIcon, LoaderCircleIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { MoreSettings } from '@/components/more-settings';
import { NeedsPackage } from '@/components/needs-package';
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
import { errorMessage } from '@/lib/utils';
import { ensureMwan3Running, loadConfigs, loadModem, type ModemData, type ModemDevice, pairIphone } from './api';
import {
  deviceOf,
  draftFor,
  isDialled,
  MODEM,
  type ModemDraft,
  type ModemProto,
  modemChanges,
  modemError,
  removeModemChanges,
  savedModem,
  uplinkOf,
  usedBy,
  validateModem,
} from './model';

const KINDS: Record<ModemProto, string> = {
  dhcp: 'Phone or router modem',
  qmi: 'QMI modem',
  mbim: 'MBIM modem',
};

function nameOf(d: ModemDevice | undefined): string {
  if (d === undefined) return 'USB modem';
  const name = d.product.toLowerCase().startsWith(d.maker.toLowerCase()) ? d.product : `${d.maker} ${d.product}`;
  return name.trim() === '' ? `USB modem ${d.usb_id}` : name.trim();
}

function Row({
  name,
  detail,
  badge,
  children,
}: {
  name: string;
  detail: ReactNode;
  badge?: ReactNode;
  children?: ReactNode;
}): ReactElement {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          <span className="min-w-0 break-words">{name}</span>
          {badge}
        </span>
        <span className="block text-sm text-muted-foreground">{detail}</span>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

/** The modem that is set up: connected or why not, and whether Multi-WAN switches to it. */
function savedState(
  data: ModemData,
  saved: ModemDraft,
  present: boolean,
): { badge: ReactElement; detail: string; clash: string | undefined } {
  const uplink = data.interfaces.find((i) => i.interface === uplinkOf(saved.proto));
  const parent = data.interfaces.find((i) => i.interface === MODEM);
  const address = uplink?.['ipv4-address']?.[0];
  const locals = localIpv4Subnets(data.interfaces);
  const clash =
    address === undefined
      ? undefined
      : locals.find((s) => inAnySubnet(address.address, [s]) || inAnySubnet(s.address, [{ name: MODEM, ...address }]))?.name;
  const role = !saved.failover
    ? 'Used only when the main connection has no link or address.'
    : data.service.running
      ? 'Multi-WAN switches to it when the main connection stops answering.'
      : 'Multi-WAN is off, so it is used only when the main connection has no link or address.';
  if (!present) {
    return { badge: <Badge variant="warning">Not plugged in</Badge>, detail: `It connects when you plug it in. ${role}`, clash };
  }
  if (uplink?.up === true) {
    return { badge: <Badge variant="success">Ready</Badge>, detail: `Address ${ipv4(uplink) ?? '—'}. ${role}`, clash };
  }
  const error = modemError(parent?.errors?.[0]?.code);
  return error === undefined
    ? {
        badge: <Badge variant="warning">Connecting…</Badge>,
        detail: isDialled(saved.proto)
          ? 'The modem is looking for its network. This can take a minute.'
          : 'Waiting for an address. On a phone, check that USB tethering or Personal Hotspot is still on.',
        clash,
      }
    : { badge: <Badge variant="destructive">Not connected</Badge>, detail: error, clash };
}

export function UsbModemCard({ busy = false, onChanged }: { busy?: boolean; onChanged?: () => void }): ReactElement {
  const { data, error, refresh } = usePoll(loadModem, 10_000);
  const [draft, setDraft] = useState<ModemDraft>();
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

  const open = (next: ModemDraft): void => {
    reset();
    setRefused(undefined);
    setDraft(next);
  };

  // read again first: the config can have changed since the last poll
  const save = async (make: (configs: ModemData['configs']) => Change[], failover: boolean): Promise<void> => {
    setRefused(undefined);
    try {
      const changes = make(await loadConfigs());
      await apply(changes, failover ? { after: ensureMwan3Running } : undefined);
    } catch (err) {
      setRefused(errorMessage(err));
    }
  };

  const saved = data === undefined ? undefined : savedModem(data.configs);
  const devices = data?.status.devices ?? [];
  const current = saved === undefined ? undefined : devices.find((d) => d.proto === saved.proto && deviceOf(d) === saved.device);
  const others = devices.filter((d) => d !== current);
  const live = data === undefined || saved === undefined ? undefined : savedState(data, saved, current !== undefined);

  return (
    <>
      {draft === undefined && !removing && <ApplyStatus state={state} />}
      <Card>
        <CardHeading title="USB modem or phone" description="A mobile connection in a USB port, as a backup for the main one." />
        <CardContent className="flex flex-col gap-4">
          {data === undefined ? (
            <p className="text-sm text-muted-foreground">
              {error === undefined ? 'Reading the USB ports…' : `Couldn’t read the USB ports: ${errorMessage(error)}`}
            </p>
          ) : (
            <>
              {(saved !== undefined || others.length > 0) && (
                <ul className="flex flex-col divide-y border-y">
                  {saved !== undefined && live !== undefined && (
                    <Row name={nameOf(current)} badge={live.badge} detail={live.detail}>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy || applying}
                        onClick={() => {
                          open(saved);
                        }}
                      >
                        Settings…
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
                    </Row>
                  )}
                  {others.map((d) => {
                    const user = usedBy(data.configs.network, d);
                    return (
                      <Row
                        key={d.netdev}
                        name={nameOf(d)}
                        detail={
                          user !== undefined
                            ? `${KINDS[d.proto]} · ${d.netdev} · already used by the interface ${user}`
                            : current !== undefined
                              ? `${KINDS[d.proto]} · ${d.netdev} · only one modem at a time can be the backup`
                              : `${KINDS[d.proto]} · ${d.netdev}`
                        }
                      >
                        {user === undefined && current === undefined && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || applying}
                            onClick={() => {
                              open(draftFor(d, saved));
                            }}
                          >
                            {saved === undefined ? 'Use as backup…' : 'Use this one instead…'}
                          </Button>
                        )}
                      </Row>
                    );
                  })}
                </ul>
              )}
              {live?.clash !== undefined && (
                <Note tone="warning" icon={<TriangleAlertIcon />} title="Same address range as your own network">
                  The modem and the network {live.clash} use the same addresses, so the backup can’t work. Change the address
                  range of one of them.
                </Note>
              )}
              {data.status.iphone && (
                <Iphone
                  pairing={data.status.pairing}
                  ready={devices.some((d) => d.product.includes('iPhone'))}
                  onDone={refresh}
                />
              )}
              {devices.length === 0 && saved === undefined && (
                <p className="text-sm text-muted-foreground">
                  No modem found. Plug in a USB modem, an Android phone with USB tethering turned on, or an iPhone with Personal
                  Hotspot. It shows here within a few seconds.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={draft !== undefined}
        onOpenChange={(next) => {
          if (!next && !applying) close();
        }}
      >
        {draft !== undefined && (
          <ModemDialogBody
            draft={draft}
            isNew={saved === undefined}
            missingDialer={
              data !== undefined && isDialled(draft.proto) && !data.status.dialers[draft.proto === 'qmi' ? 'qmi' : 'mbim']
            }
            busy={applying}
            failed={failed}
            onChange={setDraft}
            onClose={close}
            onSave={() => {
              void save((configs) => {
                const result = modemChanges(configs, draft);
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
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove the backup connection?</DialogTitle>
            <DialogDescription>
              The router stops using the USB modem and forgets its settings, including the SIM PIN. Multi-WAN stays as it is. If
              you have no other backup connection, you can turn it off on the Multi-WAN page.
            </DialogDescription>
          </DialogHeader>
          {failed !== undefined && <p className="text-sm text-destructive">{failed}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={applying} onClick={close}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={applying}
              onClick={() => {
                void save(removeModemChanges, false);
              }}
            >
              {applying && <LoaderCircleIcon className="animate-spin" />}
              {applying ? 'Removing…' : 'Remove'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** An iPhone in the port: it is only used once the router may pair with it, and it trusts the router. */
function Iphone({
  pairing,
  ready,
  onDone,
}: {
  pairing: ModemData['status']['pairing'];
  /** its network device is there */
  ready: boolean;
  onDone: () => void;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = async (on: boolean): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      await pairIphone(on);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
    onDone();
  };
  const failed = error !== '' && (
    <p role="alert" className="mt-2 text-destructive">
      {error}
    </p>
  );
  if (pairing === 'missing')
    return (
      <NeedsPackage
        page="iphone"
        name="iPhone support"
        what="It lets an iPhone in the USB port be your backup internet."
        onDone={onDone}
      >
        <Note tone="info" icon={<InfoIcon />} title="An iPhone is connected">
          This firmware has no support for it. Install a newer version.
        </Note>
      </NeedsPackage>
    );
  if (pairing === 'off')
    return (
      <Note tone="info" icon={<InfoIcon />} title="An iPhone is connected">
        <p>Its mobile internet can be your backup. The iPhone asks you to trust the router first.</p>
        {failed}
        <Button type="button" size="sm" className="mt-3" disabled={busy} onClick={() => void set(true)}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          Use this iPhone
        </Button>
      </Note>
    );
  return (
    <Note tone="info" icon={<InfoIcon />} title="On the iPhone">
      <ol className="list-decimal pl-5">
        <li>Unlock it, and tap Trust when it asks. Type its passcode.</li>
        <li>Turn on Settings, Personal Hotspot, Allow Others to Join.</li>
        <li>{ready ? 'Choose it in the list above.' : 'It then shows in this list. If not, unplug it and plug it in again.'}</li>
      </ol>
      {failed}
      <Button type="button" size="sm" variant="outline" className="mt-3" disabled={busy} onClick={() => void set(false)}>
        Stop using iPhones
      </Button>
    </Note>
  );
}

function ModemDialogBody({
  draft: d,
  isNew,
  missingDialer,
  busy,
  failed,
  onChange,
  onClose,
  onSave,
}: {
  draft: ModemDraft;
  isNew: boolean;
  missingDialer: boolean;
  busy: boolean;
  failed: string | undefined;
  onChange: (next: ModemDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof ModemDraft>(key: K, value: ModemDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateModem(d);
  const invalid = missingDialer || Object.keys(errors).length > 0;
  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{isNew ? 'Use as backup connection' : 'Backup connection'}</DialogTitle>
        <DialogDescription>
          The modem joins the internet side of the firewall, like the WAN port. The main connection stays first.
        </DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {isDialled(d.proto) && (
          <>
            <Field
              id="modem-apn"
              label="APN"
              {...explain(
                'The name of your provider’s mobile network. It is on the provider’s website, or in the settings of a phone with the same SIM.',
                ['network.modem.apn'],
              )}
              // an empty field is not a mistake yet
              error={d.apn === '' ? undefined : errors.apn}
            >
              <Input
                id="modem-apn"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                placeholder="internet"
                value={d.apn}
                aria-invalid={d.apn !== '' && errors.apn !== undefined}
                onChange={(e) => {
                  set('apn', e.target.value);
                }}
              />
            </Field>
            <Field
              id="modem-pin"
              label="SIM PIN"
              {...explain(
                'Leave blank if the SIM has none. A SIM locks after three wrong PINs. The PIN is saved on the router and in its backups.',
                ['network.modem.pincode'],
              )}
              error={errors.pin}
            >
              <Input
                id="modem-pin"
                type="password"
                className="max-w-32 tabular"
                inputMode="numeric"
                autoComplete="off"
                value={d.pin}
                aria-invalid={errors.pin !== undefined}
                onChange={(e) => {
                  set('pin', e.target.value.trim());
                }}
              />
            </Field>
          </>
        )}
        {d.proto === 'mbim' && (
          <Field
            id="modem-roaming"
            label="Allow roaming"
            {...explain(
              'Connect on another provider’s network too. Some low-cost providers need this at home. Abroad it can cost extra.',
              ['network.modem.allow_roaming', 'network.modem.allow_partner'],
            )}
          >
            <Switch
              id="modem-roaming"
              checked={d.roaming}
              onCheckedChange={(v) => {
                set('roaming', v);
              }}
            />
          </Field>
        )}
        <Field
          id="modem-failover"
          label="Switch over by itself"
          {...explain(
            'Multi-WAN tests both connections, and moves traffic to the modem when the main one stops answering. The tests use up to about 30 MB of mobile data a month. Without this, the modem takes over only when the WAN port loses its link or address. IPv6 is not backed up. A download or call that started on the modem can stay there after the main connection is back.',
            ['mwan3.modem', 'network.modem.metric'],
            { recommended: 'on' },
          )}
        >
          <Switch
            id="modem-failover"
            checked={d.failover}
            onCheckedChange={(v) => {
              set('failover', v);
            }}
          />
        </Field>
        {isDialled(d.proto) && (
          <MoreSettings
            summary={d.auth === 'none' ? undefined : `Sign-in ${d.auth.toUpperCase()}`}
            forceOpen={errors.username !== undefined}
          >
            <Field
              id="modem-auth"
              label="Sign-in"
              {...explain('Only when your provider gives a username and password with the APN.', ['network.modem.auth'])}
            >
              <Select
                value={d.auth}
                onValueChange={(v) => {
                  set('auth', v === 'pap' || v === 'chap' ? v : 'none');
                }}
              >
                <SelectTrigger id="modem-auth">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="pap">PAP</SelectItem>
                  <SelectItem value="chap">CHAP</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {d.auth !== 'none' && (
              <>
                <Field id="modem-username" label="Username" error={errors.username}>
                  <Input
                    id="modem-username"
                    autoComplete="off"
                    spellCheck={false}
                    value={d.username}
                    aria-invalid={errors.username !== undefined}
                    onChange={(e) => {
                      set('username', e.target.value);
                    }}
                  />
                </Field>
                <Field id="modem-password" label="Password">
                  <Input
                    id="modem-password"
                    type="password"
                    autoComplete="off"
                    value={d.password}
                    onChange={(e) => {
                      set('password', e.target.value);
                    }}
                  />
                </Field>
              </>
            )}
          </MoreSettings>
        )}
      </div>
      {missingDialer && (
        <p className="text-sm text-destructive">This firmware has no support for this kind of modem. Install a newer version.</p>
      )}
      {errors.device !== undefined && <p className="text-sm text-destructive">{errors.device}</p>}
      {failed !== undefined && <p className="text-sm text-destructive">{failed}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          {busy ? 'Saving…' : isNew ? 'Use as backup' : 'Save'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
