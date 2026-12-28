// Native apk software manager: browse installed packages (with MilkFlint-pinned
// core builds locked), search configured feeds, update indexes, and install or
// remove non-core packages while blocking mismatched snapshot kmod-* packages.
import { DownloadIcon, LoaderCircleIcon, LockIcon, RefreshCwIcon, SearchIcon, ShieldAlertIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, type SubmitEvent, useMemo, useState } from 'react';
import { z } from 'zod';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { useLoad } from '@/hooks/use-load';
import { formatBytes } from '@/lib/format';
import { call } from '@/lib/ubus';
import { cn, errorMessage } from '@/lib/utils';
import { AfterUpgradeCard } from './after-upgrade';
import { FromFileCard } from './from-file';

const installedPkgSchema = z.object({
  name: z.string(),
  version: z.string(),
  description: z.string().default(''),
  size: z.number().default(0),
  pinned: z.boolean().default(false),
  locked: z.boolean().default(false),
  is_kmod: z.boolean().default(false),
});

const searchPkgSchema = z.object({
  name: z.string(),
  version: z.string().default(''),
  description: z.string().default(''),
  installed: z.boolean().default(false),
  locked: z.boolean().default(false),
  is_kmod: z.boolean().default(false),
});

const actionReplySchema = z.object({
  ok: z.boolean(),
  output: z.string().default(''),
});

type InstalledPkg = z.output<typeof installedPkgSchema>;
type SearchPkg = z.output<typeof searchPkgSchema>;
type TabId = 'installed' | 'search';

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'installed', label: 'Installed' },
  { id: 'search', label: 'Install New' },
];

function loadInstalled(): Promise<InstalledPkg[]> {
  return call('milkflint.packages', 'list', {}, z.object({ packages: z.array(installedPkgSchema) })).then((r) => r.packages);
}

export function PackagesPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadInstalled);
  const [tab, setTab] = useState<TabId>('installed');
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchPkg[]>();
  const [searchError, setSearchError] = useState('');
  const [busy, setBusy] = useState<string>();
  const [confirmRemove, setConfirmRemove] = useState<string>();
  const [log, setLog] = useState<{ ok: boolean; title: string; output: string }>();

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (data ?? []).filter((p) => q === '' || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
  }, [data, filter]);

  const pinnedCount = useMemo(() => (data ?? []).filter((p) => p.pinned).length, [data]);

  async function runUpdate(): Promise<void> {
    setBusy('update');
    setLog(undefined);
    try {
      const r = await call('milkflint.packages', 'update', {}, actionReplySchema);
      setLog({ ok: r.ok, title: r.ok ? 'Package index updated' : 'Index update failed', output: r.output });
    } catch (e) {
      setLog({ ok: false, title: 'Index update failed', output: errorMessage(e) });
    } finally {
      setBusy(undefined);
    }
  }

  async function runSearch(e: SubmitEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setSearchError('');
    setBusy('search');
    try {
      const r = await call(
        'milkflint.packages',
        'search',
        { query: query.trim() },
        z.object({ error: z.string().optional(), results: z.array(searchPkgSchema) }),
      );
      if (r.error !== undefined && r.error !== '') {
        setSearchError(r.error);
        setResults([]);
      } else {
        setResults(r.results);
      }
    } catch (err) {
      setSearchError(errorMessage(err));
      setResults([]);
    } finally {
      setBusy(undefined);
    }
  }

  async function act(kind: 'install' | 'remove', name: string): Promise<void> {
    setBusy(`${kind}:${name}`);
    setLog(undefined);
    try {
      const r = await call('milkflint.packages', kind, { name }, actionReplySchema);
      setLog({
        ok: r.ok,
        title: r.ok
          ? kind === 'install'
            ? `Installed ${name}`
            : `Removed ${name}`
          : `${kind === 'install' ? 'Install' : 'Remove'} failed for ${name}`,
        output: r.output,
      });
      if (r.ok) {
        reload();
        if (results !== undefined) {
          setResults((prev) => prev?.map((p) => (p.name === name ? { ...p, installed: kind === 'install' } : p)));
        }
      }
    } catch (e) {
      setLog({ ok: false, title: `${name} failed`, output: errorMessage(e) });
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <>
      <PageHeader
        title="Software & Packages"
        description="Search, install, and remove extra apk packages."
        actions={
          <Button
            variant="outline"
            disabled={busy !== undefined}
            onClick={() => {
              void runUpdate();
            }}
          >
            <RefreshCwIcon className={cn(busy === 'update' && 'animate-spin')} />
            Update index
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        <Alert>
          <ShieldAlertIcon />
          <AlertTitle>Kernel modules stay built into firmware</AlertTitle>
          <AlertDescription>
            <p>
              Kernel packages (<code>kmod-*</code>) from public snapshots do not match this router’s kernel, so they are blocked.
              Core packages patched by MilkFlint4 ({pinnedCount} pinned) are locked, so upgrades cannot break Wi-Fi or the web
              interface.
            </p>
          </AlertDescription>
        </Alert>

        {log !== undefined && (
          <Alert variant={log.ok ? 'success' : 'destructive'}>
            <AlertTitle>{log.title}</AlertTitle>
            {log.output !== '' && (
              <AlertDescription>
                <pre className="rounded mt-2 max-h-48 overflow-auto border bg-background/70 p-2 font-mono text-xs whitespace-pre-wrap">
                  {log.output}
                </pre>
              </AlertDescription>
            )}
          </Alert>
        )}

        <AfterUpgradeCard changed={data} />

        <Tabs label="Software" prefix="pkg" items={TABS} value={tab} onChange={setTab} />

        <TabPanel prefix="pkg" id="installed" value={tab}>
          {error !== undefined && data === undefined ? (
            <LoadError error={error} retry={reload} />
          ) : loading && data === undefined ? (
            <FormSkeleton />
          ) : (
            <Card className="pb-0">
              <CardHeading
                title="Installed packages"
                description={`${String((data ?? []).length)} installed · ${String(pinnedCount)} pinned by MilkFlint4`}
                action={
                  <Input
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                    }}
                    placeholder="Filter installed…"
                    className="w-52"
                    aria-label="Filter installed packages"
                  />
                }
              />
              <div className="overflow-x-auto border-t">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-6">Package</TableHead>
                      <TableHead>Version</TableHead>
                      <TableHead className="hidden md:table-cell">Size</TableHead>
                      <TableHead className="pr-6 text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="px-6 py-8 text-center text-sm text-muted-foreground">
                          No installed packages match “{filter.trim()}”.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filtered.slice(0, 150).map((pkg) => (
                        <TableRow key={pkg.name}>
                          <TableCell className="min-w-56 pl-6 whitespace-normal">
                            <div className="flex flex-col gap-0.5">
                              <span className="flex items-center gap-2 font-mono text-xs font-medium break-all">
                                {pkg.name}
                                {pkg.pinned && (
                                  <Badge variant="secondary" className="gap-1">
                                    <LockIcon className="size-3" /> Pinned
                                  </Badge>
                                )}
                                {pkg.is_kmod && <Badge variant="outline">Kernel</Badge>}
                              </span>
                              {pkg.description !== '' && (
                                <span className="line-clamp-2 text-xs text-muted-foreground">{pkg.description}</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{pkg.version}</TableCell>
                          <TableCell className="hidden text-xs text-muted-foreground tabular md:table-cell">
                            {pkg.size > 0 ? formatBytes(pkg.size) : '—'}
                          </TableCell>
                          <TableCell className="pr-6 text-right">
                            {pkg.locked ? (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <LockIcon className="size-3" /> Locked
                              </span>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy !== undefined}
                                onClick={() => {
                                  setConfirmRemove(pkg.name);
                                }}
                              >
                                {busy === `remove:${pkg.name}` ? <LoaderCircleIcon className="animate-spin" /> : <Trash2Icon />}
                                Remove
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
                {filtered.length > 150 && (
                  <p className="border-t px-6 py-3 text-xs text-muted-foreground">
                    Showing first 150 of {filtered.length} packages. Narrow the filter to see more.
                  </p>
                )}
              </div>
            </Card>
          )}
        </TabPanel>

        <TabPanel prefix="pkg" id="search" value={tab} className="flex flex-col gap-4">
          <FromFileCard
            busy={busy !== undefined}
            onDone={(outcome) => {
              setLog(outcome);
              if (outcome.ok) reload();
            }}
          />
          <Card>
            <CardHeading
              title="Install a package"
              description="Searches OpenWrt’s apk feeds. If you find nothing, update the index first."
            />
            <CardContent className="flex flex-col gap-4">
              <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => void runSearch(e)}>
                <div className="min-w-60 flex-1">
                  <Field
                    id="pkg-search"
                    label="Package name"
                    {...explain(
                      'Finds tools such as tcpdump, htop, or iperf3. Kernel modules (kmod-*) are shown as blocked.',
                      [],
                      { recommended: 'Click Update index before the first search after a restart' },
                    )}
                    error={searchError !== '' ? searchError : undefined}
                  >
                    <Input
                      id="pkg-search"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                      }}
                      placeholder="tcpdump, htop, wireguard…"
                      spellCheck={false}
                      autoComplete="off"
                    />
                  </Field>
                </div>
                <Button type="submit" disabled={busy !== undefined || query.trim().length < 2}>
                  {busy === 'search' ? <LoaderCircleIcon className="animate-spin" /> : <SearchIcon />}
                  Search
                </Button>
              </form>

              {results !== undefined &&
                (results.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No matching packages found. Try updating the package index first.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="pl-4">Package</TableHead>
                          <TableHead>Version</TableHead>
                          <TableHead className="pr-4 text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {results.map((pkg) => (
                          <TableRow key={pkg.name}>
                            <TableCell className="min-w-56 pl-4 whitespace-normal">
                              <div className="flex flex-col gap-0.5">
                                <span className="flex items-center gap-2 font-mono text-xs font-medium break-all">
                                  {pkg.name}
                                  {pkg.is_kmod && <Badge variant="warning">Kernel module blocked</Badge>}
                                  {pkg.installed && <Badge variant="success">Installed</Badge>}
                                </span>
                                {pkg.description !== '' && (
                                  <span className="line-clamp-2 text-xs text-muted-foreground">{pkg.description}</span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="font-mono text-xs text-muted-foreground">
                              {pkg.version !== '' ? pkg.version : '—'}
                            </TableCell>
                            <TableCell className="pr-4 text-right">
                              {pkg.installed ? (
                                <span className="text-xs text-muted-foreground">Already installed</span>
                              ) : pkg.locked ? (
                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                  <LockIcon className="size-3" /> Locked
                                </span>
                              ) : pkg.is_kmod ? (
                                <span className="text-xs text-warning">Use firmware image</span>
                              ) : (
                                <Button
                                  size="sm"
                                  disabled={busy !== undefined}
                                  onClick={() => {
                                    void act('install', pkg.name);
                                  }}
                                >
                                  {busy === `install:${pkg.name}` ? (
                                    <LoaderCircleIcon className="animate-spin" />
                                  ) : (
                                    <DownloadIcon />
                                  )}
                                  Install
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ))}
            </CardContent>
          </Card>
        </TabPanel>
      </div>

      <Dialog
        open={confirmRemove !== undefined}
        onOpenChange={(open) => {
          if (!open) setConfirmRemove(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {confirmRemove}?</DialogTitle>
            <DialogDescription>
              This runs <code className="font-mono">apk del -- {confirmRemove}</code>. Services and scripts that depend on it stop
              working until you reinstall it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmRemove(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const name = confirmRemove;
                setConfirmRemove(undefined);
                if (name !== undefined) void act('remove', name);
              }}
            >
              Remove package
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
