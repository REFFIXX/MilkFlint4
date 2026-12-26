// Wi-Fi roaming: 802.11r/k/v on AP SSIDs plus usteer for neighbour steering.
import { InfoIcon } from 'lucide-react';
import { type ReactElement, useCallback, useId, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { MoreSettings } from '@/components/more-settings';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getBoard } from '@/lib/api/system';
import { getConfig } from '@/lib/api/uci';
import { bandOf } from '@/lib/api/wireless';
import { getRoamingStatus, reloadRoaming } from './api';
import { supports25RoamingMesh } from './compat';
import {
  listApIfaces,
  mloApIfaces,
  type RoamingForm,
  otherAccessPoints,
  ownNames,
  readForm,
  smoothState,
  toChanges,
  unusual,
  validateMobilityDomain,
  validateSelection,
  withSmooth,
} from './model';

interface Data {
  form: RoamingForm;
  wireless: Awaited<ReturnType<typeof getConfig>>;
  usteer: Awaited<ReturnType<typeof getConfig>>;
  milkflint: Awaited<ReturnType<typeof getConfig>>;
  compatible: boolean;
  versionLabel: string;
}

async function load(): Promise<Data> {
  const [wireless, usteer, milkflint, board] = await Promise.all([
    getConfig('wireless'),
    getConfig('usteer').catch(() => []),
    getConfig('milkflint').catch(() => []),
    getBoard().catch(() => undefined),
  ]);
  const dist = board?.release?.distribution ?? 'OpenWrt';
  const ver = board?.release?.version ?? '?';
  return {
    form: readForm(wireless, usteer, milkflint),
    wireless,
    usteer,
    milkflint,
    compatible: supports25RoamingMesh(board),
    versionLabel: `${dist} ${ver}`,
  };
}

export function WifiRoamingPage(): ReactElement {
  const id = useId();
  const { data, error, reload, loading } = useLoad(load);
  const [form, setForm] = useState<RoamingForm | undefined>();
  const current = form ?? data?.form;
  const { state, apply, reset } = useApply(() => {
    setForm(undefined);
    void reloadRoaming().finally(() => {
      reload();
    });
  });
  const status = usePoll(getRoamingStatus, 8000, data !== undefined ? 'on' : 'off').data;

  const dirty = useMemo(() => {
    if (data === undefined || current === undefined) return false;
    return JSON.stringify(current) !== JSON.stringify(data.form);
  }, [current, data]);

  const set = useCallback(
    <K extends keyof RoamingForm>(key: K, value: RoamingForm[K]) => {
      setForm((prev) => {
        const base = prev ?? data?.form;
        if (base === undefined) return prev;
        return { ...base, [key]: value };
      });
    },
    [data?.form],
  );

  const domainError = current === undefined ? undefined : validateMobilityDomain(current.mobilityDomain);
  const selectionError = current === undefined ? undefined : validateSelection(current);
  const aps = data === undefined ? [] : listApIfaces(data.wireless);
  const mloAps = data === undefined ? [] : mloApIfaces(data.wireless);

  if (error !== undefined && data === undefined) {
    return (
      <>
        <PageHeader title="Wi-Fi Roaming" description="Fast handoff between this router and your access points." />
        <LoadError
          error={error}
          retry={() => {
            reload();
          }}
        />
      </>
    );
  }
  if (data === undefined || current === undefined) {
    return (
      <>
        <PageHeader title="Wi-Fi Roaming" description="Fast handoff between this router and your access points." />
        <FormSkeleton />
      </>
    );
  }

  const smooth = smoothState(current);
  const others = otherAccessPoints(status?.neighbors ?? [], ownNames(data.wireless));

  return (
    <>
      <PageHeader title="Wi-Fi Roaming" description="Seamless handoff between this router and your access points." />

      {!data.compatible && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>OpenWrt 25.x required</AlertTitle>
          <AlertDescription>
            <p>
              Roaming packages target OpenWrt 25.x (or MilkFlint4 on main). This device reports{' '}
              <code className="font-mono">{data.versionLabel}</code>.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-4 pb-24">
        <Card>
          <CardHeading
            title="Smooth roaming"
            description="Phones and laptops keep their connection when you walk from one access point to the next."
          />
          <CardContent className="flex flex-col gap-1">
            <Field
              id={`${id}-smooth`}
              label="Smooth roaming"
              {...explain(
                'One switch for everything that makes the change between access points quick. It turns on Fast Transition (802.11r), neighbour reports (802.11k), hints to change (802.11v), and steering (usteer) on all your networks, except the guest networks. If an old device can no longer join, turn off Fast Transition under More settings.',
                [
                  'wireless.@wifi-iface.ieee80211r',
                  'wireless.@wifi-iface.ieee80211k',
                  'wireless.@wifi-iface.bss_transition',
                  'usteer.@usteer[-1].enabled',
                ],
                { recommended: 'On when you have more than one access point' },
              )}
              status={
                smooth === 'on' ? (
                  <Badge variant="success">On</Badge>
                ) : smooth === 'custom' ? (
                  <Badge variant="info">Partly on</Badge>
                ) : (
                  <Badge variant="secondary">Off</Badge>
                )
              }
            >
              <Switch
                id={`${id}-smooth`}
                checked={smooth !== 'off'}
                onCheckedChange={(v) => {
                  setForm(withSmooth(current, v));
                }}
              />
            </Field>
            {smooth === 'custom' && (
              <Note tone="info" icon={<InfoIcon />} className="py-2">
                <p>
                  Only some parts are on ({unusual(current)}).{' '}
                  <button
                    type="button"
                    className="cursor-pointer font-medium link underline-offset-4"
                    onClick={() => {
                      setForm(withSmooth(current, true));
                    }}
                  >
                    Turn on all of them
                  </button>
                </p>
              </Note>
            )}
            {status?.wpadFull === false && (
              <p className="text-sm text-warning">
                Full wpad was not detected. 802.11k may be missing — this image should ship wpad-mbedtls.
              </p>
            )}
            {mloAps.length > 0 && (
              <Note tone="info" icon={<InfoIcon />} className="py-2">
                {mloAps.map((ap) => ap.ssid).join(', ')} (Multi-Link) is left as it is: roaming settings are not written to it.
                Its devices already move between its bands without reconnecting.
              </Note>
            )}
            <MoreSettings
              summary={unusual(current)}
              forceOpen={domainError !== undefined || selectionError !== undefined}
              className="mt-2"
            >
              <Field
                id={`${id}-r`}
                label="Fast Transition (802.11r)"
                {...explain(
                  'Lets phones and laptops re-authenticate in a flash when they move between APs, instead of a full login each time. Recommended: turn this On for every AP that shares this SSID, and leave the roaming ID empty everywhere.',
                  ['wireless.@wifi-iface.ieee80211r', 'wireless.@wifi-iface.mobility_domain'],
                )}
                status={current.ieee80211r ? <Badge variant="success">On</Badge> : <Badge variant="secondary">Off</Badge>}
              >
                <Switch
                  id={`${id}-r`}
                  checked={current.ieee80211r}
                  onCheckedChange={(v) => {
                    set('ieee80211r', v);
                  }}
                />
              </Field>

              <Field
                id={`${id}-md`}
                label="Roaming ID (mobility domain)"
                {...explain(
                  'Leave it empty: OpenWrt makes it from your Wi-Fi name, so it is the same on each access point with that name. Fill it in only when an access point needs one typed in: four hex digits, the same on every access point.',
                  ['wireless.@wifi-iface.mobility_domain'],
                  { recommended: 'Empty' },
                )}
                error={domainError}
              >
                <Input
                  id={`${id}-md`}
                  value={current.mobilityDomain}
                  maxLength={4}
                  placeholder="Automatic"
                  className="max-w-[8rem] font-mono"
                  disabled={!current.ieee80211r}
                  onChange={(e) => {
                    set('mobilityDomain', e.target.value.toLowerCase());
                  }}
                  aria-invalid={domainError !== undefined}
                />
              </Field>

              <Field
                id={`${id}-ft`}
                label="FT over distribution system"
                {...explain(
                  'Sends the handshake for the change over the network between your access points instead of over the air. Off is what OpenWrt uses, and it works with the most devices.',
                  ['wireless.@wifi-iface.ft_over_ds'],
                  { recommended: 'Off' },
                )}
              >
                <Switch
                  id={`${id}-ft`}
                  checked={current.ftOverDs}
                  disabled={!current.ieee80211r}
                  onCheckedChange={(v) => {
                    set('ftOverDs', v);
                  }}
                />
              </Field>

              <Field
                id={`${id}-k`}
                label="Neighbour reports (802.11k)"
                {...explain(
                  'Lets each AP tell clients about nearby APs so they scan less and switch sooner. Recommended: On. Needs full wpad and works best with usteer steering below.',
                  ['wireless.@wifi-iface.ieee80211k'],
                )}
                status={current.ieee80211k ? <Badge variant="success">On</Badge> : <Badge variant="secondary">Off</Badge>}
              >
                <Switch
                  id={`${id}-k`}
                  checked={current.ieee80211k}
                  onCheckedChange={(v) => {
                    set('ieee80211k', v);
                  }}
                />
              </Field>

              <Field
                id={`${id}-v`}
                label="BSS transition (802.11v)"
                {...explain(
                  'Lets the network suggest a better AP when signal or load is poor. Recommended: On when you also run usteer. Harmless if a phone ignores the hint.',
                  ['wireless.@wifi-iface.bss_transition'],
                )}
                status={current.bssTransition ? <Badge variant="success">On</Badge> : <Badge variant="secondary">Off</Badge>}
              >
                <Switch
                  id={`${id}-v`}
                  checked={current.bssTransition}
                  onCheckedChange={(v) => {
                    set('bssTransition', v);
                  }}
                />
              </Field>
              <Field
                id={`${id}-all`}
                label="All AP networks"
                error={selectionError}
                {...explain(
                  'Writes the same roaming settings to every AP interface on this router except the guest networks and the Multi-Link (MLO) network. Recommended: On for a single household SSID. Turn Off only when you want roaming on some SSIDs and not others.',
                  ['wireless.@wifi-iface'],
                )}
              >
                <Switch
                  id={`${id}-all`}
                  checked={current.applyAll}
                  onCheckedChange={(v) => {
                    set('applyAll', v);
                  }}
                />
              </Field>
              {!current.applyAll && (
                <div className="flex flex-col gap-2 py-2">
                  {aps.length === 0 && <p className="text-sm text-muted-foreground">No AP interfaces found yet.</p>}
                  {aps.map((ap) => {
                    const checked = current.selected.includes(ap.name);
                    return (
                      <label key={ap.name} className="flex items-center gap-3 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={checked}
                          onChange={(e) => {
                            const on = e.target.checked;
                            set(
                              'selected',
                              on ? [...new Set([...current.selected, ap.name])] : current.selected.filter((n) => n !== ap.name),
                            );
                          }}
                        />
                        <span className="font-medium text-foreground">{ap.ssid !== '' ? ap.ssid : ap.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">{ap.name}</span>
                        {ap.disabled && <Badge variant="secondary">Off</Badge>}
                      </label>
                    );
                  })}
                </div>
              )}
              <Field
                id={`${id}-usteer`}
                label="Steering (usteer)"
                {...explain(
                  'Asks a phone or laptop with a weak signal to move, once another access point hears it clearly better. It only asks, so nothing loses its connection. Recommended: On for homes with more than one access point. The others need the same Wi-Fi name and roaming settings, and should run usteer too. Do not also run dawn.',
                  ['usteer.@usteer[-1].enabled', 'usteer.@usteer[-1].roam_scan_snr', 'usteer.@usteer[-1].aggressiveness'],
                )}
                status={
                  status?.usteerRunning === true ? (
                    <Badge variant="success">Running</Badge>
                  ) : current.usteer ? (
                    <Badge variant="secondary">Configured</Badge>
                  ) : (
                    <Badge variant="secondary">Off</Badge>
                  )
                }
              >
                <Switch
                  id={`${id}-usteer`}
                  checked={current.usteer}
                  onCheckedChange={(v) => {
                    set('usteer', v);
                  }}
                />
              </Field>
            </MoreSettings>
          </CardContent>
        </Card>

        <Card>
          <CardHeading
            title="Your other access points"
            description="What to set on each of them, and which ones this router sees."
          />
          <CardContent className="flex flex-col gap-4 text-sm">
            <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
              <li>Give it the same Wi-Fi name, password, and security as this router.</li>
              <li>
                <strong className="text-foreground">MilkFlint:</strong> open this page on it and turn on Smooth roaming. Under
                More settings, its roaming ID must be the same as here:{' '}
                {current.mobilityDomain === '' ? 'empty' : <code className="font-mono">{current.mobilityDomain}</code>}.
              </li>
              <li>
                <strong className="text-foreground">Other OpenWrt:</strong> turn on 802.11r Fast Transition for its Wi-Fi network,
                with the mobility domain{' '}
                {current.mobilityDomain === '' ? 'left empty' : <code className="font-mono">{current.mobilityDomain}</code>}. For
                steering, install <code className="font-mono">usteer</code> too.
              </li>
            </ol>
            {status?.usteerRunning !== true ? (
              <p className="text-muted-foreground">Turn on Smooth roaming here to see them.</p>
            ) : others.length === 0 ? (
              <p className="text-muted-foreground">
                None seen yet. That is normal with one router. An access point shows here when it is on the same network and runs
                usteer.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border" aria-label="Access points">
                {others.map((o) => (
                  <li key={o.key} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium">{o.ssid}</span>
                      <span className="text-xs text-muted-foreground">
                        {o.host}
                        {bandOf(o.freq) === undefined ? '' : ` · ${bandOf(o.freq) ?? ''}`}
                      </span>
                    </span>
                    {o.sameName ? (
                      <Badge variant="success">Same Wi-Fi name</Badge>
                    ) : (
                      <Badge variant="warning">Another Wi-Fi name</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <ApplyStatus state={state} />
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={loading || domainError !== undefined || selectionError !== undefined || !data.compatible}
        onSave={() => {
          if (domainError !== undefined || selectionError !== undefined || !data.compatible) return;
          void apply(toChanges(current, data.wireless, data.usteer, data.milkflint));
        }}
        onRevert={() => {
          setForm(undefined);
          reset();
        }}
      />
    </>
  );
}
