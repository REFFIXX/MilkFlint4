// Flow offload, OpenWrt packet steering, CPU governor, TCP congestion control,
// and conntrack limit with live kernel readback so enabled settings are verified.
// Wireless Ethernet Dispatch is not offered: it is not a Flint 4 default.
import { type ReactElement, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { ApplyState } from '@/hooks/use-apply';
import { withUndo } from '@/lib/undo';
import { useLoad } from '@/hooks/use-load';
import { formatNumber } from '@/lib/format';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { type Fan, fanSchema } from './fan';
import { FanCard } from './fan-card';
import { applyFlowChoice, CONNTRACK_PRESETS, hardwareAllowed, steeringValue } from './model';

const schema = z.object({
  flow: z.boolean(),
  flowHw: z.boolean(),
  flowActive: z.boolean().optional(),
  steering: z.string(),
  governor: z.string(),
  governors: z.array(z.string()).default([]),
  tcpCc: z.string().optional(),
  tcpCcs: z.array(z.string()).default([]),
  conntrackMax: z.number().optional(),
  conntrackCount: z.number().optional(),
  conntrackSetting: z.string().optional(),
  sqmOn: z.boolean(),
  blocked: z.boolean().optional(),
  warnings: z.array(z.string()).optional(),
  fan: fanSchema.nullish(),
});

type TuningStatus = z.output<typeof schema>;

function loadStatus(): Promise<TuningStatus> {
  return call('milkflint.tuning', 'status', {}, schema);
}

export function TuningPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadStatus);
  const [latest, setLatest] = useState<TuningStatus>();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [edit, setEdit] = useState<TuningStatus>();
  const [savedFan, setSavedFan] = useState<Fan>();

  const live = latest ?? data;
  const form = edit ?? live;
  const dirty =
    live !== undefined &&
    form !== undefined &&
    (form.flow !== live.flow ||
      form.flowHw !== live.flowHw ||
      steeringValue(form.steering) !== steeringValue(live.steering) ||
      form.governor !== live.governor ||
      (form.tcpCc ?? '') !== (live.tcpCc ?? '') ||
      (form.conntrackSetting ?? '') !== (live.conntrackSetting ?? ''));

  const save = async (): Promise<void> => {
    if (form === undefined) return;
    setBusy(true);
    setToast({ phase: 'applying' });
    try {
      const flowPair = applyFlowChoice({ flow: form.flow, flowHw: form.flowHw }, {}, form.sqmOn);
      const govChanged = live !== undefined && form.governor !== live.governor;
      const ccChanged = live !== undefined && (form.tcpCc ?? '') !== (live.tcpCc ?? '');
      const ctChanged = live !== undefined && (form.conntrackSetting ?? '') !== (live.conntrackSetting ?? '');
      const next = await withUndo(['network', 'firewall'], () =>
        call(
          'milkflint.tuning',
          'apply',
          {
            flow: flowPair.flow,
            flowHw: hardwareAllowed(flowPair.flowHw, form.sqmOn) ? flowPair.flowHw : false,
            steering: steeringValue(form.steering),
            ...(govChanged ? { governor: form.governor } : {}),
            ...(ccChanged ? { tcpCc: form.tcpCc ?? '' } : {}),
            ...(ctChanged ? { setConntrack: true, conntrackSetting: form.conntrackSetting ?? '' } : {}),
          },
          schema,
        ),
      );
      setLatest(next);
      setEdit(undefined);
      const msgs: string[] = [];
      if (next.blocked === true) msgs.push('Hardware flow offload stays off while Smart Queue is on.');
      if (next.warnings !== undefined && next.warnings.length > 0) msgs.push(...next.warnings);
      if (next.flowActive !== undefined && next.flowActive !== next.flow) {
        msgs.push('Firewall flowtable state did not match the saved setting yet — reload or check Firewall logs.');
      }
      if (msgs.length > 0) {
        setToast({
          phase: 'failed',
          tone: 'warning',
          title: 'Saved with warnings',
          hint: 'Some live kernel states differed from what was saved.',
          message: msgs.join(' '),
        });
      } else {
        setToast({ phase: 'done', nothingChanged: false, note: 'Applied and verified against the running router.' });
      }
    } catch (err) {
      setToast({
        phase: 'failed',
        message: errorMessage(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const set = (patch: Partial<TuningStatus>): void => {
    if (form === undefined) return;
    setToast({ phase: 'idle' });
    setEdit({ ...form, ...patch });
  };

  const ctValue = form?.conntrackSetting !== undefined && form.conntrackSetting !== '' ? form.conntrackSetting : 'auto';
  const govOptions =
    form === undefined ? [] : form.governors.length > 0 ? form.governors : [form.governor !== '' ? form.governor : 'schedutil'];
  const govValue =
    form === undefined ? 'schedutil' : govOptions.includes(form.governor) ? form.governor : (govOptions[0] ?? 'schedutil');
  const ccOptions =
    form === undefined
      ? []
      : form.tcpCcs.length > 0
        ? form.tcpCcs
        : [form.tcpCc !== undefined && form.tcpCc !== '' ? form.tcpCc : 'cubic'];
  const ccValue =
    form === undefined
      ? 'cubic'
      : form.tcpCc !== undefined && ccOptions.includes(form.tcpCc)
        ? form.tcpCc
        : (ccOptions[0] ?? 'cubic');
  const ctHasCustom = ctValue !== 'auto' && !CONNTRACK_PRESETS.some((p) => p.value === ctValue);

  return (
    <>
      <PageHeader
        title="Performance Tuning"
        description="How the Flint 4 moves packets and tunes kernel defaults. Live readbacks confirm what is actually running right now."
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        {error !== undefined && live === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || form === undefined ? (
          <FormSkeleton />
        ) : (
          <Card>
            <CardContent className="flex flex-col gap-2">
              <Field
                id="tune-flow"
                label="Software flow offloading"
                {...explain(
                  'Established connections take a shortcut through the router. Uses less CPU at high speed while keeping Smart Queue working.',
                  ['firewall.@defaults[0].flow_offloading'],
                  { recommended: 'On' },
                )}
              >
                <div className="flex items-center gap-3">
                  {live?.flowActive !== undefined && (
                    <Badge variant={live.flowActive !== live.flow ? 'warning' : live.flowActive ? 'success' : 'outline'}>
                      Live: {live.flowActive ? 'flowtable active' : 'off'}
                    </Badge>
                  )}
                  <Switch
                    id="tune-flow"
                    checked={form.flow}
                    disabled={busy}
                    onCheckedChange={(v) => {
                      const pair = applyFlowChoice({ flow: form.flow, flowHw: form.flowHw }, { flow: v }, form.sqmOn);
                      set(pair);
                    }}
                  />
                </div>
              </Field>
              <Field
                id="tune-hw"
                label="Hardware flow offloading"
                {...explain(
                  'The Ethernet chip forwards established connections itself. Requires Software flow offloading and stays off while Smart Queue is on. Wireless Ethernet Dispatch is not used on this image.',
                  ['firewall.@defaults[0].flow_offloading_hw'],
                  { recommended: 'Off (required for Smart Queue)' },
                )}
              >
                <Switch
                  id="tune-hw"
                  checked={form.flow && form.flowHw && hardwareAllowed(form.flowHw, form.sqmOn)}
                  disabled={busy || form.sqmOn}
                  onCheckedChange={(v) => {
                    const pair = applyFlowChoice({ flow: form.flow, flowHw: form.flowHw }, { flowHw: v }, form.sqmOn);
                    set(pair);
                  }}
                />
              </Field>
              {form.sqmOn && (
                <Alert>
                  <AlertTitle>Smart Queue is on</AlertTitle>
                  <AlertDescription>
                    Hardware flow offload is held off so CAKE still sees the traffic. Turn Smart Queue off first if you want the
                    chip to forward connections itself.
                  </AlertDescription>
                </Alert>
              )}
              <Field
                id="tune-steer"
                label="Packet steering"
                {...explain(
                  'OpenWrt spreads incoming packets across the four Cortex-A73 cores. This is OpenWrt’s own packet_steering setting.',
                  ['network.@globals[0].packet_steering'],
                  { recommended: 'Standard' },
                )}
              >
                <Select
                  value={steeringValue(form.steering)}
                  disabled={busy}
                  onValueChange={(v) => {
                    set({ steering: steeringValue(v) });
                  }}
                >
                  <SelectTrigger id="tune-steer" className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Off</SelectItem>
                    <SelectItem value="1">Standard</SelectItem>
                    <SelectItem value="2">All CPUs</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field
                id="tune-gov"
                label="CPU speed policy"
                {...explain(
                  'The kernel’s CPU governor. Saved and re-applied on every boot by milkflint-tuning. The fan is separate.',
                  ['milkflint.tuning.governor'],
                  { recommended: 'schedutil' },
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  {live?.governor !== undefined && live.governor !== '' && (
                    <Badge variant="outline" className="font-mono">
                      Live: {live.governor}
                    </Badge>
                  )}
                  <Select
                    value={govValue}
                    disabled={busy}
                    onValueChange={(v) => {
                      set({ governor: v });
                    }}
                  >
                    <SelectTrigger id="tune-gov" className="w-56">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {govOptions.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </Field>
              {(form.tcpCcs.length > 0 || (form.tcpCc ?? '') !== '') && (
                <Field
                  id="tune-cc"
                  label="TCP congestion control"
                  {...explain(
                    'Controls how router-originated TCP connections (downloads, VPN, proxies like Tachyon/sing-box) ramp speed. Saved and re-applied on every boot.',
                    ['net.ipv4.tcp_congestion_control'],
                    { recommended: 'cubic (or bbr for high-latency links)' },
                  )}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    {live?.tcpCc !== undefined && live.tcpCc !== '' && (
                      <Badge variant="outline" className="font-mono">
                        Live: {live.tcpCc}
                      </Badge>
                    )}
                    <Select
                      value={ccValue}
                      disabled={busy}
                      onValueChange={(v) => {
                        set({ tcpCc: v });
                      }}
                    >
                      <SelectTrigger id="tune-cc" className="w-56">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ccOptions.map((cc) => (
                          <SelectItem key={cc} value={cc}>
                            {cc}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </Field>
              )}
              <Field
                id="tune-conntrack"
                label="Connection tracking limit"
                {...explain(
                  'Maximum simultaneous tracked connections (nf_conntrack_max). Raise only if heavy torrenting or homelab traffic approaches the cap. Saved and re-applied on every boot.',
                  ['net.netfilter.nf_conntrack_max'],
                  { recommended: 'Auto (kernel default)' },
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  {live?.conntrackMax !== undefined && live.conntrackMax > 0 && (
                    <Badge variant="outline" className="font-mono tabular">
                      Live: {formatNumber(live.conntrackCount ?? 0)} / {formatNumber(live.conntrackMax)}
                    </Badge>
                  )}
                  <Select
                    value={ctValue}
                    disabled={busy}
                    onValueChange={(v) => {
                      set({ conntrackSetting: v === 'auto' ? '' : v });
                    }}
                  >
                    <SelectTrigger id="tune-conntrack" className="w-56">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONNTRACK_PRESETS.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {p.label}
                        </SelectItem>
                      ))}
                      {ctHasCustom && (
                        <SelectItem value={ctValue}>{formatNumber(Number(ctValue))} connections (custom)</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <span className="text-xs text-muted-foreground">
                  {dirty ? 'Unsaved changes — click Save & apply below.' : 'All values match the running router.'}
                </span>
              </div>
            </CardContent>
          </Card>
        )}
        {live?.fan !== undefined && live.fan !== null && <FanCard fan={savedFan ?? live.fan} onSaved={setSavedFan} />}
      </div>
      <SaveBar
        visible={dirty}
        busy={busy}
        invalid={false}
        onSave={() => {
          void save();
        }}
        onRevert={() => {
          setEdit(undefined);
          setToast({ phase: 'idle' });
        }}
      />
    </>
  );
}
