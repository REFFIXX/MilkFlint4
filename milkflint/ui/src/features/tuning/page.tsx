// Flow offload, OpenWrt packet steering, and the CPU governor.
// Wireless Ethernet Dispatch is not offered: it is not a Flint 4 default.
import { type ReactElement, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useLoad } from '@/hooks/use-load';
import { call } from '@/lib/ubus';
import { hardwareAllowed, steeringValue } from './model';

const schema = z.object({
  flow: z.boolean(),
  flowHw: z.boolean(),
  steering: z.string(),
  governor: z.string(),
  governors: z.array(z.string()).default([]),
  sqmOn: z.boolean(),
  blocked: z.boolean().optional(),
});

type TuningStatus = z.output<typeof schema>;

function loadStatus(): Promise<TuningStatus> {
  return call('milkflint.tuning', 'status', {}, schema);
}

export function TuningPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadStatus);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [edit, setEdit] = useState<TuningStatus>();
  const form = edit ?? data;

  const save = async (): Promise<void> => {
    if (form === undefined) return;
    setBusy(true);
    setFailed(undefined);
    try {
      const next = await call(
        'milkflint.tuning',
        'apply',
        {
          flow: form.flow,
          flowHw: hardwareAllowed(form.flowHw, form.sqmOn) ? form.flowHw : false,
          steering: steeringValue(form.steering),
          governor: form.governor,
        },
        schema,
      );
      setEdit(undefined);
      if (next.blocked === true) setFailed('Hardware flow offload stays off while Smart Queue is on.');
      reload();
    } catch (err) {
      setFailed(err instanceof Error ? err.message : 'Tuning could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const set = (patch: Partial<TuningStatus>): void => {
    if (form === undefined) return;
    setEdit({ ...form, ...patch });
  };

  return (
    <>
      <PageHeader
        title="Performance tuning"
        description="How the Flint 4 moves packets, and how fast the CPU is allowed to run. Leave the defaults unless a speed test says otherwise. These are OpenWrt’s own settings."
      />
      <div className="flex flex-col gap-4">
        {failed !== undefined && <ApplyStatus state={{ phase: 'failed', message: failed }} />}
        {error !== undefined && data === undefined ? (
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
                  'Established connections take a shortcut through the router. That uses less CPU at high speed, and Smart Queue can still shape them. Leave this on for a home router.',
                  ['firewall.@defaults[0].flow_offloading'],
                )}
              >
                <Switch
                  id="tune-flow"
                  checked={form.flow}
                  disabled={busy}
                  onCheckedChange={(v) => {
                    set({ flow: v });
                  }}
                />
              </Field>
              <Field
                id="tune-hw"
                label="Hardware flow offloading"
                {...explain(
                  'The Ethernet chip forwards established connections itself, so the CPU does almost nothing. Leave this off. Smart Queue cannot shape those packets, so this stays off while Smart Queue is on. Wireless Ethernet Dispatch is not used on this image.',
                  ['firewall.@defaults[0].flow_offloading_hw'],
                )}
              >
                <Switch
                  id="tune-hw"
                  checked={form.flowHw && hardwareAllowed(form.flowHw, form.sqmOn)}
                  disabled={busy || form.sqmOn}
                  onCheckedChange={(v) => {
                    set({ flowHw: v });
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
                  'OpenWrt spreads incoming packets across the four Cortex-A73 cores. Leave Standard. Off leaves the spread to the kernel. All CPUs is rarely worth it on a home connection. This is OpenWrt’s own packet_steering setting.',
                  ['network.@globals[0].packet_steering'],
                )}
              >
                <Select
                  value={steeringValue(form.steering)}
                  onValueChange={(v) => {
                    set({ steering: steeringValue(v) });
                  }}
                >
                  <SelectTrigger id="tune-steer" className="w-48">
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
                  'The kernel’s CPU governor. Leave schedutil. It raises the clock when there is work and drops it when the router is idle. Performance stays fast and warmer. The choice is saved and put back on boot. The fan still follows the board’s thermal trips.',
                  ['milkflint.tuning.governor'],
                )}
              >
                <Select
                  value={form.governor !== '' ? form.governor : 'schedutil'}
                  onValueChange={(v) => {
                    set({ governor: v });
                  }}
                >
                  <SelectTrigger id="tune-gov" className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(form.governors.length > 0 ? form.governors : [form.governor !== '' ? form.governor : 'schedutil']).map(
                      (g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </Field>
              <div className="flex justify-end pt-2">
                <Button
                  disabled={busy || edit === undefined}
                  onClick={() => {
                    void save();
                  }}
                >
                  Save
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
