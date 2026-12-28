// A device's side sheet, opened from its row: how it's connected now, its
// name and reserved address (a DHCP host section), its Device control state
// (paused, off until…) with the way there, and its data usage.
import { type ReactElement, useCallback, useState } from 'react';
import { useLoad } from '@/hooks/use-load';
import { deviceStatus } from '../device-control/api';
import { InfoRow } from '@/components/card-heading';
import { SignalReading } from '@/components/charts/signal-bars';
import { EditorSheet } from '@/components/editor-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Change } from '@/lib/api/uci';
import { formatBitrate, formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import { DialogField, SwitchRow } from '../firewall/parts';
import { GoLink } from '@/components/page-kit';
import type { ClientsData, Device } from './api';
import { formatFirstSeen } from './first-seen';
import { DEVICE_ICONS, iconChanges } from './icons';
import { connectionText, deviceLabel, editChanges, nameError, placeLabel, reservedIp, reserveError, startName } from './model';
import { formatLiveSpeed } from './speed';

export function DeviceSheet({
  device,
  data,
  links,
  onClose,
  onSave,
}: {
  device: Device;
  data: ClientsData;
  /** the Firewall and Data usage pages are there (router mode) */
  links: boolean;
  onClose: () => void;
  onSave: (changes: Change[]) => void;
}): ReactElement {
  const [name, setName] = useState(startName(device.name));
  const [icon, setIcon] = useState(device.icon ?? '');
  const [reserve, setReserve] = useState(reservedIp(device.reservation) !== undefined);
  const [ip, setIp] = useState(device.ip ?? '');
  const ipError = reserve ? reserveError(ip, device.mac, data) : undefined;
  const badName = nameError(name);
  // its Device control state, read once the sheet opens (router mode only)
  const control = useLoad(useCallback(async () => (links ? deviceStatus(device.mac) : undefined), [links, device.mac])).data;

  return (
    <EditorSheet
      title={deviceLabel(device.name)}
      description={<span className="font-mono break-all">{device.mac}</span>}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={ipError !== undefined || badName !== undefined}
            onClick={() => {
              onSave([
                ...editChanges(device.reservation?.['.name'], device.mac, name, reserve, ip),
                ...iconChanges(device.mac, device.icon, icon),
              ]);
            }}
          >
            Save &amp; apply
          </Button>
        </>
      }
    >
      <section aria-labelledby="dev-now" className="px-6 pt-4 pb-2">
        <h3 id="dev-now" className="sr-only">
          Now
        </h3>
        <InfoRow label="Connection">{connectionText(device, data.vlanLabels)}</InfoRow>
        {device.network !== undefined && (
          <InfoRow label="Network / VLAN">
            <span className="inline-flex items-center gap-2">
              <span>{placeLabel(device.network, data.vlanLabels)}</span>
              {links && (
                <a href={href('vlans')} className="text-xs font-medium link">
                  Manage
                </a>
              )}
            </span>
          </InfoRow>
        )}
        <InfoRow label="Address">{device.ip === undefined ? 'None yet' : <span className="font-mono">{device.ip}</span>}</InfoRow>
        <InfoRow label="First seen">{formatFirstSeen(device.firstSeen) ?? 'Not recorded yet'}</InfoRow>
        {(device.down !== undefined || device.up !== undefined) && (
          <InfoRow label="Live speed">{formatLiveSpeed(device.down, device.up, formatBitrate) ?? '—'}</InfoRow>
        )}
        {device.wifi !== undefined && (
          <>
            <InfoRow label="Signal">
              <SignalReading dbm={device.wifi.signal} snr={device.wifi.snr} empty="—" className="justify-end" />
            </InfoRow>
            <InfoRow label="Link speed">{device.wifi.rate === undefined ? '—' : formatBitrate(device.wifi.rate)}</InfoRow>
            <InfoRow label="Connected for">
              {device.wifi.connected === undefined ? '—' : formatDuration(device.wifi.connected)}
            </InfoRow>
          </>
        )}
        {device.leaseExpires !== undefined && device.leaseExpires > 0 && (
          <InfoRow label="Address lease">{formatDuration(device.leaseExpires)} left</InfoRow>
        )}
      </section>
      <div className="flex flex-col gap-5 border-t px-6 py-5">
        <DialogField
          id="dev-name"
          label="Name"
          hint="Shown on these pages. Your other devices can reach it by this name too."
          error={badName}
        >
          <Input
            id="dev-name"
            value={name}
            placeholder="e.g. living-room-tv"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={badName !== undefined}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </DialogField>
        <DialogField id="dev-icon" label="Icon">
          <Select
            value={icon === '' ? 'auto' : icon}
            onValueChange={(v) => {
              setIcon(v === 'auto' ? '' : v);
            }}
          >
            <SelectTrigger id="dev-icon">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">By its connection</SelectItem>
              {Object.entries(DEVICE_ICONS).map(([key, { label, icon: Icon }]) => (
                <SelectItem key={key} value={key}>
                  <span className="flex items-center gap-2">
                    <Icon className="size-4 text-muted-foreground" aria-hidden="true" /> {label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </DialogField>
        <SwitchRow
          id="dev-reserve"
          checked={reserve}
          onChange={setReserve}
          title="Always give it the same address"
          hint="Handy for port forwards and printers."
          why={
            <>
              A DHCP reservation: a host section in <code className="font-mono">/etc/config/dhcp</code> with its MAC address and{' '}
              <code className="font-mono">ip</code>. The device switches when it next renews its address, or when you reconnect
              it.
            </>
          }
        />
        {reserve && (
          <DialogField id="dev-ip" label="IP address" error={ipError}>
            <Input
              id="dev-ip"
              value={ip}
              className="font-mono"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={ipError !== undefined}
              onChange={(e) => {
                setIp(e.target.value.trim());
              }}
            />
          </DialogField>
        )}
      </div>
      {links && (
        <section aria-labelledby="dev-more" className="flex flex-col gap-3 border-t px-6 py-5">
          <h3 id="dev-more" className="text-sm font-medium">
            More for this device
          </h3>
          <div className="flex flex-col gap-1">
            <GoLink href={`${href('data-statistics')}/${device.mac}`}>Its data usage</GoLink>
            <p className="text-xs text-muted-foreground">What it has downloaded and uploaded this period.</p>
          </div>
          <div className="flex flex-col gap-1">
            <GoLink href={`${href('device-control')}/${device.mac}`}>
              {control === undefined ? 'When it may use the internet' : 'Device Control'}
            </GoLink>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {control === undefined
                ? 'On Device Control: a bedtime, school hours, a pause, or blocked always.'
                : `${control.who === undefined ? '' : `${control.who} · `}${control.text}${control.next === undefined ? '' : `. ${control.next}`}.`}
            </p>
          </div>
        </section>
      )}
    </EditorSheet>
  );
}
