// The Smart Queue page: SQM with CAKE on the internet connection. It opens on
// the answer (whether the line is shaped, at what speeds, and how long
// packets wait in CAKE, every 2 s), or, while it's off, on what it does and
// how to set it up. The line's speeds and connection type come next, the
// rest under More settings, and everything sqm-scripts and CAKE take in the
// advanced sheet. How the queues sit on the CPUs is at the bottom.
import { SlidersHorizontalIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { NeedsPackage } from '@/components/needs-package';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { getDevices, getInterfaces } from '@/lib/api/network';
import { getConfig } from '@/lib/api/uci';
import { cpuText } from '@/lib/network-text';
import { cn } from '@/lib/utils';
import { advancedData } from './advanced';
import { AdvancedSheet, type TabId } from './advanced-sheet';
import { ShapingNow } from './answer';
import { useSqmLive } from './live';
import { MeasureCard } from './measure-card';
import { type SqmData, type SqmErrors, type SqmForm, sqmData, toChanges, validate } from './model';
import { multiQueueThresholdKbit, usesMultiQueue } from './multi-queue';
import { PowerSwitch } from '@/components/power-switch';
import { QueuesCard } from './queues';
import { shapingProblems } from './running';
import { SettingsCard } from './settings';
import { syncSmartQueue } from './sync';

async function loadSqm(): Promise<SqmData> {
  const [sqm, firewall, interfaces, devices, milkflint] = await Promise.all([
    getConfig('sqm').catch(() => undefined),
    getConfig('firewall'),
    getInterfaces(),
    getDevices(),
    getConfig('milkflint').catch(() => undefined),
  ]);
  const wan = interfaces.find((i) => i.interface === 'wan');
  return sqmData({
    sqm,
    firewall,
    milkflint,
    wanDevice: wan?.l3_device ?? wan?.device,
    wanProto: wan?.proto,
    devices: Object.keys(devices),
    lanPorts: Object.values(devices).flatMap((d) => d['bridge-members'] ?? []),
  });
}

/** a problem once it has lasted this long: a save restarts Smart Queue, which takes a few seconds */
const SETTLE_MS = 10_000;

/** value once it has stayed the same for ms; undefined until then */
function useLasting(value: string | undefined, ms: number): string | undefined {
  const [lasting, setLasting] = useState<string>();
  useEffect(() => {
    const t = window.setTimeout(
      () => {
        setLasting(value);
      },
      value === undefined ? 0 : ms,
    );
    return () => {
      window.clearTimeout(t);
    };
  }, [value, ms]);
  return value === lasting ? value : undefined;
}

// The header's way into the advanced sheet; why it can't open, when it can't
function AdvancedButton({ why, onClick }: { why: string | undefined; onClick: () => void }): ReactElement {
  // aria-disabled rather than disabled: a disabled button gets no pointer events, so no tooltip
  const button = (
    <Button
      variant="outline"
      aria-disabled={why !== undefined}
      className={cn(why !== undefined && 'cursor-not-allowed opacity-50')}
      onClick={() => {
        if (why === undefined) onClick();
      }}
    >
      <SlidersHorizontalIcon />
      Advanced
    </Button>
  );
  if (why === undefined) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{why}</TooltipContent>
    </Tooltip>
  );
}

export function SqmPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadSqm);
  const [edit, setEdit] = useState<SqmForm>();
  const onApplied = useCallback(() => {
    setEdit(undefined);
    reload();
  }, [reload]);
  const { state, apply } = useApply(onApplied);
  // the advanced sheet, open at a tab
  const [advanced, setAdvanced] = useState<TabId>();
  const live = useSqmLive();
  const form = edit ?? data?.form;
  const errors: SqmErrors = form === undefined || data === undefined ? {} : validate(form, data);
  // what tc runs against what's saved, once it has lasted past a restart
  const running =
    live.data === undefined || data === undefined
      ? []
      : [
          ...(data.lanPort
            ? [
                `Smart Queue is on ${data.form.device}, a port of your home network, where downloads and uploads are swapped. Under More settings, choose ${data.wanDevice ?? 'the internet port'}.`,
              ]
            : []),
          ...shapingProblems(data.queue, live.data.net.qdiscs),
        ];
  const problems = useLasting(running.length === 0 ? undefined : running.join('\n'), SETTLE_MS)?.split('\n') ?? [];
  // Functional update: several edits in one render can't overwrite each other.
  const set = <K extends keyof SqmForm>(key: K, value: SqmForm[K]): void => {
    setEdit((current) => {
      const base = current ?? data?.form;
      return base === undefined ? undefined : { ...base, [key]: value };
    });
  };
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(data?.form);
  // Hardware offloading forwards connections in the Ethernet's PPE, past CAKE. Software offloading's
  // fast path still goes through the qdiscs, and MilkFlint's kernel keeps CAKE's per-device fairness
  // with it.
  const offloadOn = data?.offloading?.hardware === true;
  const advancedWhy =
    data === undefined
      ? 'Loading…'
      : data.queue === undefined
        ? 'Turn Smart Queue on and save first.'
        : dirty
          ? 'Save or revert the changes on this page first.'
          : state.phase === 'applying'
            ? 'Saving…'
            : undefined;
  // multi-queue as saved, and why its queues don't spread over the CPUs now
  const saved = data?.form;
  const pppoeLine = data?.pppoe !== undefined;
  const mqOn = saved !== undefined && usesMultiQueue(Math.round(Number(saved.downloadMbit) * 1000), saved.multiQueue, pppoeLine);
  const net = live.data?.net;
  // a download queue per CPU: by the RSS rings, or by packet steering (a PPPoE
  // line's, or an Ethernet line's with RSS off: sqm-scripts' XPS)
  const perCpu = net?.queues.some((q) => q.download && q.cpu !== undefined) === true;
  const spreadBy = !mqOn || !perCpu ? undefined : net.rss?.spreading === true ? 'RSS' : 'packet steering';
  const multiQueueText =
    saved === undefined
      ? '—'
      : (saved.multiQueue === 'auto'
          ? `Automatic, ${mqOn ? 'on' : 'off'} at this speed (from ${String(multiQueueThresholdKbit(pppoeLine) / 1000)} Mbit/s${pppoeLine ? ' on PPPoE' : ''})`
          : saved.multiQueue === 'on'
            ? 'On'
            : 'Off') + (spreadBy === undefined ? '' : `, a queue per CPU by ${spreadBy}`);
  const rssNote =
    net !== undefined && net.rss?.spreading !== true && !perCpu
      ? `RSS isn’t spreading downloads now, so they all use one queue${net.rps.length > 0 ? `, and packet steering spreads the rest over ${cpuText(net.rps)}` : ''}.`
      : undefined;

  return (
    <>
      <PageHeader
        title="Smart Queue"
        description="Keeps latency low when the line is busy (SQM with CAKE)."
        actions={
          <>
            {form !== undefined && (
              <PowerSwitch
                name="Smart Queue"
                on={form.enabled}
                saved={data?.form.enabled}
                onChange={(v) => {
                  set('enabled', v);
                }}
              />
            )}
            <AdvancedButton
              why={advancedWhy}
              onClick={() => {
                setAdvanced('down');
              }}
            />
          </>
        }
      />
      {advanced !== undefined && data?.queue !== undefined && (
        <AdvancedSheet
          data={advancedData(data.queue, data.milkflint, data.pppoe !== undefined)}
          tab={advanced}
          rssNote={rssNote}
          onClose={() => {
            setAdvanced(undefined);
          }}
          onSave={(changes) => {
            setAdvanced(undefined);
            void apply(changes, { after: syncSmartQueue });
          }}
        />
      )}
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || form === undefined || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <ShapingNow live={live} problems={problems} savedOn={data.form.enabled} />
            {data.installed && (
              <MeasureCard
                disabled={state.phase === 'applying'}
                onUse={(down, up) => {
                  set('downloadMbit', down);
                  set('uploadMbit', up);
                  set('enabled', true);
                  if (offloadOn) set('offloadOff', true);
                }}
              />
            )}
            {!data.installed && (
              <NeedsPackage
                page="sqm"
                name="Smart Queue"
                what="Smart Queue keeps games and calls smooth while the line is full. It stays off until you turn it on."
                onDone={reload}
              >
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertTitle>SQM isn&apos;t installed</AlertTitle>
                  <AlertDescription>
                    This firmware has no sqm-scripts package. Install it with apk, or upgrade to a MilkFlint image.
                  </AlertDescription>
                </Alert>
              </NeedsPackage>
            )}
            {offloadOn && form.enabled && !form.offloadOff && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>Hardware flow offloading bypasses Smart Queue</AlertTitle>
                <AlertDescription>
                  Hardware offloading forwards packets past CAKE, so shaping doesn’t work. Software offloading is fine with Smart
                  Queue.
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => {
                      set('offloadOff', true);
                    }}
                  >
                    Turn hardware offloading off when I save
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            {form.enabled && data.pppoe !== undefined && form.device !== data.pppoe && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>Smart Queue shapes the port under PPPoE</AlertTitle>
                <AlertDescription>
                  Your internet connection is PPPoE, but Smart Queue shapes {form.device}, where CAKE sees only PPPoE frames and
                  can’t read the packets inside. Fair share per device, ECN marks, the upload ACK filter and priorities don’t work
                  there. The session’s own device, {data.pppoe}, carries the same traffic as plain IP packets.
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => {
                      if (data.pppoe !== undefined) set('device', data.pppoe);
                    }}
                  >
                    Shape {data.pppoe} instead
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
              <SettingsCard form={form} data={data} errors={errors} set={set} />
              {live.data !== undefined && (
                <QueuesCard
                  live={live.data}
                  multiQueue={multiQueueText}
                  spread={spreadBy !== undefined}
                  rssNote={rssNote}
                  advanced={{
                    why: advancedWhy,
                    open: () => {
                      setAdvanced('down');
                    },
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={Object.keys(errors).length > 0}
        onSave={() => {
          if (form === undefined || data === undefined) return;
          void apply(toChanges(form, data), { after: syncSmartQueue });
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}
