// Guest Wi-Fi: networks of their own for visitors and smart-home devices. The
// page opens on the answer (each guest network, on or off, the devices on it
// now and the QR code to join it), then the chosen network's settings in
// tiers, with what its devices may reach and who's on it beside them. A new
// network starts from what it's for (visitors or smart home); every setting
// can change before it's saved.
import { PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveArea } from '@/components/save-area';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { href } from '@/lib/router';
import { withSqmSync } from '../sqm/sync';
import { loadAllGuests, loadGuest } from './api';
import { GUEST_IDS, type GuestId, isIotNetwork } from './guest';
import {
  blankNet,
  type Errors,
  type Kind,
  labelOf,
  type NetData,
  type NetForm,
  newForm,
  removal,
  saveWarnings,
  toChanges,
  validate,
} from './model';
import { GuestOverview } from './overview';
import { NetworkSettings } from './settings';
import { ConnectedNow, WhatItGets } from './side';

export function GuestWifiPage({ scope = 'guest' }: { scope?: 'guest' | 'iot' } = {}): ReactElement {
  const isIot = scope === 'iot';
  const { data, error, loading, reload } = useLoad(loadGuest);
  const [edit, setEdit] = useState<NetForm[]>();
  const [selected, setSelected] = useState<GuestId>();
  // what each network added here and not saved yet is for: its kinds stay shown to switch
  const [kinds, setKinds] = useState<Partial<Record<GuestId, Kind>>>({});
  const [confirmRemove, setConfirmRemove] = useState<NetData>();
  const onApplied = useCallback(() => {
    setEdit(undefined);
    setKinds({});
    reload();
  }, [reload]);
  const { state, apply } = useApply(onApplied);
  // the devices on every guest network, in one look at the access points
  const anySaved = (data?.nets.length ?? 0) > 0;
  const guests = usePoll(() => (anySaved ? loadAllGuests() : Promise.resolve(undefined)), 5000, anySaved ? 'on' : 'off').data;

  const saved = data?.nets.map((n) => n.form) ?? [];
  const forms = edit ?? saved;
  // Filter by persisted kind (or saved label for older configs) so renaming a network never jumps between pages.
  const belongsHere = (f: NetForm): boolean => {
    const base = saved.find((s) => s.id === f.id) ?? f;
    const k = kinds[f.id] ?? base.kind;
    const iot = k !== undefined ? k === 'devices' : isIotNetwork(labelOf(base));
    return isIot ? iot : !iot;
  };
  const visibleForms = forms.filter(belongsHere);
  const netOf = (f: NetForm): NetData | undefined =>
    data === undefined ? undefined : (data.nets.find((n) => n.id === f.id) ?? blankNet(f, data));
  const errorsOf = (f: NetForm): Errors => {
    const net = netOf(f);
    return data === undefined || net === undefined
      ? {}
      : validate(
          f,
          net,
          data,
          forms.filter((o) => o.id !== f.id),
        );
  };
  const changed = (f: NetForm): boolean => JSON.stringify(f) !== JSON.stringify(saved.find((s) => s.id === f.id));
  const dirty = edit !== undefined && (edit.length !== saved.length || edit.some(changed));
  const invalid = forms.some((f) => Object.keys(errorsOf(f)).length > 0);
  const current = visibleForms.find((f) => f.id === selected) ?? visibleForms[0];
  const currentNet = current === undefined ? undefined : netOf(current);
  const errors = current === undefined ? {} : errorsOf(current);
  const freeId = GUEST_IDS.find((id) => !forms.some((f) => f.id === id));
  const setUp = currentNet !== undefined && data?.nets.some((n) => n.id === currentNet.id) === true;

  const update = (f: NetForm): void => {
    setEdit(forms.map((o) => (o.id === f.id ? f : o)));
  };
  const add = (kind: Kind): void => {
    if (data === undefined || freeId === undefined) return;
    const f = newForm(freeId, kind, data, forms);
    setEdit([...forms, f].sort((a, b) => GUEST_IDS.indexOf(a.id) - GUEST_IDS.indexOf(b.id)));
    setKinds((k) => ({ ...k, [f.id]: kind }));
    setSelected(f.id);
  };
  // a network not saved yet starts again from the other kind
  const switchKind = (f: NetForm, kind: Kind): void => {
    if (data === undefined) return;
    update(
      newForm(
        f.id,
        kind,
        data,
        forms.filter((o) => o.id !== f.id),
      ),
    );
    setKinds((k) => ({ ...k, [f.id]: kind }));
  };
  const remove = (): void => {
    if (current === undefined || currentNet === undefined) return;
    if (setUp) setConfirmRemove(currentNet);
    else {
      // not saved yet: it just goes
      const rest = forms.filter((f) => f.id !== current.id);
      setEdit(rest.length === saved.length && !rest.some(changed) ? undefined : rest);
    }
  };

  return (
    <>
      <PageHeader
        title={isIot ? 'IoT Wi-Fi' : 'Guest Wi-Fi'}
        description={
          isIot ? 'Isolated smart-home networks for plugs, bulbs, cameras, and hubs.' : 'Isolated networks for visitors.'
        }
        actions={
          data !== undefined &&
          visibleForms.length > 0 &&
          (freeId !== undefined ? (
            <Button
              variant="outline"
              onClick={() => {
                add(isIot ? 'devices' : 'visitors');
              }}
            >
              <PlusIcon />
              {isIot ? 'Add IoT network' : 'Add guest network'}
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">All {String(GUEST_IDS.length)} guest &amp; IoT slots in use</span>
          ))
        }
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : current === undefined || currentNet === undefined ? (
          <Card>
            <CardHeading
              title={isIot ? 'No IoT network yet' : 'No guest network yet'}
              description={
                freeId === undefined
                  ? `All ${String(GUEST_IDS.length)} guest & IoT slots are in use. Remove one on ${isIot ? 'Guest Wi-Fi' : 'IoT Wi-Fi'} to add another.`
                  : isIot
                    ? 'Starts with 2.4 GHz, WPA2-only, devices allowed to talk to each other, and a 12-hour lease.'
                    : 'Starts with WPA2/WPA3, client isolation, and a 1-hour lease. You can adjust every setting before saving.'
              }
            />
            <CardContent>
              {freeId === undefined ? (
                <Button variant="outline" asChild>
                  <a href={href(isIot ? 'wifi-guest' : 'wifi-iot')}>{isIot ? 'Open Guest Wi-Fi' : 'Open IoT Wi-Fi'}</a>
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    add(isIot ? 'devices' : 'visitors');
                  }}
                >
                  <PlusIcon />
                  {isIot ? 'Add IoT network' : 'Add guest network'}
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <>
            <GuestOverview
              forms={visibleForms}
              saved={saved}
              radios={data.radios}
              guests={guests}
              selected={current.id}
              onSelect={setSelected}
              scope={scope}
            />
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
              <NetworkSettings
                key={current.id}
                form={current}
                net={currentNet}
                data={data}
                errors={errors}
                kind={undefined}
                setUp={setUp}
                busy={state.phase === 'applying'}
                onChange={update}
                onKind={(k) => {
                  switchKind(current, k);
                }}
                onRemove={remove}
              />
              <div className="flex flex-col gap-4">
                {setUp && <ConnectedNow guests={guests?.[current.id]} on={currentNet.form.enabled} />}
                <WhatItGets
                  form={current}
                  access={currentNet.access}
                  others={forms.filter((f) => f.id !== current.id)}
                  scope={scope}
                />
              </div>
            </div>
          </>
        )}
      </div>
      <SaveArea
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={invalid}
        warnings={(() => {
          const lines = data === undefined || edit === undefined ? [] : saveWarnings(forms, saved, data.radios);
          return lines.length === 0 ? [] : [...lines, 'Your main network keeps running.'];
        })()}
        confirm={undefined}
        onSave={() => {
          if (data === undefined) return;
          const changes = forms.filter(changed).flatMap((f) => {
            const net = netOf(f);
            if (net === undefined) return [];
            const base = saved.find((s) => s.id === f.id) ?? f;
            const resolvedKind: Kind = f.kind ?? kinds[f.id] ?? (isIotNetwork(labelOf(base)) ? 'devices' : 'visitors');
            return toChanges(net.meta === undefined && f.kind === undefined ? f : { ...f, kind: resolvedKind }, net, data);
          });
          void apply(changes, withSqmSync(changes));
        }}
        onRevert={() => {
          setEdit(undefined);
          setKinds({});
        }}
      />
      <Dialog
        open={confirmRemove !== undefined}
        onOpenChange={(open) => {
          if (!open) setConfirmRemove(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {confirmRemove === undefined ? 'this network' : labelOf(confirmRemove.form)}?</DialogTitle>
            <DialogDescription>
              Its access points, its interface and address, its DHCP pool, its firewall zone and rules and its speed limit all go,
              here. To only pause it, turn it off instead.{dirty ? ' Changes you haven’t saved are dropped too.' : ''}
            </DialogDescription>
          </DialogHeader>
          {confirmRemove !== undefined && Object.keys(confirmRemove.aps).length > 0 && (
            <Alert variant="warning">
              <TriangleAlertIcon />
              <AlertDescription>Its devices are disconnected; your main network keeps running.</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setConfirmRemove(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const net = confirmRemove;
                setConfirmRemove(undefined);
                if (net !== undefined) {
                  const changes = removal(net, data?.network);
                  void apply(changes, withSqmSync(changes));
                }
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
