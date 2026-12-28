import { EthernetPortIcon, LoaderCircleIcon, LockIcon, WifiIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn, errorMessage } from '@/lib/utils';
import { speedText } from '../dashboard/ports';
import { isGuestSsid, nextFreeSubnet, type PortBindMode, validateVlanDraft, type VlanDraft, type VlanState } from './model';

const LEASE_OPTIONS = [
  { value: '1h', label: '1 hour' },
  { value: '4h', label: '4 hours' },
  { value: '12h', label: '12 hours' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '1 week' },
] as const;

function portModeOf(d: VlanDraft, device: string): PortBindMode {
  if (d.untaggedPorts.includes(device)) return 'untagged';
  if (d.taggedPorts.includes(device)) return 'tagged';
  return 'off';
}

function cyclePortMode(current: PortBindMode, allowTagged: boolean): PortBindMode {
  if (current === 'off') return 'untagged';
  if (current === 'untagged') return allowTagged ? 'tagged' : 'off';
  return 'off';
}

export function VlanDialog({
  open,
  initial,
  state,
  busy,
  failureMessage,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: VlanDraft;
  state: VlanState;
  busy: boolean;
  failureMessage?: string | undefined;
  onClose: () => void;
  onSave: (draft: VlanDraft) => Promise<boolean>;
}): ReactElement {
  const [draft, setDraft] = useState<VlanDraft>(initial);
  const [error, setError] = useState<string>();
  const current = draft.isNew ? undefined : state.networks.find((n) => n.id === draft.id);
  const isMain = current?.kind === 'main';
  const mainNotStatic = isMain && current.proto !== 'static';
  const allowTagged = !isMain && /^\d+$/.test(draft.vid.trim()) && Number(draft.vid.trim()) >= 2;
  const errors = validateVlanDraft(draft, state);
  const main = state.networks.find((n) => n.kind === 'main');
  const enabledSsidKeys = new Set(state.ssids.filter((g) => g.enabled).map((g) => g.key));
  let mainLockout = false;
  if (main !== undefined) {
    if (isMain) {
      const remainingPorts = draft.untaggedPorts.filter((p) => p !== state.wanPort);
      const hasEnabledSsid = draft.ssids.some((s) => enabledSsidKeys.has(s));
      mainLockout = remainingPorts.length === 0 && !hasEnabledSsid;
    } else {
      const returnedToMain =
        current === undefined
          ? []
          : current.untaggedPorts.filter(
              (p) =>
                p !== state.wanPort &&
                !draft.untaggedPorts.includes(p) &&
                !draft.taggedPorts.includes(p) &&
                !state.networks.some((n) => n.id !== current.id && n.id !== main.id && n.untaggedPorts.includes(p)),
            );
      const remainingMainPorts = new Set([
        ...main.untaggedPorts.filter((p) => !draft.untaggedPorts.includes(p)),
        ...returnedToMain,
      ]);
      const remainingMainEnabledSsids = state.ssids.filter((g) => {
        if (!g.enabled || isGuestSsid(g)) return false;
        const onMain = g.networks.includes(main.id);
        const onCurrent = current !== undefined && g.networks.includes(current.id);
        const chosenHere = draft.ssids.includes(g.key);
        if (chosenHere) return false;
        return onMain || onCurrent;
      });
      mainLockout = remainingMainPorts.size === 0 && remainingMainEnabledSsids.length === 0;
    }
  }
  const hasErrors = Object.keys(errors).length > 0 || mainLockout;

  const set = <K extends keyof VlanDraft>(key: K, value: VlanDraft[K]): void => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setError(undefined);
  };

  const togglePort = (device: string): void => {
    setDraft((prev) => {
      const next = cyclePortMode(portModeOf(prev, device), allowTagged);
      const untagged = prev.untaggedPorts.filter((p) => p !== device);
      const tagged = prev.taggedPorts.filter((p) => p !== device);
      if (next === 'untagged') untagged.push(device);
      if (next === 'tagged') tagged.push(device);
      return { ...prev, untaggedPorts: untagged, taggedPorts: tagged };
    });
    setError(undefined);
  };

  const toggleSsid = (key: string): void => {
    setDraft((prev) => {
      const exists = prev.ssids.includes(key);
      return {
        ...prev,
        ssids: exists ? prev.ssids.filter((s) => s !== key) : [...prev.ssids, key],
      };
    });
    setError(undefined);
  };

  const handleVidChange = (raw: string): void => {
    const clean = raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, 4);
    setDraft((prev) => {
      if (!prev.isNew) return { ...prev, vid: clean };
      const vidNum = Number(clean);
      const autoLabel = /^VLAN \d+$/.test(prev.label) && vidNum >= 2 && vidNum <= 4094 ? `VLAN ${String(vidNum)}` : prev.label;
      const autoIp =
        /^192\.168\.\d+\.1$/.test(prev.ipaddr) && vidNum >= 2 && vidNum <= 254
          ? nextFreeSubnet(vidNum, state.networks)
          : prev.ipaddr;
      return { ...prev, vid: clean, label: autoLabel, ipaddr: autoIp };
    });
    setError(undefined);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{draft.isNew ? 'Add VLAN network' : `Edit ${current?.label ?? draft.label}`}</DialogTitle>
          <DialogDescription>
            {isMain
              ? 'Gateway, DHCP pool, ports, and Wi-Fi of the Main Network (VLAN 1).'
              : 'Each VLAN gets its own bridge, IP subnet, DHCP pool, and firewall zone. Untagged ports you pick leave their previous network.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 py-2">
          <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <Field id="vlan-label" label="Network name" error={errors.label}>
              <Input
                id="vlan-label"
                placeholder="Homelab Network"
                value={draft.label}
                aria-invalid={errors.label !== undefined}
                onChange={(e) => {
                  set('label', e.target.value);
                }}
              />
            </Field>
            <Field
              id="vlan-vid"
              label="VLAN ID"
              {...explain(
                isMain
                  ? 'Main Network uses untagged VLAN 1 on br-lan.'
                  : '802.1Q VLAN tag (2–4094). It names the interface (vlan<ID>) and tags trunk ports.',
                [`milkflint.${draft.id}.vid`],
                isMain ? undefined : { recommended: 'Match your managed switch VLAN ID' },
              )}
              error={errors.vid}
            >
              <Input
                id="vlan-vid"
                inputMode="numeric"
                className="font-mono tabular"
                disabled={isMain || (!draft.isNew && current?.kind === 'custom')}
                value={isMain ? '1' : draft.vid}
                aria-invalid={errors.vid !== undefined}
                onChange={(e) => {
                  handleVidChange(e.target.value);
                }}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="vlan-ip" label="Gateway IP" error={errors.ipaddr}>
              <Input
                id="vlan-ip"
                className="font-mono tabular"
                placeholder="192.168.44.1"
                disabled={mainNotStatic}
                value={draft.ipaddr}
                aria-invalid={errors.ipaddr !== undefined}
                onChange={(e) => {
                  set('ipaddr', e.target.value.trim());
                }}
              />
            </Field>
            <Field id="vlan-mask" label="Netmask" error={errors.netmask}>
              <Input
                id="vlan-mask"
                className="font-mono tabular"
                placeholder="255.255.255.0"
                disabled={mainNotStatic}
                value={draft.netmask}
                aria-invalid={errors.netmask !== undefined}
                onChange={(e) => {
                  set('netmask', e.target.value.trim());
                }}
              />
            </Field>
          </div>
          {mainNotStatic && (
            <p className="-mt-3 text-xs text-muted-foreground">
              Main Network uses {current.proto} addressing (Access Point mode). Change it on the Operating Mode page.
            </p>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Physical Ethernet ports</span>
              <span className="text-xs text-muted-foreground">
                {allowTagged ? 'Click to cycle: Off → Untagged → Tagged' : 'Click to toggle access port binding'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {state.ports.map((p) => {
                const mode = portModeOf(draft, p.device);
                const owner =
                  mode === 'off'
                    ? state.networks.find((n) => n.id !== draft.id && n.untaggedPorts.includes(p.device))
                    : undefined;
                return (
                  <button
                    key={p.device}
                    type="button"
                    disabled={p.isWan}
                    aria-pressed={mode !== 'off'}
                    title={
                      p.isWan
                        ? 'In use for an internet connection. Move that to another port first.'
                        : owner !== undefined
                          ? `Currently on ${owner.label}. Click to move it here.`
                          : p.label
                    }
                    onClick={() => {
                      togglePort(p.device);
                    }}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors',
                      p.isWan
                        ? 'cursor-not-allowed border-dashed bg-muted/40 text-muted-foreground opacity-70'
                        : mode === 'untagged'
                          ? 'border-primary bg-primary/10 text-foreground ring-1 ring-primary'
                          : mode === 'tagged'
                            ? 'border-info bg-info/10 text-foreground ring-1 ring-info'
                            : 'bg-card text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-1">
                      {p.isWan ? <LockIcon className="size-3.5" /> : <EthernetPortIcon className="size-3.5" />}
                      <span
                        className={cn('size-2 rounded-full', p.carrier ? 'bg-success' : 'bg-muted-foreground/35')}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-xs font-semibold">
                      {state.wanPort !== 'wan' ? `${p.label} (${p.device})` : p.label}
                    </span>
                    <span className="text-xs text-muted-foreground tabular">
                      {p.isWan
                        ? 'WAN'
                        : mode === 'untagged'
                          ? 'Untagged'
                          : mode === 'tagged'
                            ? `Tagged .${draft.vid}`
                            : p.maxMbit !== undefined
                              ? speedText(p.maxMbit).replace(' Gbit/s', 'G').replace(' Mbit/s', 'M')
                              : p.device}
                    </span>
                  </button>
                );
              })}
            </div>
            {errors.untaggedPorts !== undefined && <p className="text-xs text-destructive">{errors.untaggedPorts}</p>}
            {errors.taggedPorts !== undefined && <p className="text-xs text-destructive">{errors.taggedPorts}</p>}
            {mainLockout && (
              <p role="alert" className="text-xs text-destructive">
                Keep at least one port or Wi-Fi network on Main Network, or you lose access to MilkFlint.
              </p>
            )}
          </div>

          {state.ssids.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">Wi-Fi networks</span>
                {isMain && (
                  <span className="text-xs text-muted-foreground">
                    To move a Wi-Fi network off Main Network, assign it to another VLAN instead.
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {state.ssids.map((g) => {
                  const guestLocked = isGuestSsid(g);
                  const active = draft.ssids.includes(g.key);
                  const lockedOnMain = isMain && active;
                  const disabled = lockedOnMain || guestLocked;
                  return (
                    <button
                      key={g.key}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      title={
                        guestLocked
                          ? 'Guest Wi-Fi SSIDs are managed on the Guest Wi-Fi page.'
                          : lockedOnMain
                            ? 'Assign this SSID to another VLAN to move it off Main Network.'
                            : undefined
                      }
                      onClick={() => {
                        toggleSsid(g.key);
                      }}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                        disabled && 'cursor-not-allowed opacity-80',
                        active
                          ? 'border-primary bg-primary/10 text-foreground ring-1 ring-primary'
                          : 'bg-card text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                      )}
                    >
                      {guestLocked ? <LockIcon className="size-3.5" /> : <WifiIcon className="size-3.5" />}
                      <span>{g.ssid}</span>
                      {guestLocked && <Badge variant="outline">Guest Wi-Fi</Badge>}
                      {g.bands.length > 0 && <Badge variant="outline">{g.bands.join('/')}</Badge>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="divide-y rounded-lg border px-4">
            <Field id="vlan-dhcp" label="DHCP server" hint="Assign IPv4 addresses automatically to devices on this network.">
              <Switch
                id="vlan-dhcp"
                disabled={mainNotStatic}
                checked={draft.dhcpEnabled}
                onCheckedChange={(v) => {
                  set('dhcpEnabled', v);
                }}
              />
            </Field>
            {draft.dhcpEnabled && (
              <div className="grid gap-3 py-3 sm:grid-cols-3">
                <Field id="vlan-start" label="Pool start" error={errors.start}>
                  <Input
                    id="vlan-start"
                    inputMode="numeric"
                    className="tabular"
                    value={draft.start}
                    onChange={(e) => {
                      set('start', e.target.value.replace(/\D/g, ''));
                    }}
                  />
                </Field>
                <Field id="vlan-limit" label="Pool size" error={errors.limit}>
                  <Input
                    id="vlan-limit"
                    inputMode="numeric"
                    className="tabular"
                    value={draft.limit}
                    onChange={(e) => {
                      set('limit', e.target.value.replace(/\D/g, ''));
                    }}
                  />
                </Field>
                <Field id="vlan-lease" label="Lease time">
                  <Select
                    value={draft.leasetime}
                    onValueChange={(v) => {
                      set('leasetime', v);
                    }}
                  >
                    <SelectTrigger id="vlan-lease">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEASE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  id="vlan-dns"
                  label={isMain ? 'DNS servers for this network' : 'DNS servers for this VLAN'}
                  hint={
                    isMain
                      ? 'Optional IPv4 DNS addresses, separated by commas. Devices use these instead of the router. For a server on another VLAN, the firewall opens only port 53 of that server. This is the same setting as “Your devices’ DNS server” on the DNS page. It turns “Catch devices with their own DNS” off.'
                      : 'Optional IPv4 DNS addresses, separated by commas. Devices use these instead of the router. For a server on another network of this router, the firewall opens only port 53 of that server. The DNS page then does not catch this VLAN’s lookups.'
                  }
                  error={errors.dnsServers}
                >
                  <Input
                    id="vlan-dns"
                    className="font-mono tabular"
                    placeholder="192.168.44.153, 1.1.1.1"
                    value={draft.dnsServers}
                    aria-invalid={errors.dnsServers !== undefined}
                    onChange={(e) => {
                      set('dnsServers', e.target.value);
                    }}
                  />
                </Field>
              </div>
            )}

            {!isMain && (
              <>
                <Field id="vlan-internet" label="Internet access">
                  <Switch
                    id="vlan-internet"
                    checked={draft.internetAccess}
                    onCheckedChange={(v) => {
                      set('internetAccess', v);
                    }}
                  />
                </Field>
                <Field id="vlan-isolate" label="Isolate from other LANs">
                  <Switch
                    id="vlan-isolate"
                    checked={draft.isolateFromLans}
                    onCheckedChange={(v) => {
                      set('isolateFromLans', v);
                    }}
                  />
                </Field>
                <Field
                  id="vlan-block-admin"
                  label="Block router admin access"
                  {...explain(
                    'Blocks SSH and the web interface from this VLAN. DHCP (UDP 67–68) and DNS (TCP/UDP 53) stay open.',
                    [],
                    { recommended: 'On for untrusted VLANs' },
                  )}
                >
                  <Switch
                    id="vlan-block-admin"
                    checked={draft.blockRouterAdmin}
                    onCheckedChange={(v) => {
                      set('blockRouterAdmin', v);
                    }}
                  />
                </Field>
                <Field
                  id="vlan-block-wan-subnet"
                  label="Block WAN subnet"
                  {...explain(
                    'Blocks this VLAN from private addresses beyond the WAN port (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16).',
                    [],
                    { recommended: 'On when double-NATed behind another router' },
                  )}
                >
                  <Switch
                    id="vlan-block-wan-subnet"
                    checked={draft.blockWanSubnet}
                    onCheckedChange={(v) => {
                      set('blockWanSubnet', v);
                    }}
                  />
                </Field>
              </>
            )}
          </div>

          {(error ?? failureMessage) !== undefined && (
            <p role="alert" className="text-sm text-destructive">
              {error ?? failureMessage}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || hasErrors}
            onClick={() => {
              setError(undefined);
              void onSave(draft)
                .then((ok) => {
                  if (ok) onClose();
                })
                .catch((err: unknown) => {
                  setError(errorMessage(err));
                });
            }}
          >
            {busy && <LoaderCircleIcon className="animate-spin" />}
            {busy ? 'Applying…' : draft.isNew ? 'Create VLAN' : 'Save VLAN'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
