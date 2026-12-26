import {
  ChevronDownIcon,
  GlobeIcon,
  LoaderCircleIcon,
  NetworkIcon,
  PlugZapIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCwIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UnplugIcon,
} from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useEffect, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { MoreSettings } from '@/components/more-settings';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { ApplyState } from '@/hooks/use-apply';
import { usePoll } from '@/hooks/use-poll';
import { cn, errorMessage } from '@/lib/utils';
import {
  type AirvpnDevice,
  burrowError,
  connectBurrowInstance,
  createBurrowAccount,
  createBurrowInstance,
  deleteBurrowAccount,
  deleteBurrowInstance,
  disconnectBurrowInstance,
  getAirvpnDevices,
  getBurrowAccounts,
  getBurrowInstances,
  getBurrowInstanceSettings,
  getBurrowProviders,
  getBurrowSession,
  loginBurrowAccount,
  logoutBurrowAccount,
  renewBurrowKey,
  renameBurrowAccount,
  rotateBurrowInstance,
  setBurrowInstanceSettings,
  type BurrowAccount,
  type BurrowLocations,
  type BurrowProvider,
  type BurrowSettings,
  getBurrowLocations,
  getBurrowRefreshStatus,
  refreshBurrowLocations,
} from './api';
import { AirvpnDevicesPanel } from './airvpn-devices';
import { CountryCityFields, LocationListField, ServerField } from './location-fields';
import { tunnelCanConnect, tunnelConnectBlockReason } from './connect';
import { beginProtonLogin, finishProtonSecondFactor } from './proton-srp';

interface BurrowPageData {
  accounts: BurrowAccount[];
  instances: Awaited<ReturnType<typeof getBurrowInstances>>;
  providers: BurrowProvider[];
  sessions: Record<string, Record<string, unknown>>;
  settings: Record<string, BurrowSettings>;
}

const lastSessions = new Map<string, Record<string, unknown>>();
const lastSettings = new Map<string, BurrowSettings>();

async function loadBurrowPage(): Promise<BurrowPageData> {
  const [accounts, instances, providers] = await Promise.all([getBurrowAccounts(), getBurrowInstances(), getBurrowProviders()]);
  const [sessionResults, settingsResults] = await Promise.all([
    Promise.allSettled(accounts.map(async (account) => [account.id, await getBurrowSession(account.id)] as const)),
    Promise.allSettled(
      instances.map(async (instance) => [instance.instance, await getBurrowInstanceSettings(instance.instance)] as const),
    ),
  ]);
  const liveAccounts = new Set(accounts.map((a) => a.id));
  for (const key of lastSessions.keys()) {
    if (!liveAccounts.has(key)) lastSessions.delete(key);
  }
  const sessions: Record<string, Record<string, unknown>> = {};
  sessionResults.forEach((res, idx) => {
    const id = accounts[idx]?.id;
    if (id === undefined) return;
    if (res.status === 'fulfilled') {
      lastSessions.set(id, res.value[1]);
      sessions[id] = res.value[1];
    } else {
      const prev = lastSessions.get(id);
      if (prev !== undefined) sessions[id] = prev;
    }
  });
  const liveInstances = new Set(instances.map((i) => i.instance));
  for (const key of lastSettings.keys()) {
    if (!liveInstances.has(key)) lastSettings.delete(key);
  }
  const settings: Record<string, BurrowSettings> = {};
  settingsResults.forEach((res, idx) => {
    const id = instances[idx]?.instance;
    if (id === undefined) return;
    if (res.status === 'fulfilled') {
      lastSettings.set(id, res.value[1]);
      settings[id] = res.value[1];
    } else {
      const prev = lastSettings.get(id);
      if (prev !== undefined) settings[id] = prev;
    }
  });
  return { accounts, instances, providers, sessions, settings };
}

function sessionLoggedIn(session: Record<string, unknown> | undefined): boolean {
  return session?.['logged_in'] === true;
}

function loginField(
  provider: BurrowProvider | undefined,
): { key: string; label: string; help: string; url?: string } | undefined {
  switch (provider?.capabilities?.login) {
    case 'token':
      if (provider.id === 'airvpn') {
        return {
          key: 'token',
          label: 'API key',
          help: 'Paste your AirVPN API key (16 to 128 letters or digits). Burrow stores it in its protected account store.',
          url: 'https://airvpn.org/apisettings/',
        };
      }
      return {
        key: 'token',
        label: 'Access token',
        help: 'Paste the provider token. MilkFlint sends it to Burrow, which stores it in its protected account store.',
      };
    case 'account_number':
      if (provider.id === 'ivpn') {
        return {
          key: 'account_number',
          label: 'Account ID',
          help: 'Enter your IVPN Account ID (e.g. i-XXXX-XXXX-XXXX). Burrow stores it in its protected account store.',
        };
      }
      return {
        key: 'account_number',
        label: 'Account number',
        help: 'Enter the provider account number. Burrow stores it in its protected account store.',
      };
    case 'browser_srp':
    case 'none':
    case undefined:
      return undefined;
    default:
      return undefined;
  }
}

function stateLabel(state: string): string {
  switch (state) {
    case 'connected':
      return 'Connected';
    case 'connecting':
      return 'Connecting';
    case 'degraded':
      return 'Degraded';
    case 'not_configured':
      return 'Needs setup';
    default:
      return 'Disconnected';
  }
}

/** The colour of a tunnel: its badge, and the edge of its card. */
const STATE_LOOK: Record<string, { badge: 'success' | 'warning' | 'info'; edge: string } | undefined> = {
  connected: { badge: 'success', edge: 'border-l-success' },
  connecting: { badge: 'info', edge: 'border-l-info' },
  degraded: { badge: 'warning', edge: 'border-l-warning' },
  not_configured: { badge: 'warning', edge: 'border-l-warning' },
};

const CHECKS = [
  ['rotation_enabled', 'Enable scheduled rotation', 'Automatically rotate this tunnel using the selected schedule.'],
  ['watchdog', 'Restart if tunnel health fails', 'Let Burrow recover a tunnel that stops passing health checks.'],
  ['auto_routing', 'Automatic routing', 'Let Burrow maintain provider routing for the selected networks.'],
  ['killswitch', 'Kill switch', 'Block routed network traffic from falling back to the WAN when the tunnel is down.'],
  ['require_ipv6', 'Require IPv6 tunnel support', 'Refuse a connection when the provider endpoint cannot carry IPv6.'],
] as const;

/** What is unusual under More settings, so that nothing hides there. */
function moreSummary(s: BurrowSettings): string | undefined {
  const unusual = [
    !s.watchdog && 'No restart when it fails',
    !s.auto_routing && 'No automatic routing',
    s.entry_mode !== 'auto' && 'Own entry server',
    (s.mtu ?? 0) > 0 && `MTU ${String(s.mtu)}`,
    (s.routing_table ?? '') !== '' && `Table ${String(s.routing_table)}`,
  ].filter((x) => x !== false);
  return unusual.length > 0 ? unusual.join(' · ') : undefined;
}

function BurrowGroup({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }): ReactElement {
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-muted/40 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold [&>svg]:size-4 [&>svg]:text-primary">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

export function BurrowVpnPage(): ReactElement {
  const { data, error, loading, refreshing, refresh } = usePoll(loadBurrowPage, 5000);
  const [busy, setBusy] = useState<string>();
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });
  const [newProvider, setNewProvider] = useState('');
  const [newAccountLabel, setNewAccountLabel] = useState('');
  const [newInstanceName, setNewInstanceName] = useState('');
  const [newInstanceAccount, setNewInstanceAccount] = useState('');
  const [accountLabels, setAccountLabels] = useState<Record<string, string>>({});
  const [loginValues, setLoginValues] = useState<Record<string, string>>({});
  const [accountCodes, setAccountCodes] = useState<Record<string, string>>({});
  const [protonUsers, setProtonUsers] = useState<Record<string, string>>({});
  const [protonPasswords, setProtonPasswords] = useState<Record<string, string>>({});
  const [protonCodes, setProtonCodes] = useState<Record<string, string>>({});
  const [removeTarget, setRemoveTarget] = useState<{ kind: 'account' | 'instance'; id: string }>();
  const [removeErr, setRemoveErr] = useState<string>();
  const [airvpnDevices, setAirvpnDevices] = useState<Record<string, AirvpnDevice[] | undefined>>({});
  const [airvpnErrors, setAirvpnErrors] = useState<Record<string, string | undefined>>({});
  const [burrowLocations, setBurrowLocations] = useState<Record<string, BurrowLocations | undefined>>({});
  const [settingsDrafts, setSettingsDrafts] = useState<Record<string, BurrowSettings | undefined>>({});
  const [openSettings, setOpenSettings] = useState<Record<string, boolean>>({});
  const [listDrafts, setListDrafts] = useState<
    Record<string, Partial<Record<'source_networks' | 'locations' | 'entry_locations', string>> | undefined>
  >({});

  const refreshAirvpnDevices = useCallback(async (accountId: string): Promise<void> => {
    try {
      const list = await getAirvpnDevices(accountId);
      setAirvpnDevices((prev) => ({ ...prev, [accountId]: list }));
      setAirvpnErrors((prev) => ({ ...prev, [accountId]: undefined }));
    } catch (err) {
      setAirvpnErrors((prev) => ({ ...prev, [accountId]: errorMessage(err) }));
      throw err;
    }
  }, []);

  const signedInAirvpnIds = (data?.accounts ?? [])
    .filter((account) => account.provider === 'airvpn' && account.available && sessionLoggedIn(data?.sessions[account.id]))
    .map((account) => account.id)
    .sort()
    .join(',');

  useEffect(() => {
    if (signedInAirvpnIds === '') return;
    let cancelled = false;
    for (const accountId of signedInAirvpnIds.split(',')) {
      void getAirvpnDevices(accountId)
        .then((list) => {
          if (cancelled) return;
          setAirvpnDevices((prev) => ({ ...prev, [accountId]: list }));
          setAirvpnErrors((prev) => ({ ...prev, [accountId]: undefined }));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setAirvpnErrors((prev) => ({ ...prev, [accountId]: errorMessage(err) }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [signedInAirvpnIds]);

  const tunnelAccountIds = [
    ...new Set(
      (data?.instances ?? [])
        .map((tunnel) => tunnel.account)
        .filter((id): id is string => id !== undefined && id !== null && id !== ''),
    ),
  ]
    .sort()
    .join(',');

  useEffect(() => {
    if (tunnelAccountIds === '') return;
    let cancelled = false;
    const loadAccount = async (accountId: string): Promise<void> => {
      try {
        let next = await getBurrowLocations(accountId);
        if (next.available !== true) {
          await refreshBurrowLocations(accountId).catch(() => undefined);
          for (let i = 0; i < 20 && !cancelled; i++) {
            const state = await getBurrowRefreshStatus(accountId).catch(() => 'idle');
            if (state !== 'running' && state !== 'queued') break;
            await new Promise((resolve) => {
              window.setTimeout(resolve, 1500);
            });
          }
          next = await getBurrowLocations(accountId);
        }
        if (!cancelled) setBurrowLocations((prev) => ({ ...prev, [accountId]: next }));
      } catch {
        if (!cancelled) setBurrowLocations((prev) => ({ ...prev, [accountId]: undefined }));
      }
    };
    for (const accountId of tunnelAccountIds.split(',')) void loadAccount(accountId);
    return () => {
      cancelled = true;
    };
  }, [tunnelAccountIds]);

  const parseList = (raw: string): string[] =>
    raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

  const updateSettings = (
    instance: string,
    fallback: BurrowSettings,
    patch: (current: BurrowSettings) => BurrowSettings,
  ): void => {
    setSettingsDrafts((drafts) => ({
      ...drafts,
      [instance]: patch(drafts[instance] ?? fallback),
    }));
  };

  const run = async (instance: string, action: () => Promise<void>, success: string): Promise<void> => {
    setBusy(instance);
    setToast({ phase: 'applying' });
    try {
      await action();
      setToast({ phase: 'done', nothingChanged: false, note: success });
    } catch (err) {
      setToast({ phase: 'failed', message: errorMessage(err) });
    } finally {
      setBusy(undefined);
      refresh();
    }
  };

  if (loading && data === undefined) return <FormSkeleton />;
  if (data === undefined && error !== undefined) return <LoadError error={error} retry={refresh} />;

  const hasTunnels = (data?.instances.length ?? 0) > 0;
  const accountsCard = (
    <Card>
      <CardHeading
        title="VPN accounts"
        description="Add provider accounts and manage their sign-in state. Credentials are stored by Burrow, not returned to MilkFlint."
      />
      <CardContent className="flex flex-col gap-4 pt-4">
        <div className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field
            id="burrow-new-provider"
            label="Provider"
            hint="Choose an installed Burrow provider. Provider capabilities determine the available connection options."
          >
            <select
              id="burrow-new-provider"
              className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
              value={newProvider}
              onChange={(event) => {
                setNewProvider(event.target.value);
              }}
            >
              <option value="">Choose a provider</option>
              {data?.providers
                .filter((provider) => provider.unavailable !== true)
                .map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field
            id="burrow-account-label"
            label="Account label"
            hint="A local label to help tell accounts apart. It is not sent to your provider."
          >
            <Input
              id="burrow-account-label"
              value={newAccountLabel}
              onChange={(event) => {
                setNewAccountLabel(event.target.value);
              }}
              placeholder="Home account"
            />
          </Field>
          <Button
            className="md:mb-3.5"
            disabled={busy !== undefined || newProvider === ''}
            onClick={() => {
              void run(
                'account',
                async () => {
                  await createBurrowAccount(newProvider, newAccountLabel);
                  setNewProvider('');
                  setNewAccountLabel('');
                },
                'Provider account added.',
              );
            }}
          >
            {busy === 'account' ? <LoaderCircleIcon className="animate-spin" /> : <PlusIcon />} Add account
          </Button>
        </div>
        {data?.accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No provider accounts are configured.</p>
        ) : (
          data?.accounts.map((account) => {
            const provider = data.providers.find((item) => item.id === account.provider);
            const session = data.sessions[account.id];
            const input = loginField(provider);
            const login = account.login ?? provider?.capabilities?.login;
            return (
              <section key={account.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <h2 className="font-semibold">{account.label ?? account.id}</h2>
                    <p className="text-sm text-muted-foreground">
                      {account.provider_name ?? provider?.name ?? account.provider} · {account.id}
                    </p>
                    {account.reason !== undefined && <p className="text-sm text-destructive">{account.reason}</p>}
                  </div>
                  <span className="rounded-full border px-2.5 py-1 text-xs font-medium">
                    {!account.available
                      ? 'Provider unavailable'
                      : sessionLoggedIn(session) || login === 'none'
                        ? 'Signed in'
                        : 'Sign-in required'}
                  </span>
                </div>
                <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                  <Field
                    id={`burrow-label-${account.id}`}
                    label="Account label"
                    hint="Change the local name shown for this account. The provider does not receive this label."
                  >
                    <Input
                      id={`burrow-label-${account.id}`}
                      value={accountLabels[account.id] ?? account.label ?? ''}
                      onChange={(event) => {
                        setAccountLabels((labels) => ({ ...labels, [account.id]: event.target.value }));
                      }}
                    />
                  </Field>
                  <Button
                    variant="outline"
                    className="md:mb-3.5"
                    disabled={busy !== undefined || (accountLabels[account.id] ?? account.label ?? '') === (account.label ?? '')}
                    onClick={() => {
                      void run(
                        account.id,
                        async () => {
                          await renameBurrowAccount(account.id, accountLabels[account.id] ?? account.label ?? '');
                          setAccountLabels((labels) =>
                            Object.fromEntries(Object.entries(labels).filter(([k]) => k !== account.id)),
                          );
                        },
                        'Account label updated.',
                      );
                    }}
                  >
                    {busy === account.id && <LoaderCircleIcon className="animate-spin" />}
                    Save label
                  </Button>
                </div>
                {input !== undefined &&
                  !sessionLoggedIn(session) &&
                  account.available &&
                  (session?.['action'] === 'second_factor' ? (
                    <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                      <Field
                        id={`burrow-login-code-${account.id}`}
                        label="Two-factor code"
                        hint="Enter the 6-digit authenticator code for this account."
                      >
                        <Input
                          id={`burrow-login-code-${account.id}`}
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          maxLength={8}
                          value={accountCodes[account.id] ?? ''}
                          onChange={(event) => {
                            setAccountCodes((values) => ({ ...values, [account.id]: event.target.value }));
                          }}
                        />
                      </Field>
                      <Button
                        className="md:mb-3.5"
                        disabled={busy !== undefined || (accountCodes[account.id] ?? '').trim() === ''}
                        onClick={() => {
                          void run(
                            account.id,
                            async () => {
                              const res = await loginBurrowAccount(account.id, { code: accountCodes[account.id] ?? '' });
                              const err = burrowError(res);
                              if (err !== undefined) throw new Error(err);
                              setAccountCodes((values) => ({ ...values, [account.id]: '' }));
                            },
                            'Provider sign-in completed.',
                          );
                        }}
                      >
                        {busy === account.id && <LoaderCircleIcon className="animate-spin" />}
                        Verify code
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                      <Field id={`burrow-login-${account.id}`} label={input.label} hint={input.help}>
                        <Input
                          id={`burrow-login-${account.id}`}
                          type="password"
                          autoComplete="off"
                          value={loginValues[account.id] ?? ''}
                          onChange={(event) => {
                            setLoginValues((values) => ({ ...values, [account.id]: event.target.value }));
                          }}
                        />
                        {input.url !== undefined && (
                          <a
                            href={input.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block text-xs text-primary underline underline-offset-2"
                          >
                            Create or manage API keys at airvpn.org
                          </a>
                        )}
                      </Field>
                      <Button
                        className="md:mb-3.5"
                        disabled={busy !== undefined || (loginValues[account.id] ?? '').trim() === ''}
                        onClick={() => {
                          void run(
                            account.id,
                            async () => {
                              const res = await loginBurrowAccount(account.id, {
                                [input.key]: loginValues[account.id] ?? '',
                              });
                              if (res.next?.step !== 'second_factor') {
                                const err = burrowError(res);
                                if (err !== undefined) throw new Error(err);
                              }
                              setLoginValues((values) => ({ ...values, [account.id]: '' }));
                            },
                            'Sign-in submitted. Enter a two-factor code if requested.',
                          );
                        }}
                      >
                        {busy === account.id && <LoaderCircleIcon className="animate-spin" />}
                        Sign in
                      </Button>
                    </div>
                  ))}
                {login === 'browser_srp' &&
                  !sessionLoggedIn(session) &&
                  (session?.['action'] === 'second_factor' ? (
                    <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                      <Field
                        id={`burrow-proton-code-${account.id}`}
                        label="Two-factor code"
                        hint="Enter the current 6 to 8 digit Proton authenticator code. A rejected code can be retried without entering your password again."
                      >
                        <Input
                          id={`burrow-proton-code-${account.id}`}
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          maxLength={8}
                          value={protonCodes[account.id] ?? ''}
                          onChange={(event) => {
                            setProtonCodes((values) => ({ ...values, [account.id]: event.target.value }));
                          }}
                        />
                      </Field>
                      <Button
                        className="md:mb-3.5"
                        disabled={busy !== undefined || (protonCodes[account.id] ?? '').trim() === ''}
                        onClick={() => {
                          void run(
                            account.id,
                            async () => {
                              await finishProtonSecondFactor(account.id, protonCodes[account.id] ?? '');
                              setProtonCodes((values) => ({ ...values, [account.id]: '' }));
                            },
                            'Proton sign-in completed.',
                          );
                        }}
                      >
                        {busy === account.id && <LoaderCircleIcon className="animate-spin" />}
                        Verify code
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                      <Field
                        id={`burrow-proton-user-${account.id}`}
                        label="Proton username"
                        hint="Use your main Proton account login (not OpenVPN/IKEv2 service credentials). The password is processed in this browser to create Proton’s SRP proof and is never sent to the router."
                      >
                        <Input
                          id={`burrow-proton-user-${account.id}`}
                          autoComplete="username"
                          value={protonUsers[account.id] ?? ''}
                          onChange={(event) => {
                            setProtonUsers((values) => ({ ...values, [account.id]: event.target.value }));
                          }}
                        />
                      </Field>
                      <Field id={`burrow-proton-password-${account.id}`} label="Password">
                        <Input
                          id={`burrow-proton-password-${account.id}`}
                          type="password"
                          autoComplete="current-password"
                          value={protonPasswords[account.id] ?? ''}
                          onChange={(event) => {
                            setProtonPasswords((values) => ({ ...values, [account.id]: event.target.value }));
                          }}
                        />
                      </Field>
                      <Button
                        className="md:mb-3.5"
                        disabled={
                          busy !== undefined ||
                          (protonUsers[account.id] ?? '').trim() === '' ||
                          (protonPasswords[account.id] ?? '') === ''
                        }
                        onClick={() => {
                          void run(
                            account.id,
                            async () => {
                              await beginProtonLogin(
                                account.id,
                                protonUsers[account.id] ?? '',
                                protonPasswords[account.id] ?? '',
                              );
                              setProtonPasswords((values) => ({ ...values, [account.id]: '' }));
                            },
                            'Proton sign-in completed. Enter a two-factor code if requested.',
                          );
                        }}
                      >
                        {busy === account.id && <LoaderCircleIcon className="animate-spin" />}
                        Sign in with Proton
                      </Button>
                    </div>
                  ))}
                {account.provider === 'airvpn' && account.available && sessionLoggedIn(session) && (
                  <AirvpnDevicesPanel
                    accountId={account.id}
                    devices={airvpnDevices[account.id]}
                    error={airvpnErrors[account.id]}
                    disabled={busy !== undefined}
                    onRefresh={() => refreshAirvpnDevices(account.id)}
                    onNotify={(note) => {
                      setToast({ phase: 'done', nothingChanged: false, note });
                    }}
                    onError={(message) => {
                      setToast({ phase: 'failed', message });
                    }}
                  />
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {sessionLoggedIn(session) && (
                    <Button
                      variant="outline"
                      disabled={busy !== undefined}
                      onClick={() => {
                        void run(account.id, () => logoutBurrowAccount(account.id), 'Provider signed out.');
                      }}
                    >
                      {busy === account.id && <LoaderCircleIcon className="animate-spin" />}
                      Sign out
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    disabled={busy !== undefined || (account.instances?.length ?? 0) > 0}
                    onClick={() => {
                      setRemoveErr(undefined);
                      setRemoveTarget({ kind: 'account', id: account.id });
                    }}
                  >
                    <Trash2Icon /> Remove account
                  </Button>
                </div>
              </section>
            );
          })
        )}
      </CardContent>
    </Card>
  );
  const addCard = (
    <Card>
      <CardHeading
        title="Add a tunnel"
        description="Name it, choose the account, and connect it above. Each tunnel has its own settings."
      />
      <CardContent className="flex flex-col gap-4 pt-4">
        <div className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field id="burrow-instance-name" label="Instance name" hint="Use a short name to identify this tunnel.">
            <Input
              id="burrow-instance-name"
              value={newInstanceName}
              onChange={(event) => {
                setNewInstanceName(event.target.value);
              }}
              placeholder="home"
            />
          </Field>
          <Field
            id="burrow-instance-account"
            label="Provider account"
            hint="The account whose session and provider devices this tunnel will use."
          >
            <select
              id="burrow-instance-account"
              className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
              value={newInstanceAccount}
              onChange={(event) => {
                setNewInstanceAccount(event.target.value);
              }}
            >
              <option value="">Choose an account</option>
              {data?.accounts
                .filter((account) => account.available && account.held !== true)
                .map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label ?? account.id} ({account.provider_name ?? account.provider})
                  </option>
                ))}
            </select>
          </Field>
          <Button
            className="md:mb-3.5"
            disabled={busy !== undefined || newInstanceName.trim() === '' || newInstanceAccount === ''}
            onClick={() => {
              void run(
                'instance',
                async () => {
                  await createBurrowInstance(newInstanceName.trim(), newInstanceAccount);
                  setNewInstanceName('');
                  setNewInstanceAccount('');
                },
                'Tunnel instance created.',
              );
            }}
          >
            {busy === 'instance' ? <LoaderCircleIcon className="animate-spin" /> : <PlusIcon />} Add tunnel
          </Button>
        </div>
      </CardContent>
    </Card>
  );
  const tunnelCards = (
    <section aria-labelledby="burrow-tunnels" className="flex flex-col gap-3">
      <h2 id="burrow-tunnels" className="text-lg font-semibold">
        Your tunnels
      </h2>
      {data?.instances.map((tunnel) => {
        const isBusy = busy === tunnel.instance || (busy?.endsWith(`:${tunnel.instance}`) ?? false);
        const connected = tunnel.state === 'connected' || tunnel.state === 'degraded';
        const connecting = tunnel.state === 'connecting';
        const savedSettings = data.settings[tunnel.instance];
        const canConnect = tunnelCanConnect(tunnel, savedSettings);
        const connectBlockReason = tunnelConnectBlockReason(tunnel, savedSettings);
        const route = tunnel.routing;
        const settings = settingsDrafts[tunnel.instance] ?? savedSettings;
        const airvpnList =
          tunnel.provider === 'airvpn' && tunnel.account !== undefined && tunnel.account !== null
            ? airvpnDevices[tunnel.account]
            : undefined;
        const accountLocations =
          tunnel.account !== undefined && tunnel.account !== null ? burrowLocations[tunnel.account] : undefined;
        const countries = accountLocations?.countries;
        const details = [tunnel.provider, tunnel.account_label ?? tunnel.account, tunnel.gateway ?? tunnel.endpoint].filter(
          (value): value is string => value !== undefined && value !== null && value !== '',
        );
        const open = openSettings[tunnel.instance] ?? false;
        const unsaved = settingsDrafts[tunnel.instance] !== undefined || listDrafts[tunnel.instance] !== undefined;
        const checks = (...keys: readonly (typeof CHECKS)[number][0][]): ReactNode =>
          settings !== undefined &&
          CHECKS.filter(([key]) => keys.includes(key)).map(([key, label, hint]) => (
            <label key={key} className="flex max-w-sm items-start gap-2 text-sm" title={hint}>
              <input
                className="mt-1 accent-primary"
                type="checkbox"
                checked={settings[key]}
                onChange={(event) => {
                  const checked = event.target.checked;
                  updateSettings(tunnel.instance, settings, (current) => ({ ...current, [key]: checked }));
                }}
              />
              <span>
                {label}
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </label>
          ));
        return (
          <Card key={tunnel.instance} className={cn('border-l-4', STATE_LOOK[tunnel.state]?.edge)}>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="truncate text-base font-semibold">{tunnel.instance}</h2>
                  <p className="text-sm text-muted-foreground">
                    {details.length > 0 ? details.join(' · ') : 'Provider details unavailable'}
                  </p>
                </div>
                <Badge variant={STATE_LOOK[tunnel.state]?.badge ?? 'outline'}>{stateLabel(tunnel.state)}</Badge>
              </div>
              {tunnel.state === 'not_configured' && (
                <p className="text-sm text-muted-foreground">
                  This tunnel has no key yet. Sign in on the account, then connect. Connecting registers the key with the
                  provider.
                </p>
              )}
              {tunnel.action_required !== undefined && tunnel.action_required !== null && tunnel.action_required !== '' && (
                <p className="text-sm text-warning">Action needed: {tunnel.action_required.replaceAll('_', ' ')}</p>
              )}
              {!connected &&
                connectBlockReason !== undefined &&
                tunnel.action_required !== 'login' &&
                tunnel.action_required !== 'set_account' && <p className="text-sm text-warning">{connectBlockReason}</p>}
              {route !== undefined && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>Routing: {route.mode ?? 'unknown'}</span>
                  <span>
                    Networks:{' '}
                    {route.source_networks !== undefined && route.source_networks.length > 0
                      ? route.source_networks.join(', ')
                      : 'none listed'}
                  </span>
                  <span>Kill switch: {route.killswitch === true ? <b className="font-medium text-success">On</b> : 'Off'}</span>
                  <span>IPv6 block: {route.ipv6_block === true ? 'On' : 'Off'}</span>
                  {tunnel.latest_handshake_seconds !== undefined && tunnel.latest_handshake_seconds !== null && (
                    <span>Handshake: {String(tunnel.latest_handshake_seconds)}s ago</span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {connected ? (
                  <Button
                    variant="outline"
                    disabled={busy !== undefined}
                    onClick={() =>
                      void run(
                        `disconnect:${tunnel.instance}`,
                        () => disconnectBurrowInstance(tunnel.instance),
                        'Tunnel disconnected.',
                      )
                    }
                  >
                    {busy === `disconnect:${tunnel.instance}` ? <LoaderCircleIcon className="animate-spin" /> : <UnplugIcon />}{' '}
                    Disconnect
                  </Button>
                ) : connecting ? (
                  <>
                    <Button disabled>
                      <LoaderCircleIcon className="animate-spin" /> Connecting…
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy !== undefined}
                      onClick={() =>
                        void run(
                          `disconnect:${tunnel.instance}`,
                          () => disconnectBurrowInstance(tunnel.instance),
                          'Connection cancelled.',
                        )
                      }
                    >
                      {busy === `disconnect:${tunnel.instance}` ? <LoaderCircleIcon className="animate-spin" /> : <UnplugIcon />}{' '}
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    disabled={busy !== undefined || !canConnect}
                    onClick={() =>
                      void run(
                        `connect:${tunnel.instance}`,
                        () => connectBurrowInstance(tunnel.instance),
                        'Tunnel connection requested.',
                      )
                    }
                  >
                    {busy === `connect:${tunnel.instance}` ? <LoaderCircleIcon className="animate-spin" /> : <PlugZapIcon />}{' '}
                    Connect
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={busy !== undefined || !connected}
                  onClick={() =>
                    void run(
                      `rotate:${tunnel.instance}`,
                      () => rotateBurrowInstance(tunnel.instance),
                      'Tunnel rotation requested.',
                    )
                  }
                >
                  {busy === `rotate:${tunnel.instance}` ? <LoaderCircleIcon className="animate-spin" /> : <RotateCwIcon />} Rotate
                  server
                </Button>
                {tunnel.action_required === 'renew_key' && (
                  <Button
                    variant="outline"
                    disabled={busy !== undefined}
                    onClick={() =>
                      void run(`renew:${tunnel.instance}`, () => renewBurrowKey(tunnel.instance), 'Tunnel key renewal requested.')
                    }
                  >
                    {busy === `renew:${tunnel.instance}` ? <LoaderCircleIcon className="animate-spin" /> : <ShieldCheckIcon />}{' '}
                    Renew key
                  </Button>
                )}
                <Button
                  variant="ghost"
                  disabled={busy !== undefined || connected || connecting || isBusy}
                  onClick={() => {
                    setRemoveErr(undefined);
                    setRemoveTarget({ kind: 'instance', id: tunnel.instance });
                  }}
                >
                  <Trash2Icon /> Remove
                </Button>
              </div>
              {settings !== undefined && (
                <div className="border-t">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`burrow-settings-${tunnel.instance}`}
                    className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm py-2 text-left text-sm font-medium hover:text-primary"
                    onClick={() => {
                      setOpenSettings((all) => ({ ...all, [tunnel.instance]: !open }));
                    }}
                  >
                    <ChevronDownIcon
                      className={cn(
                        'size-4 shrink-0 text-muted-foreground transition-transform duration-fast',
                        open && 'rotate-180',
                      )}
                      aria-hidden
                    />
                    Settings
                    {unsaved && <Badge variant="warning">Not saved yet</Badge>}
                  </button>
                  <div id={`burrow-settings-${tunnel.instance}`} hidden={!open}>
                    <div className="flex flex-col gap-4">
                      <BurrowGroup icon={<NetworkIcon />} title="Networks">
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          <Field
                            id={`burrow-networks-${tunnel.instance}`}
                            label="Routed networks"
                            {...explain(
                              'Comma-separated OpenWrt network names sent through this tunnel. Leave empty to use Burrow’s defaults.',
                              ['burrow.instance.source_networks'],
                              { recommended: 'Leave empty unless split-tunneling specific VLANs' },
                            )}
                          >
                            <Input
                              id={`burrow-networks-${tunnel.instance}`}
                              value={listDrafts[tunnel.instance]?.source_networks ?? settings.source_networks.join(', ')}
                              onChange={(event) => {
                                const raw = event.target.value;
                                setListDrafts((drafts) => ({
                                  ...drafts,
                                  [tunnel.instance]: { ...drafts[tunnel.instance], source_networks: raw },
                                }));
                                updateSettings(tunnel.instance, settings, (current) => ({
                                  ...current,
                                  source_networks: parseList(raw),
                                }));
                              }}
                            />
                          </Field>
                        </div>
                      </BurrowGroup>
                      <BurrowGroup icon={<GlobeIcon />} title="Server">
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {tunnel.provider === 'airvpn' && (
                            <>
                              <Field
                                id={`burrow-airvpn-device-${tunnel.instance}`}
                                label="AirVPN device"
                                {...explain(
                                  'Each AirVPN tunnel requires its own device from your account. Devices already bound to another tunnel are disabled.',
                                  ['burrow.instance.airvpn_device'],
                                  { recommended: 'Pick one dedicated device per tunnel' },
                                )}
                              >
                                <select
                                  id={`burrow-airvpn-device-${tunnel.instance}`}
                                  className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                                  value={settings.provider_options?.['device'] ?? ''}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    updateSettings(tunnel.instance, settings, (current) => ({
                                      ...current,
                                      provider_options: { ...(current.provider_options ?? {}), device: value },
                                    }));
                                  }}
                                >
                                  <option value="">Choose an AirVPN device</option>
                                  {(airvpnList ?? []).map((device) => {
                                    const usedElsewhere =
                                      device.used_by !== undefined &&
                                      device.used_by !== null &&
                                      device.used_by !== '' &&
                                      device.used_by !== tunnel.instance;
                                    const unavailable = device.removing === true || device.status === 'create';
                                    const label =
                                      device.name_unique === false ? `${device.name} (…${device.id.slice(-6)})` : device.name;
                                    return (
                                      <option key={device.id} value={device.id} disabled={usedElsewhere || unavailable}>
                                        {label}
                                        {usedElsewhere
                                          ? ` (in use by ${device.used_by ?? ''})`
                                          : device.removing === true
                                            ? ' (removing)'
                                            : device.status === 'create'
                                              ? ' (creating…)'
                                              : ''}
                                      </option>
                                    );
                                  })}
                                  {(settings.provider_options?.['device'] ?? '') !== '' &&
                                    !(airvpnList ?? []).some((d) => d.id === settings.provider_options?.['device']) && (
                                      <option value={settings.provider_options?.['device'] ?? ''}>
                                        {settings.provider_options?.['device']} (saved)
                                      </option>
                                    )}
                                </select>
                              </Field>
                              <Field
                                id={`burrow-airvpn-entry-${tunnel.instance}`}
                                label="AirVPN entry IP"
                                {...explain(
                                  'Entry 1 is AirVPN’s standard WireGuard entry address. Entry 3 also supports UDP port 51820.',
                                  ['burrow.instance.airvpn_entry'],
                                  { recommended: 'Entry 1 (or Entry 3 for port 51820)' },
                                )}
                              >
                                <select
                                  id={`burrow-airvpn-entry-${tunnel.instance}`}
                                  className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                                  value={settings.provider_options?.['entry'] ?? '1'}
                                  onChange={(event) => {
                                    const entry = event.target.value;
                                    updateSettings(tunnel.instance, settings, (current) => {
                                      const opts: Record<string, string> = { ...(current.provider_options ?? {}), entry };
                                      if (entry === '1' && opts['port'] === '51820') opts['port'] = '1637';
                                      return { ...current, provider_options: opts };
                                    });
                                  }}
                                >
                                  <option value="1">Entry 1 (default)</option>
                                  <option value="3">Entry 3 (enables port 51820)</option>
                                </select>
                              </Field>
                              <Field
                                id={`burrow-airvpn-port-${tunnel.instance}`}
                                label="AirVPN port"
                                {...explain(
                                  'UDP port used to reach AirVPN WireGuard servers. Port 51820 is only available on Entry 3.',
                                  ['burrow.instance.airvpn_port'],
                                  { recommended: '1637' },
                                )}
                              >
                                <select
                                  id={`burrow-airvpn-port-${tunnel.instance}`}
                                  className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                                  value={settings.provider_options?.['port'] ?? '1637'}
                                  onChange={(event) => {
                                    const port = event.target.value;
                                    updateSettings(tunnel.instance, settings, (current) => ({
                                      ...current,
                                      provider_options: { ...(current.provider_options ?? {}), port },
                                    }));
                                  }}
                                >
                                  <option value="1637">1637 (default)</option>
                                  <option value="47107">47107</option>
                                  <option value="51820" disabled={(settings.provider_options?.['entry'] ?? '1') === '1'}>
                                    51820 {(settings.provider_options?.['entry'] ?? '1') === '1' ? '(Entry 3 only)' : ''}
                                  </option>
                                </select>
                              </Field>
                            </>
                          )}
                          <Field
                            id={`burrow-exit-mode-${tunnel.instance}`}
                            label="Exit selection"
                            hint="Choose a permitted location or a specific server in Burrow’s provider configuration."
                          >
                            <select
                              id={`burrow-exit-mode-${tunnel.instance}`}
                              className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                              value={settings.exit_mode}
                              onChange={(event) => {
                                const value = event.target.value;
                                updateSettings(tunnel.instance, settings, (current) => ({ ...current, exit_mode: value }));
                              }}
                            >
                              <option value="locations">Location list</option>
                              <option value="server">Fixed server</option>
                            </select>
                          </Field>
                          <LocationListField
                            id={`burrow-locations-${tunnel.instance}`}
                            label="Exit locations"
                            {...explain(
                              'Country or city for the VPN exit server. Leave empty to let Burrow pick any location.',
                              ['burrow.instance.locations'],
                              { recommended: 'Pick a nearby country for lowest latency' },
                            )}
                            value={settings.locations}
                            draft={listDrafts[tunnel.instance]?.locations}
                            countries={countries}
                            onDraft={(raw) => {
                              setListDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...drafts[tunnel.instance], locations: raw },
                              }));
                              updateSettings(tunnel.instance, settings, (current) => ({
                                ...current,
                                locations: parseList(raw),
                              }));
                            }}
                            onChange={(next) => {
                              updateSettings(tunnel.instance, settings, (current) => ({
                                ...current,
                                locations: next,
                              }));
                            }}
                          />
                          {settings.exit_mode === 'server' && (
                            <ServerField
                              id={`burrow-fixed-server-${tunnel.instance}`}
                              label="Fixed exit server ID"
                              hint="A server from this provider’s list, such as DE#1. Burrow checks the selected server when it applies the tunnel."
                              account={tunnel.account ?? settings.account}
                              locations={settings.locations}
                              countries={countries}
                              hopMode={settings.hop_mode ?? ''}
                              value={settings.fixed_server}
                              onChange={(value) => {
                                updateSettings(tunnel.instance, settings, (current) => ({ ...current, fixed_server: value }));
                              }}
                            />
                          )}
                          <CountryCityFields
                            instance={tunnel.instance}
                            country={settings.country_code ?? ''}
                            city={settings.city_code ?? ''}
                            countries={countries}
                            onCountry={(value) => {
                              updateSettings(tunnel.instance, settings, (current) => ({
                                ...current,
                                country_code: value,
                              }));
                            }}
                            onCity={(value) => {
                              updateSettings(tunnel.instance, settings, (current) => ({
                                ...current,
                                city_code: value,
                              }));
                            }}
                          />
                        </div>
                      </BurrowGroup>
                      <BurrowGroup icon={<ShieldCheckIcon />} title="Protection">
                        <div className="flex flex-wrap gap-x-6 gap-y-3">{checks('killswitch', 'require_ipv6')}</div>
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          <Field
                            id={`burrow-ipv6-${tunnel.instance}`}
                            label="IPv6 handling"
                            hint="Block IPv6 on routed networks, use it when the tunnel supports it, or leave IPv6 untouched."
                          >
                            <select
                              id={`burrow-ipv6-${tunnel.instance}`}
                              className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                              value={settings.ipv6_mode}
                              onChange={(event) => {
                                const value = event.target.value;
                                updateSettings(tunnel.instance, settings, (current) => ({ ...current, ipv6_mode: value }));
                              }}
                            >
                              <option value="block">Block on routed networks</option>
                              <option value="auto">Automatic tunnel support</option>
                              <option value="off">Do not manage IPv6</option>
                            </select>
                          </Field>
                          <Field
                            id={`burrow-dns-${tunnel.instance}`}
                            label="VPN DNS"
                            hint="Provider DNS mode identifier, or off to keep the router’s current resolver."
                          >
                            <Input
                              id={`burrow-dns-${tunnel.instance}`}
                              value={settings.vpn_dns}
                              onChange={(event) => {
                                const value = event.target.value;
                                updateSettings(tunnel.instance, settings, (current) => ({ ...current, vpn_dns: value }));
                              }}
                            />
                          </Field>
                        </div>
                      </BurrowGroup>
                      <BurrowGroup icon={<RotateCwIcon />} title="Server rotation">
                        <div className="flex flex-wrap gap-x-6 gap-y-3">{checks('rotation_enabled')}</div>
                        {settings.rotation_enabled && (
                          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                            <Field
                              id={`burrow-rotation-mode-${tunnel.instance}`}
                              label="Rotation schedule"
                              hint="Rotate by elapsed interval or at a daily local time."
                            >
                              <select
                                id={`burrow-rotation-mode-${tunnel.instance}`}
                                className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                                value={settings.rotation_mode}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  updateSettings(tunnel.instance, settings, (current) => ({ ...current, rotation_mode: value }));
                                }}
                              >
                                <option value="interval">Interval</option>
                                <option value="time">Daily time</option>
                              </select>
                            </Field>
                            {settings.rotation_mode === 'time' ? (
                              <Field
                                id={`burrow-rotation-time-${tunnel.instance}`}
                                label="Daily rotation time"
                                hint="Local router time in 24-hour HH:MM format. Used for daily scheduling."
                              >
                                <Input
                                  id={`burrow-rotation-time-${tunnel.instance}`}
                                  type="time"
                                  value={settings.rotation_time}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    updateSettings(tunnel.instance, settings, (current) => ({
                                      ...current,
                                      rotation_time: value,
                                    }));
                                  }}
                                />
                              </Field>
                            ) : (
                              <Field
                                id={`burrow-rotation-interval-${tunnel.instance}`}
                                label="Rotation interval (minutes)"
                                hint="Allowed range: 5 minutes to 31 days. Used for interval scheduling."
                              >
                                <Input
                                  id={`burrow-rotation-interval-${tunnel.instance}`}
                                  type="number"
                                  min={5}
                                  max={44640}
                                  value={settings.rotation_interval}
                                  onChange={(event) => {
                                    const raw = event.target.value;
                                    if (raw === '') return;
                                    const value = Number(raw);
                                    if (!Number.isFinite(value)) return;
                                    updateSettings(tunnel.instance, settings, (current) => ({
                                      ...current,
                                      rotation_interval: value,
                                    }));
                                  }}
                                />
                              </Field>
                            )}
                          </div>
                        )}
                      </BurrowGroup>
                      <MoreSettings summary={moreSummary(settings)}>
                        <div className="flex flex-col gap-4 py-4">
                          <div className="flex flex-wrap gap-x-6 gap-y-3">{checks('watchdog', 'auto_routing')}</div>
                          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                            <Field
                              id={`burrow-hop-${tunnel.instance}`}
                              label="Hop mode"
                              hint="Provider-specific mode identifier. The installed provider validates supported modes when applying the tunnel."
                            >
                              <Input
                                id={`burrow-hop-${tunnel.instance}`}
                                value={settings.hop_mode ?? ''}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  updateSettings(tunnel.instance, settings, (current) => ({ ...current, hop_mode: value }));
                                }}
                              />
                            </Field>
                            <Field
                              id={`burrow-entry-mode-${tunnel.instance}`}
                              label="Entry selection"
                              hint="Applies to providers that support multi-hop entry servers."
                            >
                              <select
                                id={`burrow-entry-mode-${tunnel.instance}`}
                                className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                                value={settings.entry_mode}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  updateSettings(tunnel.instance, settings, (current) => ({ ...current, entry_mode: value }));
                                }}
                              >
                                <option value="auto">Automatic</option>
                                <option value="locations">Entry location list</option>
                                <option value="server">Fixed entry server</option>
                              </select>
                            </Field>
                            <LocationListField
                              id={`burrow-entry-locations-${tunnel.instance}`}
                              label="Entry locations"
                              hint="For multi-hop providers, restrict the entry server locations. Leave empty for automatic selection."
                              value={settings.entry_locations}
                              draft={listDrafts[tunnel.instance]?.entry_locations}
                              countries={countries}
                              onDraft={(raw) => {
                                setListDrafts((drafts) => ({
                                  ...drafts,
                                  [tunnel.instance]: { ...drafts[tunnel.instance], entry_locations: raw },
                                }));
                                updateSettings(tunnel.instance, settings, (current) => ({
                                  ...current,
                                  entry_locations: parseList(raw),
                                }));
                              }}
                              onChange={(next) => {
                                updateSettings(tunnel.instance, settings, (current) => ({
                                  ...current,
                                  entry_locations: next,
                                }));
                              }}
                            />
                            {settings.entry_mode === 'server' && (
                              <ServerField
                                id={`burrow-entry-fixed-server-${tunnel.instance}`}
                                label="Fixed entry server ID"
                                hint="For multi-hop providers, a server from this provider’s list."
                                account={tunnel.account ?? settings.account}
                                locations={settings.entry_locations}
                                countries={countries}
                                hopMode={settings.hop_mode ?? ''}
                                value={settings.entry_fixed_server}
                                onChange={(value) => {
                                  updateSettings(tunnel.instance, settings, (current) => ({
                                    ...current,
                                    entry_fixed_server: value,
                                  }));
                                }}
                              />
                            )}
                            <Field
                              id={`burrow-mtu-${tunnel.instance}`}
                              label="MTU"
                              hint="Tunnel MTU from 1280 to 1500 bytes. Set 0 for automatic provider defaults."
                            >
                              <Input
                                id={`burrow-mtu-${tunnel.instance}`}
                                type="number"
                                min={0}
                                max={1500}
                                value={settings.mtu ?? 0}
                                onChange={(event) => {
                                  const raw = event.target.value;
                                  const value = raw === '' ? 0 : Number(raw);
                                  if (!Number.isFinite(value)) return;
                                  updateSettings(tunnel.instance, settings, (current) => ({ ...current, mtu: value }));
                                }}
                              />
                            </Field>
                            <Field
                              id={`burrow-table-${tunnel.instance}`}
                              label="Routing table"
                              hint="Optional numeric table identifier. Leave empty for Burrow’s default table."
                            >
                              <Input
                                id={`burrow-table-${tunnel.instance}`}
                                inputMode="numeric"
                                value={settings.routing_table ?? ''}
                                onChange={(event) => {
                                  const value = event.target.value.length > 0 ? event.target.value : null;
                                  updateSettings(tunnel.instance, settings, (current) => ({
                                    ...current,
                                    routing_table: value,
                                  }));
                                }}
                              />
                            </Field>
                            <Field
                              id={`burrow-verify-timeout-${tunnel.instance}`}
                              label="Handshake timeout (seconds)"
                              hint="How long Burrow waits for a verified tunnel handshake (2–30 seconds)."
                            >
                              <Input
                                id={`burrow-verify-timeout-${tunnel.instance}`}
                                type="number"
                                min={2}
                                max={30}
                                value={settings.verify_timeout}
                                onChange={(event) => {
                                  const raw = event.target.value;
                                  if (raw === '') return;
                                  const value = Number(raw);
                                  if (!Number.isFinite(value)) return;
                                  updateSettings(tunnel.instance, settings, (current) => ({ ...current, verify_timeout: value }));
                                }}
                              />
                            </Field>
                            <Field
                              id={`burrow-retries-${tunnel.instance}`}
                              label="Connection retries"
                              hint="Maximum provider endpoint attempts when establishing a tunnel (1–50)."
                            >
                              <Input
                                id={`burrow-retries-${tunnel.instance}`}
                                type="number"
                                min={1}
                                max={50}
                                value={settings.max_retries}
                                onChange={(event) => {
                                  const raw = event.target.value;
                                  if (raw === '') return;
                                  const value = Number(raw);
                                  if (!Number.isFinite(value)) return;
                                  updateSettings(tunnel.instance, settings, (current) => ({ ...current, max_retries: value }));
                                }}
                              />
                            </Field>
                          </div>
                        </div>
                      </MoreSettings>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={
                            busy !== undefined ||
                            (settingsDrafts[tunnel.instance] === undefined && listDrafts[tunnel.instance] === undefined)
                          }
                          onClick={() =>
                            void run(
                              `save:${tunnel.instance}`,
                              async () => {
                                const raw = listDrafts[tunnel.instance];
                                const payload: BurrowSettings =
                                  raw === undefined
                                    ? settings
                                    : {
                                        ...settings,
                                        ...(raw.source_networks !== undefined
                                          ? { source_networks: parseList(raw.source_networks) }
                                          : {}),
                                        ...(raw.locations !== undefined ? { locations: parseList(raw.locations) } : {}),
                                        ...(raw.entry_locations !== undefined
                                          ? { entry_locations: parseList(raw.entry_locations) }
                                          : {}),
                                      };
                                await setBurrowInstanceSettings(tunnel.instance, payload);
                                setSettingsDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                                setListDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                                if (connected) {
                                  try {
                                    await connectBurrowInstance(tunnel.instance);
                                  } catch (err) {
                                    throw new Error(`Tunnel settings were saved, but reconnecting failed: ${errorMessage(err)}`, {
                                      cause: err,
                                    });
                                  }
                                }
                              },
                              'Burrow tunnel settings saved.',
                            )
                          }
                        >
                          {busy === `save:${tunnel.instance}` && <LoaderCircleIcon className="animate-spin" />}
                          {busy === `save:${tunnel.instance}` ? 'Saving…' : 'Save tunnel settings'}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={
                            busy !== undefined ||
                            (settingsDrafts[tunnel.instance] === undefined && listDrafts[tunnel.instance] === undefined)
                          }
                          onClick={() => {
                            setSettingsDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                            setListDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                          }}
                        >
                          Discard changes
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </section>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Burrow VPN"
        description="Sign in to your VPN provider, and choose which networks go through each tunnel."
        actions={
          <Button variant="outline" disabled={refreshing} onClick={refresh}>
            <RefreshCwIcon className={refreshing ? 'animate-spin' : undefined} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
        }
      />
      <ApplyStatus state={toast} />
      {data !== undefined && error !== undefined && (
        <Note tone="warning" icon={<ShieldCheckIcon />} title="Status refresh failed">
          {errorMessage(error)}
        </Note>
      )}
      {hasTunnels ? (
        <>
          {tunnelCards}
          {addCard}
          {accountsCard}
        </>
      ) : (
        <>
          {accountsCard}
          {addCard}
        </>
      )}
      <Note tone="warning" icon={<ShieldCheckIcon />} title="Routing changes can interrupt traffic">
        A kill switch can leave selected networks offline when a tunnel is down. Check the routed networks and connection state
        before changing VPN settings. Keep a working local connection while managing the router.
      </Note>
      <p className="text-xs text-muted-foreground">Credentials remain encrypted in Burrow’s account store.</p>
      <Dialog
        open={removeTarget !== undefined}
        onOpenChange={(open) => {
          if (!open && busy === undefined) {
            setRemoveTarget(undefined);
            setRemoveErr(undefined);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{removeTarget !== undefined ? `Remove ${removeTarget.kind}?` : 'Remove item?'}</DialogTitle>
            <DialogDescription>This operation is handled by Burrow and cannot be undone.</DialogDescription>
          </DialogHeader>
          {removeErr !== undefined && <p className="text-sm text-destructive">{removeErr}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy !== undefined}
              onClick={() => {
                setRemoveTarget(undefined);
                setRemoveErr(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy !== undefined || removeTarget === undefined}
              onClick={() => {
                if (removeTarget === undefined) return;
                const target = removeTarget;
                setBusy(target.id);
                setRemoveErr(undefined);
                const action = target.kind === 'account' ? deleteBurrowAccount(target.id) : deleteBurrowInstance(target.id);
                void action
                  .then(() => {
                    if (target.kind === 'account') {
                      setAccountLabels((labels) => Object.fromEntries(Object.entries(labels).filter(([k]) => k !== target.id)));
                    }
                    setRemoveTarget(undefined);
                    setToast({
                      phase: 'done',
                      nothingChanged: false,
                      note: `${target.kind === 'account' ? 'Account' : 'Tunnel'} removed.`,
                    });
                  })
                  .catch((err: unknown) => {
                    setRemoveErr(errorMessage(err));
                  })
                  .finally(() => {
                    setBusy(undefined);
                    refresh();
                  });
              }}
            >
              {removeTarget !== undefined && busy === removeTarget.id && <LoaderCircleIcon className="animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
