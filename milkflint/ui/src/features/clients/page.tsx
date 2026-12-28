// All devices: every device the router knows of, opening on how many are
// online and how (Wi-Fi by band, or wired), then the list. A row opens the
// device's side sheet: rename it, reserve its address, and the way to block
// it or see its data usage. Polled every 5 s.
import { EraserIcon, SearchIcon, XIcon } from 'lucide-react';
import { type ReactElement, useCallback, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useApply } from '@/hooks/use-apply';
import { useWifi } from '@/lib/device';
import { href, useSubPath } from '@/lib/router';
import { macFromPath } from '../data-statistics/model';
import { errorMessage } from '@/lib/utils';
import { useRouterMode } from '@/lib/router-mode';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { DevicePage } from './device-page';
import { DeviceSheet } from './device-sheet';
import { ImportDialog } from './import-dialog';
import { forgetDevices } from './devices-api';
import { DevicesList } from './devices-list';
import { canClear, type DeviceCounts, deviceCounts, matches, placeLabel } from './model';
import { useClients } from './use-clients';

function DevicesAnswer({ counts }: { counts: DeviceCounts }): ReactElement {
  const wifi = useWifi();
  const offline = counts.known - counts.online;
  return (
    <Answer columns={wifi ? 3 : 2}>
      <AnswerCell
        title="Online"
        value={
          <>
            <Figure>{counts.online}</Figure>
            {offline > 0 && <span className="text-sm text-muted-foreground tabular">of {counts.known}</span>}
          </>
        }
      >
        {offline > 0 ? `${String(offline)} offline` : undefined}
      </AnswerCell>
      {wifi && (
        <AnswerCell
          title="Wi-Fi"
          value={<Figure>{counts.wifi}</Figure>}
          action={<GoLink href={href('wifi')}>Wi-Fi networks</GoLink>}
        >
          {counts.bands.length === 0 ? undefined : counts.bands.map((b) => `${String(b.count)} on ${b.band}`).join(' · ')}
        </AnswerCell>
      )}
      <AnswerCell title="Wired" value={<Figure>{counts.wired}</Figure>} />
    </Answer>
  );
}

function GroupHeading({ title, count }: { title: string; count: number }): ReactElement {
  return (
    <h3 className="text-sm font-semibold">
      {title} <span className="font-normal text-muted-foreground tabular">· {count}</span>
    </h3>
  );
}

export function ClientsPage(): ReactElement {
  const wifi = useWifi();
  const { data, error, loading, refresh } = useClients();
  const { state, apply } = useApply(refresh);
  const mode = useRouterMode();
  const mac = macFromPath(useSubPath());
  const [editing, setEditing] = useState<string>();
  const [query, setQuery] = useState('');
  const [netFilter, setNetFilter] = useState<string>('all');

  const networkTabs = useMemo(() => {
    const names = [
      ...new Set((data?.devices ?? []).map((d) => d.network).filter((n): n is string => n !== undefined && n !== '')),
    ];
    names.sort((a, b) => (a === 'lan' ? -1 : b === 'lan' ? 1 : a.localeCompare(b)));
    return names;
  }, [data]);
  const activeFilter = netFilter === 'all' || networkTabs.includes(netFilter) ? netFilter : 'all';
  const shown = useMemo(
    () =>
      (data?.devices ?? []).filter(
        (d) => (activeFilter === 'all' || d.network === activeFilter) && matches(d, query, data?.vlanLabels),
      ),
    [data, query, activeFilter],
  );
  const counts = useMemo(() => (data === undefined ? undefined : deviceCounts(data.devices)), [data]);
  const online = shown.filter((d) => d.online);
  const offline = shown.filter((d) => !d.online);
  const clearable = offline.filter(canClear);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string>();
  const clearOffline = async (): Promise<void> => {
    setClearing(true);
    setClearError(undefined);
    try {
      await forgetDevices(clearable.map((d) => d.mac));
      refresh();
    } catch (err) {
      setClearError(errorMessage(err));
    } finally {
      setClearing(false);
    }
  };
  const editingDevice = data?.devices.find((d) => d.mac === editing);
  const close = useCallback(() => {
    setEditing(undefined);
  }, []);

  const sheet = editingDevice !== undefined && data !== undefined && (
    <DeviceSheet
      device={editingDevice}
      data={data}
      links={mode !== 'ap'}
      onClose={close}
      onSave={(changes) => {
        close();
        void apply(changes);
      }}
    />
  );

  if (mac !== undefined && data !== undefined) {
    const device = data.devices.find((d) => d.mac === mac);
    return device === undefined ? (
      <>
        <PageHeader title="Unknown device" status={<span className="font-mono">{mac}</span>} />
        <Card className="items-start gap-3 px-5 py-6 text-sm">
          <p className="text-muted-foreground">The router does not know this device now. It shows again when it reconnects.</p>
          <GoLink href={href('clients')}>All Devices</GoLink>
        </Card>
      </>
    ) : (
      <>
        <ApplyStatus state={state} />
        <DevicePage
          key={mac}
          device={device}
          data={data}
          router={mode !== 'ap'}
          onSaved={refresh}
          onEdit={() => {
            setEditing(mac);
          }}
        />
        {sheet}
      </>
    );
  }

  return (
    <>
      <PageHeader title="All Devices" description="Open a device for its data, speed limit, VPN and schedule." />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={refresh} />
        ) : loading && data === undefined ? (
          <FormSkeleton />
        ) : (
          data !== undefined &&
          counts !== undefined && (
            <>
              <DevicesAnswer counts={counts} />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-base font-semibold">
                    Devices{' '}
                    <span className="text-sm font-normal text-muted-foreground tabular">
                      {query.trim() === '' && activeFilter === 'all'
                        ? `· ${String(data.devices.length)}`
                        : `· ${String(shown.length)} of ${String(data.devices.length)}`}
                    </span>
                  </h2>
                  <ImportDialog
                    devices={data.devices}
                    routerIp={data.routerIp}
                    prefix={data.prefix}
                    ap={mode === 'ap'}
                    busy={state.phase === 'applying'}
                    onApply={(changes) => apply(changes)}
                  />
                </div>
                <div className="relative w-full sm:w-72">
                  <SearchIcon
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label="Search devices"
                    placeholder="Search name, IP or MAC"
                    value={query}
                    className="pl-9"
                    onChange={(e) => {
                      setQuery(e.target.value);
                    }}
                  />
                </div>
              </div>
              {networkTabs.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by network">
                  <Button
                    size="sm"
                    variant={activeFilter === 'all' ? 'default' : 'outline'}
                    onClick={() => {
                      setNetFilter('all');
                    }}
                  >
                    All networks
                  </Button>
                  {networkTabs.map((n) => (
                    <Button
                      key={n}
                      size="sm"
                      variant={activeFilter === n ? 'default' : 'outline'}
                      onClick={() => {
                        setNetFilter(n);
                      }}
                    >
                      {placeLabel(n, data.vlanLabels)}
                    </Button>
                  ))}
                </div>
              )}
              {shown.length > 0 ? (
                <>
                  {online.length > 0 && (
                    <section aria-label="Online devices" className="flex flex-col gap-2">
                      <GroupHeading title="Online" count={online.length} />
                      <DevicesList
                        devices={online}
                        vlanLabels={data.vlanLabels}
                        busy={state.phase === 'applying'}
                        onEdit={setEditing}
                      />
                    </section>
                  )}
                  {offline.length > 0 && (
                    <section aria-label="Offline devices" className="mt-2 flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                        <GroupHeading title="Offline" count={offline.length} />
                        {clearable.length > 0 && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={clearing}
                            onClick={() => {
                              void clearOffline();
                            }}
                          >
                            <EraserIcon /> Clear {clearable.length === 1 ? '1 device' : `${String(clearable.length)} devices`}
                          </Button>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        A cleared device comes back when it connects again. Devices with a name or a reserved address stay.
                      </p>
                      {clearError !== undefined && <p className="text-sm text-destructive">{clearError}</p>}
                      <DevicesList
                        devices={offline}
                        vlanLabels={data.vlanLabels}
                        busy={state.phase === 'applying'}
                        onEdit={setEditing}
                      />
                    </section>
                  )}
                </>
              ) : (
                <Card className="items-start gap-3 px-5 py-6 text-sm">
                  {query.trim() === '' && activeFilter === 'all' ? (
                    <>
                      <p className="text-muted-foreground">
                        No devices yet. They show up here when they {wifi && 'join the Wi-Fi or '}plug into a LAN port.
                      </p>
                      {wifi && <GoLink href={href('wifi')}>Wi-Fi networks</GoLink>}
                    </>
                  ) : (
                    <>
                      <p className="text-muted-foreground">
                        {query.trim() !== ''
                          ? `No device matches “${query.trim()}”${activeFilter !== 'all' ? ` in ${placeLabel(activeFilter, data.vlanLabels)}` : ''}.`
                          : `No device on ${placeLabel(activeFilter, data.vlanLabels)}.`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {query.trim() !== '' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setQuery('');
                            }}
                          >
                            <XIcon /> Clear the search
                          </Button>
                        )}
                        {activeFilter !== 'all' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setNetFilter('all');
                            }}
                          >
                            Show all networks
                          </Button>
                        )}
                      </div>
                    </>
                  )}
                </Card>
              )}
            </>
          )
        )}
      </div>
      {sheet}
    </>
  );
}
