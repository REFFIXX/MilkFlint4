// Dedicated VLANs & physical port / Wi-Fi binding page.
// Card layout inspired by GL.iNet LAN cards, built cleanly in Monokai milk
// with live Flint 4 port awareness and atomic uci rollback via useApply().
import {
  EthernetPortIcon,
  LayersIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  ShieldAlertIcon,
  Trash2Icon,
  TriangleAlertIcon,
  WifiIcon,
} from 'lucide-react';
import { type ReactElement, useCallback, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { GoLink } from '@/components/page-kit';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { type Section, str } from '@/lib/api/uci';
import { href, useSubPath } from '@/lib/router';
import { cn } from '@/lib/utils';
import { speedText } from '../dashboard/ports';
import { isIotNetwork } from '../wifi-guest/guest';
import { loadVlans } from './api';
import {
  deleteVlanChanges,
  draftFromVlan,
  isGuestSsid,
  newVlanDraft,
  saveVlanChanges,
  type VlanDraft,
  type VlanNetwork,
  type VlanState,
} from './model';
import { buildPendingChanges, effectiveSsidOwner, effectiveUntaggedOwner, EMPTY_PENDING, type PendingMap } from './pending';
import { VlanDialog } from './vlan-dialog';

function boundSqmQueue(net: VlanNetwork, state: VlanState): Section | undefined {
  const ifaces = new Set([net.bridgeName]);
  if (net.vid !== null) {
    for (const p of net.taggedPorts) ifaces.add(`${p}.${String(net.vid)}`);
  }
  return state.sqmSections.find((s) => s['.type'] === 'queue' && ifaces.has(str(s, 'interface') ?? ''));
}

export function VlansPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadVlans);
  const [pending, setPending] = useState<PendingMap>(EMPTY_PENDING);
  const [dialogDraft, setDialogDraft] = useState<VlanDraft>();
  const [deleteTarget, setDeleteTarget] = useState<VlanNetwork>();
  const [highlightedId, setHighlightedId] = useState<string>();
  const [toastSource, setToastSource] = useState<'grid' | 'dialog'>('grid');

  // #/vlans/guest2, from the page of that network: its settings are open at once
  const wanted = useSubPath();
  const [opened, setOpened] = useState('');
  if (data !== undefined && wanted !== opened) {
    setOpened(wanted);
    const net = data.networks.find((n) => n.id === wanted);
    if (net !== undefined) setDialogDraft(draftFromVlan(net, data));
  }

  const onApplied = useCallback(() => {
    setPending(EMPTY_PENDING);
    reload();
  }, [reload]);

  const onDialogApplied = useCallback(() => {
    setPending(EMPTY_PENDING);
    reload();
  }, [reload]);

  const { state: applyState, apply } = useApply(onApplied);
  const { state: dialogApplyState, apply: applyDialog, reset: resetDialogApply } = useApply(onDialogApplied);
  const busy = applyState.phase === 'applying' || dialogApplyState.phase === 'applying';
  const mainId = data?.networks.find((n) => n.kind === 'main')?.id ?? 'lan';

  const pendingChanges = useMemo(() => (data === undefined ? [] : buildPendingChanges(data, pending)), [data, pending]);
  const dirty = pendingChanges.length > 0;

  // Check if Main Network (`lan`) would be left completely unreachable (0 ports AND 0 enabled SSIDs).
  const mainLockoutRisk = useMemo(() => {
    if (data === undefined) return false;
    const main = data.networks.find((n) => n.kind === 'main');
    if (main === undefined) return false;
    const mainPorts = data.ports.filter((p) => !p.isWan && effectiveUntaggedOwner(p.device, data, pending) === main.id);
    const mainSsids = data.ssids.filter((g) => g.enabled && effectiveSsidOwner(g.key, data, pending) === main.id);
    return mainPorts.length === 0 && mainSsids.length === 0;
  }, [data, pending]);

  const togglePort = (portDevice: string, targetNet: VlanNetwork): void => {
    if (data === undefined || portDevice === data.wanPort) return;
    if (data.networks.some((n) => n.id !== targetNet.id && n.taggedPorts.includes(portDevice))) return;
    setPending((prev) => {
      const currentOwner = effectiveUntaggedOwner(portDevice, data, prev);
      const nextOwner = currentOwner === targetNet.id && targetNet.kind !== 'main' ? mainId : targetNet.id;
      const savedOwner = data.networks.find((n) => n.untaggedPorts.includes(portDevice))?.id;
      const nextPorts = { ...prev.ports };
      if (nextOwner === savedOwner) {
        const rest: Record<string, string> = {};
        for (const [k, v] of Object.entries(nextPorts)) if (k !== portDevice) rest[k] = v;
        return { ...prev, ports: rest };
      }
      nextPorts[portDevice] = nextOwner;
      return { ...prev, ports: nextPorts };
    });
  };

  const toggleSsid = (groupKey: string, targetNet: VlanNetwork): void => {
    if (data === undefined) return;
    const group = data.ssids.find((g) => g.key === groupKey);
    if (group === undefined || isGuestSsid(group)) return;
    setPending((prev) => {
      const currentOwner = effectiveSsidOwner(groupKey, data, prev);
      const nextOwner = currentOwner === targetNet.id && targetNet.kind !== 'main' ? mainId : targetNet.id;
      const savedOwner = data.networks.find((n) => group.networks.includes(n.id))?.id;
      const nextSsids = { ...prev.ssids };
      if (nextOwner === savedOwner) {
        const rest: Record<string, string> = {};
        for (const [k, v] of Object.entries(nextSsids)) if (k !== groupKey) rest[k] = v;
        return { ...prev, ssids: rest };
      }
      nextSsids[groupKey] = nextOwner;
      return { ...prev, ssids: nextSsids };
    });
  };

  const focusCard = (netId: string): void => {
    setHighlightedId(netId);
    const el = document.getElementById(`vlan-card-${netId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      setHighlightedId((cur) => (cur === netId ? undefined : cur));
    }, 1800);
  };

  return (
    <>
      <PageHeader
        title="VLANs & Ports"
        description="Isolate networks with VLANs and assign Ethernet ports and Wi-Fi to each."
        actions={
          <Button
            disabled={data === undefined || busy}
            onClick={() => {
              if (data !== undefined) {
                setPending(EMPTY_PENDING);
                setDialogDraft(newVlanDraft(data));
              }
            }}
          >
            <PlusIcon /> Add VLAN
          </Button>
        }
      />

      <div className="flex flex-col gap-5 pb-16">
        <ApplyStatus state={toastSource === 'dialog' ? dialogApplyState : applyState} />

        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            {/* Live Flint 4 10-port socket strip */}
            <Card>
              <CardHeading
                icon={EthernetPortIcon}
                title="Physical port map"
                description="Ports 01–10. Each VLAN uses its own br-vlan<ID> bridge."
                action={<GoLink href={href('internet')}>Change Internet port</GoLink>}
              />
              <CardContent className="pt-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 xl:grid-cols-10">
                  {data.ports.map((p) => {
                    const ownerId = effectiveUntaggedOwner(p.device, data, pending);
                    const ownerNet = ownerId === undefined ? undefined : data.networks.find((n) => n.id === ownerId);
                    const taggedNets = data.networks.filter((n) => n.taggedPorts.includes(p.device));
                    return (
                      <button
                        key={p.device}
                        type="button"
                        onClick={() => {
                          if (ownerNet !== undefined) focusCard(ownerNet.id);
                        }}
                        className={cn(
                          'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors',
                          p.isWan
                            ? 'border-info/60 bg-info/10 text-foreground'
                            : ownerNet?.kind === 'main'
                              ? 'border-primary/50 bg-primary/5 text-foreground hover:bg-primary/10'
                              : ownerNet !== undefined
                                ? 'border-warning/60 bg-warning/10 text-foreground hover:bg-warning/15'
                                : 'border-dashed bg-muted/30 text-muted-foreground',
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="font-mono text-xs text-muted-foreground tabular">
                            {p.casePort < 100 ? String(p.casePort).padStart(2, '0') : '–'}
                          </span>
                          <span
                            className={cn('size-2 rounded-full', p.carrier ? 'bg-success' : 'bg-muted-foreground/35')}
                            title={p.carrier ? 'Link up' : 'No cable'}
                          />
                        </div>
                        <span className="truncate text-xs font-semibold">
                          {data.wanPort !== 'wan' ? `${p.label} (${p.device})` : p.label}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {p.isWan
                            ? 'Internet'
                            : ownerNet !== undefined
                              ? ownerNet.vid !== null
                                ? `VLAN ${String(ownerNet.vid)}`
                                : ownerNet.label
                              : 'Unassigned'}
                        </span>
                        <span className="text-xs text-muted-foreground tabular">
                          {p.linkMbit !== undefined
                            ? speedText(p.linkMbit).replace(' Gbit/s', 'G').replace(' Mbit/s', 'M')
                            : p.maxMbit !== undefined
                              ? `max ${speedText(p.maxMbit).replace(' Gbit/s', 'G').replace(' Mbit/s', 'M')}`
                              : p.device}
                        </span>
                        {taggedNets.length > 0 && (
                          <span className="text-xs font-medium text-info">
                            +{taggedNets.map((n) => `T${String(n.vid ?? n.id)}`).join(',')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {mainLockoutRisk && (
              <Note tone="warning" icon={<TriangleAlertIcon />} title="Main Network has no ports or Wi-Fi left">
                You could lose your connection to MilkFlint. Keep at least one connected port or Wi-Fi network on Main Network
                before you save.
              </Note>
            )}

            {/* GL.iNet-style VLAN cards */}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {data.networks.map((net) => {
                const isMain = net.kind === 'main';
                const cardHighlighted = highlightedId === net.id;
                const boundPorts = data.ports.filter(
                  (p) => !p.isWan && effectiveUntaggedOwner(p.device, data, pending) === net.id,
                );
                const taggedSet = new Set(net.taggedPorts);
                const boundSsids = data.ssids.filter((g) => effectiveSsidOwner(g.key, data, pending) === net.id);

                return (
                  <Card
                    key={net.id}
                    id={`vlan-card-${net.id}`}
                    className={cn('flex flex-col transition-shadow', cardHighlighted && 'ring-2 ring-primary')}
                  >
                    <CardContent className="flex flex-1 flex-col gap-4 pt-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate text-base font-semibold">{net.label}</h2>
                            {isMain && <Badge variant="secondary">Main</Badge>}
                            {net.kind === 'guest' && (
                              <Badge variant="outline">{isIotNetwork(net.label) ? 'IoT / Smart home' : 'Guest Wi-Fi'}</Badge>
                            )}
                            {net.kind === 'external' && <Badge variant="outline">Custom bridge</Badge>}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            {net.vid !== null ? (
                              <Badge variant={isMain ? 'default' : 'warning'} className="font-mono tabular">
                                <LayersIcon className="size-3" />
                                <span>VLAN ID: {net.vid}</span>
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                In LuCI: <span className="font-mono">{net.id}</span>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            aria-label={`Edit ${net.label}`}
                            disabled={busy}
                            onClick={() => {
                              setPending(EMPTY_PENDING);
                              setDialogDraft(draftFromVlan(net, data));
                            }}
                          >
                            <PencilIcon className="size-4" />
                          </Button>
                          {!isMain && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-muted-foreground hover:text-destructive"
                              aria-label={
                                net.kind === 'guest'
                                  ? `Delete ${net.label} (managed in ${isIotNetwork(net.label) ? 'IoT Wi-Fi' : 'Guest Wi-Fi'})`
                                  : `Delete ${net.label}`
                              }
                              title={
                                net.kind === 'guest'
                                  ? `Manage or remove this network from the ${isIotNetwork(net.label) ? 'IoT Wi-Fi' : 'Guest Wi-Fi'} page.`
                                  : undefined
                              }
                              disabled={busy || net.kind === 'guest'}
                              onClick={() => {
                                setDeleteTarget(net);
                              }}
                            >
                              <Trash2Icon className="size-4" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <span className="block text-xs text-muted-foreground">Gateway</span>
                          <span className="font-mono tabular">{net.ipaddr !== '' ? net.ipaddr : '—'}</span>
                        </div>
                        <div>
                          <span className="block text-xs text-muted-foreground">Netmask</span>
                          <span className="font-mono tabular">{net.netmask}</span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-muted-foreground">Interfaces</span>
                          <span className="text-xs text-muted-foreground tabular">
                            {boundPorts.length + taggedSet.size} port{boundPorts.length + taggedSet.size === 1 ? '' : 's'} ·{' '}
                            {boundSsids.length} Wi-Fi
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {data.ports.map((p) => {
                            const isUntaggedHere = !p.isWan && effectiveUntaggedOwner(p.device, data, pending) === net.id;
                            const isTaggedHere = !p.isWan && taggedSet.has(p.device);
                            const taggedOther = data.networks.find((n) => n.id !== net.id && n.taggedPorts.includes(p.device));
                            if (!isUntaggedHere && !isTaggedHere && p.isWan) {
                              return (
                                <span
                                  key={p.device}
                                  title="In use for an internet connection. Move that to another port first."
                                  className="inline-flex items-center gap-1 rounded-md border border-dashed bg-muted/30 px-2 py-1 text-xs text-muted-foreground"
                                >
                                  <LockIcon className="size-3" />
                                  {data.wanPort !== 'wan' ? `${p.label} (${p.device})` : p.label}
                                </span>
                              );
                            }
                            return (
                              <button
                                key={p.device}
                                type="button"
                                disabled={busy || p.isWan || isTaggedHere || taggedOther !== undefined}
                                aria-pressed={isUntaggedHere || isTaggedHere}
                                title={
                                  isTaggedHere
                                    ? `Tagged 802.1Q trunk (${p.device}.${String(net.vid ?? '')}). Edit the VLAN to change it.`
                                    : taggedOther !== undefined
                                      ? `${p.label} is tagged in ${taggedOther.label}. Edit that VLAN first.`
                                      : isUntaggedHere
                                        ? isMain
                                          ? `${p.label} is on Main Network`
                                          : `Click to move ${p.label} back to Main Network`
                                        : `Click to bind ${p.label} to ${net.label}`
                                }
                                onClick={() => {
                                  togglePort(p.device, net);
                                }}
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors',
                                  taggedOther !== undefined && 'cursor-not-allowed opacity-60',
                                  isUntaggedHere
                                    ? 'border-primary bg-primary/15 text-foreground'
                                    : isTaggedHere
                                      ? 'border-info bg-info/15 text-foreground'
                                      : 'border-border bg-card text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                                )}
                              >
                                <span
                                  className={cn('size-1.5 rounded-full', p.carrier ? 'bg-success' : 'bg-muted-foreground/40')}
                                />
                                <span>{data.wanPort !== 'wan' ? `${p.label} (${p.device})` : p.label}</span>
                                {isTaggedHere && <span className="font-mono text-info">T</span>}
                              </button>
                            );
                          })}
                        </div>

                        {data.ssids.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {data.ssids.map((g) => {
                              const here = effectiveSsidOwner(g.key, data, pending) === net.id;
                              const guestLocked = isGuestSsid(g);
                              const dupName = data.ssids.filter((other) => other.ssid === g.ssid).length > 1;
                              return (
                                <button
                                  key={g.key}
                                  type="button"
                                  disabled={busy || guestLocked}
                                  aria-pressed={here}
                                  title={
                                    guestLocked
                                      ? 'Guest Wi-Fi SSIDs are managed on the Guest Wi-Fi page.'
                                      : here
                                        ? isMain
                                          ? `${g.ssid} is on Main Network`
                                          : `Click to move ${g.ssid} back to Main Network`
                                        : `Click to bind Wi-Fi "${g.ssid}" to ${net.label}`
                                  }
                                  onClick={() => {
                                    toggleSsid(g.key, net);
                                  }}
                                  className={cn(
                                    'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors',
                                    guestLocked && 'cursor-not-allowed opacity-75',
                                    here
                                      ? 'border-primary bg-primary/15 text-foreground'
                                      : 'border-border bg-card text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                                  )}
                                >
                                  {guestLocked ? <LockIcon className="size-3" /> : <WifiIcon className="size-3" />}
                                  <span className="max-w-32 truncate">{g.ssid}</span>
                                  {guestLocked && <span className="text-muted-foreground">Guest</span>}
                                  {dupName && g.bands.length > 0 && (
                                    <span className="font-mono text-muted-foreground">({g.bands.join('/')})</span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t pt-3">
                        <Badge variant={net.dhcpEnabled ? 'success' : 'outline'}>DHCP {net.dhcpEnabled ? 'on' : 'off'}</Badge>
                        {!isMain && boundPorts.length === 0 && taggedSet.size === 0 && boundSsids.length === 0 && (
                          <Badge variant="warning">No ports or Wi-Fi</Badge>
                        )}
                        {!isMain && net.blockWanSubnet && (
                          <Badge variant="warning" className="gap-1">
                            <ShieldAlertIcon className="size-3" />
                            Block WAN Subnet
                          </Badge>
                        )}
                        {!isMain && net.isolateFromLans && <Badge variant="secondary">Isolated</Badge>}
                        {!isMain && net.blockRouterAdmin && <Badge variant="outline">No admin UI</Badge>}
                        {!isMain && !net.internetAccess && <Badge variant="outline">Offline only</Badge>}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>

      {dialogDraft !== undefined && data !== undefined && (
        <VlanDialog
          key={dialogDraft.isNew ? 'new' : dialogDraft.id}
          open={true}
          initial={dialogDraft}
          state={data}
          busy={busy}
          failureMessage={dialogApplyState.phase === 'failed' ? dialogApplyState.message : undefined}
          onClose={() => {
            if (dialogApplyState.phase === 'failed') resetDialogApply();
            setDialogDraft(undefined);
          }}
          onSave={async (draft) => {
            const changes = saveVlanChanges(draft, data);
            if (changes.length === 0) return true;
            setToastSource('dialog');
            return applyDialog(changes);
          }}
        />
      )}

      {(() => {
        const deleteSqm = deleteTarget !== undefined && data !== undefined ? boundSqmQueue(deleteTarget, data) : undefined;
        const deleteVpnRule =
          deleteTarget?.zoneName !== undefined && data !== undefined
            ? data.firewallSections.some(
                (f) => f['.type'] === 'rule' && f['.name'] === `wg_out_mark_${deleteTarget.zoneName ?? ''}`,
              )
            : false;
        const deleteStaticRoutes =
          deleteTarget !== undefined && data !== undefined
            ? data.networkSections.filter(
                (s) => (s['.type'] === 'route' || s['.type'] === 'route6') && str(s, 'interface') === deleteTarget.id,
              ).length
            : 0;
        const deleteBlocked = deleteTarget?.kind === 'guest' || deleteSqm !== undefined;
        return (
          <Dialog
            open={deleteTarget !== undefined}
            onOpenChange={(open) => {
              if (!open && !busy) setDeleteTarget(undefined);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete {deleteTarget?.label}?</DialogTitle>
                <DialogDescription>
                  {deleteSqm !== undefined ? (
                    <>
                      Smart Queue has a queue bound to <code>{deleteTarget?.bridgeName}</code>. Remove or move that queue on the{' '}
                      <a href={href('sqm')} className="underline">
                        Smart Queue
                      </a>{' '}
                      page before deleting this VLAN.
                    </>
                  ) : deleteTarget?.kind === 'guest' ? (
                    <>
                      {isIotNetwork(deleteTarget.label) ? 'IoT / Smart home' : 'Guest Wi-Fi'} networks are managed on the{' '}
                      <a href={href(isIotNetwork(deleteTarget.label) ? 'wifi-iot' : 'wifi-guest')} className="underline">
                        {isIotNetwork(deleteTarget.label) ? 'IoT Wi-Fi' : 'Guest Wi-Fi'}
                      </a>{' '}
                      page. Its bridge (<code>{deleteTarget.bridgeName}</code>) stays, so existing devices and firewall rules
                      survive upgrades.
                    </>
                  ) : (
                    <>
                      Untagged ports ({deleteTarget?.untaggedPorts.length ?? 0}), tagged trunk ports (
                      {deleteTarget?.taggedPorts.length ?? 0}), and Wi-Fi networks ({deleteTarget?.ssids.length ?? 0}) on{' '}
                      {deleteTarget?.label} will change. Untagged ports and Wi-Fi return to Main Network (<code>{mainId}</code>).
                      The DHCP pool, bridge, and firewall zone are removed.
                      {deleteVpnRule && (
                        <>
                          {' '}
                          <span className="font-medium text-warning">
                            This VLAN goes through Send Through a VPN. Deleting it also removes its VPN routing rules.
                          </span>
                        </>
                      )}
                      {deleteStaticRoutes > 0 && (
                        <>
                          {' '}
                          <span className="font-medium text-warning">
                            Warning: {deleteStaticRoutes} static route{deleteStaticRoutes === 1 ? '' : 's'} reference this VLAN —
                            review Static Routes after deleting.
                          </span>
                        </>
                      )}
                    </>
                  )}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setDeleteTarget(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy || deleteTarget === undefined || data === undefined || deleteBlocked}
                  onClick={() => {
                    if (deleteTarget === undefined || data === undefined || deleteBlocked) return;
                    const target = deleteTarget;
                    setDeleteTarget(undefined);
                    setToastSource('grid');
                    void apply(deleteVlanChanges(target, data));
                  }}
                >
                  Delete VLAN
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

      <SaveBar
        canTry
        visible={dirty}
        busy={busy}
        invalid={mainLockoutRisk}
        onSave={() => {
          if (pendingChanges.length === 0 || mainLockoutRisk) return;
          setToastSource('grid');
          void apply(pendingChanges);
        }}
        onRevert={() => {
          setPending(EMPTY_PENDING);
        }}
      />
    </>
  );
}
