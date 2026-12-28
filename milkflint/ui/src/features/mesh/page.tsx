// 802.11s mesh via mesh11sd: role, shared identity, live peers, first-boot export.
import { CheckIcon, CopyIcon, DownloadIcon, RouterIcon, WaypointsIcon } from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { MoreSettings } from '@/components/more-settings';
import { GoLink } from '@/components/page-kit';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getBoard } from '@/lib/api/system';
import { getConfig } from '@/lib/api/uci';
import { copyText } from '@/lib/copy-text';
import { href } from '@/lib/router';
import { call } from '@/lib/ubus';
import { cn } from '@/lib/utils';
import { getMeshStatus, reloadMesh } from './api';
import { NetworkCard } from './network-card';
import { supports25RoamingMesh } from './compat';
import {
  encryptionLabel,
  firstBootScript,
  type GateEncryption,
  type MeshBand,
  type MeshForm,
  type MeshRole,
  readForm,
  takesOver,
  toChanges,
  validateForm,
} from './model';

interface Data {
  form: MeshForm;
  mesh: Awaited<ReturnType<typeof getConfig>>;
  milkflint: Awaited<ReturnType<typeof getConfig>>;
  wireless: Awaited<ReturnType<typeof getConfig>>;
  compatible: boolean;
  versionLabel: string;
}

async function load(): Promise<Data> {
  const [mesh, milkflint, wireless, board] = await Promise.all([
    getConfig('mesh11sd').catch(() => []),
    getConfig('milkflint').catch(() => []),
    getConfig('wireless').catch(() => []),
    getBoard().catch(() => undefined),
  ]);
  const dist = board?.release?.distribution ?? 'OpenWrt';
  const ver = board?.release?.version ?? '?';
  return {
    form: readForm(mesh, milkflint),
    mesh,
    milkflint,
    wireless,
    compatible: supports25RoamingMesh(board),
    versionLabel: `${dist} ${ver}`,
  };
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ROLE_HELP: Record<MeshRole, string> = {
  'main-auto': 'Main router when WAN is connected, access point when it isn’t.',
  'main-fixed': 'Main router, even without a WAN link.',
  peer: 'Access point around your main router. Leave its WAN port empty.',
};

export function MeshPage(): ReactElement {
  const id = useId();
  const { data, error, reload, loading } = useLoad(load);
  const [form, setForm] = useState<MeshForm | undefined>();
  const current = form ?? data?.form;
  const { state, apply, reset } = useApply(() => {
    setForm(undefined);
    void reloadMesh().finally(() => {
      reload();
    });
  });
  const status = usePoll(getMeshStatus, 8000, data !== undefined ? 'on' : 'off').data;
  const [ask, setAsk] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    return () => {
      if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const dirty = useMemo(() => {
    if (data === undefined || current === undefined) return false;
    return JSON.stringify(current) !== JSON.stringify(data.form);
  }, [current, data]);

  const set = useCallback(
    <K extends keyof MeshForm>(key: K, value: MeshForm[K]) => {
      setForm((prev) => {
        const base = prev ?? data?.form;
        if (base === undefined) return prev;
        return { ...base, [key]: value };
      });
    },
    [data?.form],
  );

  const hasMeshInterface =
    data?.wireless.some((section) => section['.type'] === 'wifi-iface' && section['mode'] === 'mesh') ?? false;
  const formError = current === undefined ? undefined : validateForm(current, hasMeshInterface);
  const script = current === undefined ? '' : firstBootScript(current);

  if (error !== undefined && data === undefined) {
    return (
      <>
        <PageHeader title="Mesh" description="More routers as access points around your main one, by cable or over Wi-Fi." />
        <LoadError
          error={error}
          retry={() => {
            reload();
          }}
        />
      </>
    );
  }
  if (data === undefined || current === undefined) {
    return (
      <>
        <PageHeader title="Mesh" description="More routers as access points around your main one, by cable or over Wi-Fi." />
        <FormSkeleton />
      </>
    );
  }

  const save = (): void => {
    setAsk(false);
    void apply(toChanges(current, data.mesh, data.milkflint), {
      after: async () => {
        const res = await call(
          'milkflint.mesh',
          'sync',
          {},
          z.object({ enabled: z.boolean(), running: z.boolean(), ok: z.boolean() }),
        );
        if (!res.ok) throw new Error('Could not start or stop mesh11sd.');
      },
    });
  };

  return (
    <>
      <PageHeader title="Mesh" description="More routers as access points around your main one, by cable or over Wi-Fi." />

      {!data.compatible && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>OpenWrt 25.x required</AlertTitle>
          <AlertDescription>
            Mesh needs OpenWrt 25.12 or newer (or MilkFlint4 on main). This device reports{' '}
            <code className="font-mono">{data.versionLabel}</code>.
          </AlertDescription>
        </Alert>
      )}

      {current.autoConfig && (
        <Alert variant="warning" className="mb-4">
          <AlertTitle>mesh11sd controls Wi-Fi and network</AlertTitle>
          <AlertDescription>
            <p>
              It sets this router’s address (192.168.x.1), name, Wi-Fi names and security, so changes on other pages do not last.
              To get your own settings back, turn Auto-config off and restart. Use{' '}
              <GoLink href={href('wifi-roaming')}>Wi-Fi Roaming</GoLink> on the gate SSIDs so phones can roam.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-4 pb-24">
        <NetworkCard status={status} />

        <Card>
          <CardHeading
            title="Role"
            description="The main router has the modem on its WAN port. The access points have nothing in theirs. Leave this router on Main · auto, then set up the others with the steps below."
          />
          <CardContent className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  { role: 'main-auto' as const, label: 'Main · auto', Icon: RouterIcon },
                  { role: 'main-fixed' as const, label: 'Main · fixed', Icon: RouterIcon },
                  { role: 'peer' as const, label: 'Access point', Icon: WaypointsIcon },
                ] as const
              ).map(({ role, label, Icon }) => {
                const on = current.role === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      set('role', role);
                    }}
                    className={cn(
                      'flex flex-col items-start gap-2 rounded-lg border px-3 py-3 text-left transition-colors',
                      on ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40',
                    )}
                  >
                    <Icon className={cn('size-5', on ? 'text-primary' : 'text-muted-foreground')} />
                    <span className="text-sm font-semibold text-foreground">{label}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_HELP[role]}</span>
                  </button>
                );
              })}
            </div>
            {current.role === 'peer' && (
              <Alert variant="warning">
                <AlertTitle>Keep WAN unplugged on this Access point</AlertTitle>
                <AlertDescription>
                  <p>With WAN up, mesh11sd may turn this access point into the main router.</p>
                </AlertDescription>
              </Alert>
            )}
            <Field
              id={`${id}-auto`}
              label="Auto-config (mesh11sd)"
              {...explain(
                'mesh11sd takes over this router’s network. The router gets another address, and its Wi-Fi gets the names and security set on this page. Turn this on for an access point that only does mesh. On a router you use every day, keep it off and connect your access points by cable.',
                ['mesh11sd.setup.auto_config'],
              )}
              status={
                status?.running === true ? (
                  <Badge variant="success">Running</Badge>
                ) : current.autoConfig ? (
                  <Badge variant="secondary">Configured</Badge>
                ) : (
                  <Badge variant="secondary">Off</Badge>
                )
              }
            >
              <Switch
                id={`${id}-auto`}
                checked={current.autoConfig}
                onCheckedChange={(v) => {
                  set('autoConfig', v);
                }}
              />
            </Field>
            <Field
              id={`${id}-en`}
              label="mesh11sd daemon"
              {...explain('Runs the 802.11s mesh on this router. Turn it on for every router in the mesh.', [
                'mesh11sd.setup.enabled',
              ])}
            >
              <Switch
                id={`${id}-en`}
                checked={current.enabled}
                onCheckedChange={(v) => {
                  set('enabled', v);
                }}
              />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeading
            title="Shared identity"
            description="These must be the same on every router. Copy them, or use the deploy script."
          />
          <CardContent className="flex flex-col gap-1">
            <Field
              id={`${id}-mid`}
              label="Mesh ID"
              {...explain(
                'A shared name for the mesh, for example MilkFlintLab. Routers with different IDs don’t form one mesh.',
                ['mesh11sd.setup.auto_mesh_id'],
              )}
            >
              <Input
                id={`${id}-mid`}
                value={current.autoMeshId}
                className="max-w-md font-mono"
                onChange={(e) => {
                  set('autoMeshId', e.target.value);
                }}
              />
            </Field>
            <Field
              id={`${id}-mkey`}
              label="Mesh key (optional)"
              {...explain(
                'An extra password for the link between your routers. Leave it blank for a simple home mesh, or set the same strong phrase on every router.',
                ['mesh11sd.setup.auto_mesh_key'],
              )}
            >
              <Input
                id={`${id}-mkey`}
                type="password"
                autoComplete="new-password"
                value={current.autoMeshKey}
                className="max-w-md font-mono"
                onChange={(e) => {
                  set('autoMeshKey', e.target.value);
                }}
              />
            </Field>
            <Field
              id={`${id}-band`}
              label="Mesh band"
              {...explain(
                'The radio that links the access points, not the band your phones use. Use 5 GHz for speed if the access points are close. Use 2.4 GHz for range through thick walls.',
                ['mesh11sd.setup.auto_mesh_band'],
              )}
            >
              <Select
                value={current.band}
                onValueChange={(v) => {
                  set('band', v as MeshBand);
                }}
              >
                <SelectTrigger id={`${id}-band`} className="max-w-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2g">2.4 GHz</SelectItem>
                  <SelectItem value="5g">5 GHz</SelectItem>
                  <SelectItem value="6g">6 GHz</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field
              id={`${id}-ssid`}
              label="Gate SSID base"
              {...explain(
                'The Wi-Fi name your phones see on the access points. At most 22 characters if the MAC suffix is on. Spaces are removed.',
                ['mesh11sd.setup.mesh_gate_base_ssid'],
              )}
            >
              <Input
                id={`${id}-ssid`}
                value={current.gateSsid}
                maxLength={current.ssidSuffix ? 22 : 30}
                className="max-w-md"
                onChange={(e) => {
                  set('gateSsid', e.target.value);
                }}
              />
            </Field>
            <Field
              id={`${id}-suffix`}
              label="SSID MAC suffix"
              {...explain(
                'Adds the last four hex digits of each access point’s mesh MAC to the Wi-Fi name. Turn it on during setup to tell them apart. Turn it off later if you want one name everywhere, for roaming.',
                ['mesh11sd.setup.ssid_suffix_enable'],
              )}
            >
              <Switch
                id={`${id}-suffix`}
                checked={current.ssidSuffix}
                onCheckedChange={(v) => {
                  set('ssidSuffix', v);
                }}
              />
            </Field>
            <Field
              id={`${id}-enc`}
              label="Gate encryption"
              {...explain(
                'How devices join the gate Wi-Fi. OWE, the default of mesh11sd, encrypts without a password. Choose WPA2/WPA3 for a network with a password.',
                ['mesh11sd.setup.mesh_gate_encryption'],
              )}
            >
              <Select
                value={current.gateEncryption}
                onValueChange={(v) => {
                  set('gateEncryption', v as GateEncryption);
                }}
              >
                <SelectTrigger id={`${id}-enc`} className="max-w-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['4', '1', '2', '3', '0'] as const).map((v) => (
                    <SelectItem key={v} value={v}>
                      {encryptionLabel(v)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {current.gateEncryption !== '0' && current.gateEncryption !== '4' && (
              <Field
                id={`${id}-gkey`}
                label="Gate key"
                {...explain(
                  'The password for the gate Wi-Fi. At least 8 characters, and the same on every router with this security.',
                  ['mesh11sd.setup.mesh_gate_key'],
                )}
              >
                <Input
                  id={`${id}-gkey`}
                  type="password"
                  autoComplete="new-password"
                  value={current.gateKey}
                  className="max-w-md font-mono"
                  onChange={(e) => {
                    set('gateKey', e.target.value);
                  }}
                />
              </Field>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeading
            title="Deploy other APs"
            description="Build an OpenWrt 25.12+ image for another access point, with this first-boot script in it."
          />
          <CardContent>
            <MoreSettings title="Show the steps and the script">
              <div className="flex flex-col gap-3 pt-4">
                <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
                  <li>
                    Open{' '}
                    <a
                      className="link underline-offset-2 hover:underline"
                      href="https://firmware-selector.openwrt.org"
                      target="_blank"
                      rel="noreferrer"
                    >
                      firmware-selector.openwrt.org
                    </a>
                    , pick the AP model and OpenWrt <strong className="text-foreground">25.12+</strong>.
                  </li>
                  <li>
                    Customize packages: remove basic wpad and add{' '}
                    <code className="font-mono text-foreground">-wpad-basic-mbedtls wpad-mbedtls mesh11sd ip-full vxlan</code>.
                  </li>
                  <li>Paste the script below into the first-boot script box, request the build, then flash the access point.</li>
                  <li>
                    Plug the new access point in with <strong className="text-foreground">WAN unplugged</strong> (peer). Only the
                    main router has the modem on WAN. Use the Mesh ID and band from this page.
                  </li>
                  <li>
                    On the access point, turn on auto-config or add a mesh-mode wireless interface, then start the daemon. The
                    commands are in the script’s comments. Until then it stays stopped.
                  </li>
                  <li>
                    Then open <GoLink href={href('wifi-roaming')}>Wi-Fi Roaming</GoLink> and turn on the same Fast Transition
                    options on every gate SSID.
                  </li>
                </ol>
                <pre className="max-h-56 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-5">
                  {script}
                </pre>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      copyText(script);
                      setCopied(true);
                      if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
                      copyTimer.current = window.setTimeout(() => {
                        copyTimer.current = undefined;
                        setCopied(false);
                      }, 1500);
                    }}
                  >
                    {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copied' : 'Copy first-boot script'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      downloadText('milkflint-mesh-firstboot.sh', script);
                    }}
                  >
                    <DownloadIcon /> Download
                  </Button>
                </div>
              </div>
            </MoreSettings>
          </CardContent>
        </Card>
      </div>

      {formError !== undefined && (
        <p className="mb-2 text-sm text-destructive" role="status">
          {formError}
        </p>
      )}

      <ApplyStatus state={state} />
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={loading || formError !== undefined || !data.compatible}
        onSave={() => {
          if (formError !== undefined || !data.compatible) return;
          if (takesOver(current, data.form)) setAsk(true);
          else save();
        }}
        onRevert={() => {
          setForm(undefined);
          reset();
        }}
      />

      <Dialog open={ask} onOpenChange={setAsk}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Let mesh11sd take over this router’s network?</DialogTitle>
            <DialogDescription asChild>
              <div className="grid gap-2">
                <p>
                  Within a minute, this router gets another address (192.168.x.1), and its Wi-Fi gets the names and security from
                  this page. This page stops answering, and your devices have to join again.
                </p>
                <p>To undo this, turn Auto-config off and restart the router. Your own settings come back.</p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setAsk(false);
              }}
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={save}>
              Turn on
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
