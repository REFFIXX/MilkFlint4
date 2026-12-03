import type { ReactElement } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { randomLocalMac } from '@/lib/api/network';
import { type InterfaceDraft, validateInterface } from './model';

const PROTOS = [
  { value: 'dhcp', label: 'DHCP client' },
  { value: 'static', label: 'Static address' },
  { value: 'dhcpv6', label: 'DHCPv6 client' },
  { value: 'pppoe', label: 'PPPoE' },
  { value: 'none', label: 'Unmanaged' },
];

export function InterfaceDialog({
  draft,
  existingNames,
  deviceNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: InterfaceDraft | undefined;
  existingNames: ReadonlySet<string>;
  deviceNames: readonly string[];
  busy: boolean;
  onChange: (next: InterfaceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  return (
    <Dialog
      open={draft !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {draft !== undefined && (
        <InterfaceDialogBody
          draft={draft}
          existingNames={existingNames}
          deviceNames={deviceNames}
          busy={busy}
          onChange={onChange}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}

function InterfaceDialogBody({
  draft: d,
  existingNames,
  deviceNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: InterfaceDraft;
  existingNames: ReadonlySet<string>;
  deviceNames: readonly string[];
  busy: boolean;
  onChange: (next: InterfaceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof InterfaceDraft>(key: K, value: InterfaceDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateInterface(d, existingNames);
  const invalid = Object.keys(errors).length > 0;

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{d.isNew ? 'Add network interface' : `Edit ${d.name}`}</DialogTitle>
        <DialogDescription>Configure protocol, attached device, routing, and boot behavior.</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {d.isNew && (
          <Field id="iface-name" label="Interface name" error={errors.name}>
            <Input
              id="iface-name"
              className="font-mono"
              placeholder="iot"
              value={d.name}
              aria-invalid={errors.name !== undefined}
              onChange={(e) => {
                set('name', e.target.value);
              }}
            />
          </Field>
        )}
        <Field
          id="iface-proto"
          label="Protocol"
          {...explain('Address assignment method for this interface.', [`network.${d.name !== '' ? d.name : 'iface'}.proto`])}
        >
          <Select
            value={PROTOS.some((p) => p.value === d.proto) ? d.proto : 'custom'}
            onValueChange={(v) => {
              if (v !== 'custom') set('proto', v);
            }}
          >
            <SelectTrigger id="iface-proto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROTOS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
              {!PROTOS.some((p) => p.value === d.proto) && (
                <SelectItem value="custom">{d.proto} (managed by specialized page)</SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
        <Field id="iface-dev" label="Device">
          <Input
            id="iface-dev"
            list="netiface-dev-list"
            className="font-mono"
            placeholder="br-lan"
            value={d.device}
            onChange={(e) => {
              set('device', e.target.value);
            }}
          />
          <datalist id="netiface-dev-list">
            {deviceNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </Field>
        {d.proto === 'static' && (
          <>
            <Field id="iface-ip" label="IPv4 address" error={errors.ipaddr}>
              <Input
                id="iface-ip"
                className="font-mono"
                value={d.ipaddr}
                aria-invalid={errors.ipaddr !== undefined}
                onChange={(e) => {
                  set('ipaddr', e.target.value.trim());
                }}
              />
            </Field>
            <Field id="iface-mask" label="IPv4 netmask" error={errors.netmask}>
              <Input
                id="iface-mask"
                className="font-mono"
                value={d.netmask}
                aria-invalid={errors.netmask !== undefined}
                onChange={(e) => {
                  set('netmask', e.target.value.trim());
                }}
              />
            </Field>
            <Field id="iface-gw" label="IPv4 gateway" error={errors.gateway}>
              <Input
                id="iface-gw"
                className="font-mono"
                placeholder="Optional"
                value={d.gateway}
                aria-invalid={errors.gateway !== undefined}
                onChange={(e) => {
                  set('gateway', e.target.value.trim());
                }}
              />
            </Field>
            <Field id="iface-dns" label="Custom DNS servers" error={errors.dns}>
              <Input
                id="iface-dns"
                className="font-mono"
                placeholder="1.1.1.1, 9.9.9.9"
                value={d.dns}
                aria-invalid={errors.dns !== undefined}
                onChange={(e) => {
                  set('dns', e.target.value);
                }}
              />
            </Field>
          </>
        )}
        <Field id="iface-auto" label="Bring up on boot">
          <Switch
            id="iface-auto"
            checked={d.auto}
            onCheckedChange={(v) => {
              set('auto', v);
            }}
          />
        </Field>
        <Field id="iface-defroute" label="Use default gateway">
          <Switch
            id="iface-defroute"
            checked={d.defaultroute}
            onCheckedChange={(v) => {
              set('defaultroute', v);
            }}
          />
        </Field>
        <Field id="iface-peerdns" label="Use DNS servers advertised by peer">
          <Switch
            id="iface-peerdns"
            checked={d.peerdns}
            onCheckedChange={(v) => {
              set('peerdns', v);
            }}
          />
        </Field>
        <Field id="iface-metric" label="Gateway metric" error={errors.metric}>
          <Input
            id="iface-metric"
            className="max-w-32 tabular"
            inputMode="numeric"
            placeholder="0"
            value={d.metric}
            aria-invalid={errors.metric !== undefined}
            onChange={(e) => {
              set('metric', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="iface-mtu" label="Override MTU" error={errors.mtu}>
          <Input
            id="iface-mtu"
            className="max-w-32 tabular"
            inputMode="numeric"
            placeholder="Device default"
            value={d.mtu}
            aria-invalid={errors.mtu !== undefined}
            onChange={(e) => {
              set('mtu', e.target.value.trim());
            }}
          />
        </Field>
        {d.macaddr !== '' && (
          <Field
            id="iface-mac"
            label="Legacy MAC override"
            {...explain('Prefer setting MAC overrides on Devices rather than on the logical interface.', [])}
            error={errors.macaddr}
          >
            <div className="flex flex-wrap gap-2">
              <Input
                id="iface-mac"
                className="min-w-0 flex-1 font-mono"
                value={d.macaddr}
                aria-invalid={errors.macaddr !== undefined}
                onChange={(e) => {
                  set('macaddr', e.target.value);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  set('macaddr', randomLocalMac());
                }}
              >
                Random
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  set('macaddr', '');
                }}
              >
                Clear
              </Button>
            </div>
          </Field>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy ? 'Saving…' : 'Save & apply'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
