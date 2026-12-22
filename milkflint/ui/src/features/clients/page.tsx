// All devices: every device the router knows of, opening on how many are
// online and how (Wi-Fi by band, or wired), then the list. A row opens the
// device's side sheet: rename it, reserve its address, and the way to block
// it or see its data usage. Polled every 5 s.
import { InfoIcon, SearchIcon, XIcon } from 'lucide-react';
import { type ReactElement, useCallback, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useApply } from '@/hooks/use-apply';
import { href } from '@/lib/router';
import { useRouterMode } from '@/lib/router-mode';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { DeviceSheet } from './device-sheet';
import { ImportDialog } from './import-dialog';
import { DevicesList } from './devices-list';
import { type DeviceCounts, deviceCounts, matches, placeLabel } from './model';
import { useClients } from './use-clients';

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

function DevicesAnswer({ counts }: { counts: DeviceCounts }): ReactElement {
  const offline = counts.known - counts.online;
  return (
    <Answer columns={3}>
      <AnswerCell
        title="Online now"
        value={
          <>
            <Figure>{counts.online}</Figure>
            <span className="text-sm text-muted-foreground tabular">of {counts.known} known</span>
          </>
        }
      >
        {offline === 0
          ? 'Every device the router knows of.'
          : `${plural(offline, 'other is', 'others are')} offline: seen earlier, or named here.`}
      </AnswerCell>
      <AnswerCell
        title="On Wi-Fi"
        value={<Figure>{counts.wifi}</Figure>}
        action={<GoLink href={href('wifi')}>Wi-Fi networks</GoLink>}
      >
        {counts.bands.length === 0 ? 'None right now.' : counts.bands.map((b) => `${String(b.count)} on ${b.band}`).join(' · ')}
      </AnswerCell>
      <AnswerCell title="Wired" value={<Figure>{counts.wired}</Figure>}>
        Through a LAN port, or a switch or access point behind one.
      </AnswerCell>
    </Answer>
  );
}

export function ClientsPage(): ReactElement {
  const { data, error, loading, refresh } = useClients();
  const { state, apply } = useApply(refresh);
  const mode = useRouterMode();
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
  const editingDevice = data?.devices.find((d) => d.mac === editing);
  const close = useCallback(() => {
    setEditing(undefined);
  }, []);

  return (
    <>
      <PageHeader
        title="All devices"
        description="Every device on your network, and which LAN or mesh node it is on. Rename one, give it a fixed address, or block it."
      />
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
              <Note tone="info" icon={<InfoIcon />} title="First seen and live speed">
                First seen is kept on the router for 30 days of silence, then forgotten. Live speed uses Wi‑Fi traffic counters
                (same idea as Home); wired devices show link speed when the radio isn’t involved.
              </Note>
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
                <DevicesList devices={shown} vlanLabels={data.vlanLabels} busy={state.phase === 'applying'} onEdit={setEditing} />
              ) : (
                <Card className="items-start gap-3 px-5 py-6 text-sm">
                  {query.trim() === '' && activeFilter === 'all' ? (
                    <>
                      <p className="text-muted-foreground">
                        No devices yet. They show up here when they join the Wi-Fi or plug into a LAN port.
                      </p>
                      <GoLink href={href('wifi')}>Wi-Fi networks</GoLink>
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
      {editingDevice !== undefined && data !== undefined && (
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
      )}
    </>
  );
}
