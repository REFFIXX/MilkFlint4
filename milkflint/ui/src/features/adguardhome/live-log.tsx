// The live log on AdGuard Home's page: each lookup as it comes in, who asked,
// and what happened to it. The router asks AdGuard Home for the newest ones
// every few seconds, only while the page is open and in view. A search reads
// further back, which is more work for the router, so it is asked less often.
import { PauseIcon, PlayIcon } from 'lucide-react';
import { type ReactElement, useDeferredValue, useEffect, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { usePoll } from '@/hooks/use-poll';
import { getHostHints } from '@/lib/api/network';
import { LOCALE } from '@/lib/locale';
import { cn, errorMessage } from '@/lib/utils';
import { deviceLabel } from '../clients/model';
import { getLookups, type Lookup } from './api';
import { lookupKey, lookupOutcome, mergeLookups, namesByAddress } from './model';

const LIVE_MS = 3000;
const SEARCH_MS = 10_000;
const HINTS_MS = 300_000;
const TYPED_MS = 400;

type Show = 'all' | 'blocked';

const clock = (time: string): string => {
  const at = new Date(time);
  return Number.isNaN(at.getTime())
    ? '—'
    : at.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
};

export function LiveLogCard(): ReactElement {
  const [live, setLive] = useState(true);
  const [show, setShow] = useState<Show>('all');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(typed.trim());
    }, TYPED_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [typed]);

  return (
    <Card>
      <CardHeading
        title="Live log"
        description="Each name a device looks up, as it comes in. The whole log is in AdGuard Home’s web interface."
        status={live ? (search === '' ? 'New lookups show within 3 seconds' : 'Searches again every 10 seconds') : 'Paused'}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setLive((x) => !x);
            }}
          >
            {live ? <PauseIcon /> : <PlayIcon />}
            {live ? 'Pause' : 'Go on'}
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="search"
            aria-label="Search the log"
            placeholder="A site or a device"
            className="max-w-72 flex-1 basis-48"
            maxLength={120}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
            }}
          />
          <Segmented
            label="Lookups shown"
            value={show}
            options={[
              { value: 'all', label: 'All' },
              { value: 'blocked', label: 'Blocked' },
            ]}
            onChange={setShow}
          />
        </div>
        {/* another search starts with an empty list */}
        <Rows key={`${show} ${search}`} live={live} search={search} blocked={show === 'blocked'} />
      </CardContent>
    </Card>
  );
}

function Rows({ live, search, blocked }: { live: boolean; search: string; blocked: boolean }): ReactElement {
  const [rows, setRows] = useState<readonly Lookup[]>();
  const [off, setOff] = useState(false);
  const { error } = usePoll(
    async () => {
      const r = await getLookups(search, blocked);
      setOff(r.off);
      setRows((shown) => mergeLookups(shown ?? [], r.items));
      return true;
    },
    search === '' ? LIVE_MS : SEARCH_MS,
    '',
    live || rows === undefined,
  );
  const hints = usePoll(getHostHints, HINTS_MS);
  const names = namesByAddress(hints.data ?? {});
  const list = useDeferredValue(rows);

  const trouble =
    error !== undefined && live ? (
      <p role="alert" className="text-sm text-destructive">
        {errorMessage(error)}
      </p>
    ) : null;
  if (list === undefined) return trouble ?? <p className="text-sm text-muted-foreground">Reading the log…</p>;
  if (list.length === 0)
    return (
      trouble ?? (
        <p className="text-sm text-muted-foreground">
          {off
            ? 'The query log is off. Turn it on in AdGuard Home’s web interface, under Settings, General settings.'
            : search !== ''
              ? `Nothing in the log for “${search}”.`
              : blocked
                ? 'Nothing blocked yet.'
                : 'No lookups yet. Open a site on a device at home and it shows here.'}
        </p>
      )
    );
  return (
    <>
      {trouble}
      <ul aria-label="Lookups, newest first" className="@container max-h-[28rem] divide-y overflow-y-auto rounded-md border">
        {list.map((l) => (
          <Row key={lookupKey(l)} l={l} device={names.get(l.client.toLowerCase()) ?? l.client_name} />
        ))}
      </ul>
    </>
  );
}

function Row({ l, device }: { l: Lookup; device: string }): ReactElement {
  const outcome = lookupOutcome(l);
  return (
    <li
      className={cn(
        'log-row flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm @2xl:grid @2xl:grid-cols-[4.5rem_minmax(0,1fr)_11rem_13rem]',
        l.blocked && 'bg-destructive-subtle/40',
      )}
    >
      <span className="text-xs text-muted-foreground tabular">{clock(l.time)}</span>
      <span className="min-w-0 basis-full @2xl:basis-auto" title={l.answer === '' ? l.name : `${l.name} → ${l.answer}`}>
        <span className="font-medium break-all">{l.name}</span>
        <span className="ms-2 text-xs text-muted-foreground">{l.type}</span>
      </span>
      <span className="min-w-0 truncate text-muted-foreground" title={l.client}>
        {device === '' ? l.client : deviceLabel(device)}
      </span>
      <span className="min-w-0" title={l.rule === '' ? undefined : l.rule}>
        {l.blocked ? (
          <Badge variant="destructive" className="max-w-full">
            <span className="truncate">{outcome}</span>
          </Badge>
        ) : (
          <span className="text-muted-foreground">{outcome}</span>
        )}
      </span>
    </li>
  );
}
