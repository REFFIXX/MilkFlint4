// Home setup helper and cross-feature health & conflict detector.
// Loaded once by DashboardPage (no duplicate backend RPCs or active WAN probes).
import {
  AppWindowIcon,
  CheckCircle2Icon,
  GaugeIcon,
  KeyRoundIcon,
  SparklesIcon,
  TriangleAlertIcon,
  WifiIcon,
  XIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { href } from '@/lib/router';
import { useSession } from '@/lib/session';
import type { HomeHealthState } from './home-health';

/** Non-intrusive quick-start guide on a fresh install where Wi-Fi is still off. */
export function FirstBootWizard({
  health,
  wanUp,
  ap,
  onDismiss,
}: {
  health: HomeHealthState | undefined;
  wanUp: boolean;
  ap: boolean;
  onDismiss: () => void;
}): ReactElement | null {
  const session = useSession();
  if (health?.wifiAllOff !== true) return null;

  const passwordSet = session.status === 'authenticated' && session.adminPassword === 'set';

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="flex flex-col gap-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SparklesIcon className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Quick setup checklist</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              Set your password, time zone, Wi-Fi country, and enable Wi-Fi when ready.
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-foreground"
              aria-label="Dismiss setup checklist"
              onClick={onDismiss}
            >
              <XIcon className="size-4" />
            </Button>
          </div>
        </div>
        <div className={ap ? 'grid gap-2 sm:grid-cols-3' : 'grid gap-2 sm:grid-cols-2 xl:grid-cols-4'}>
          <a
            href={href('admin-password')}
            className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/50"
          >
            {passwordSet ? (
              <CheckCircle2Icon className="size-4 shrink-0 text-success" />
            ) : (
              <KeyRoundIcon className="size-4 shrink-0 text-warning" />
            )}
            <span>1. Admin password {passwordSet ? '(set)' : '(needed)'}</span>
          </a>
          <a
            href={href('time')}
            className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/50"
          >
            <CheckCircle2Icon
              className={health.timeChosen ? 'size-4 shrink-0 text-success' : 'size-4 shrink-0 text-muted-foreground'}
            />
            <span>2. Name &amp; time zone</span>
          </a>
          {!ap && (
            <a
              href={href('internet')}
              className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/50"
            >
              <CheckCircle2Icon className={wanUp ? 'size-4 shrink-0 text-success' : 'size-4 shrink-0 text-warning'} />
              <span>3. Internet link ({wanUp ? 'up' : 'check WAN'})</span>
            </a>
          )}
          <a
            href={href('wifi')}
            className="flex items-center gap-2 rounded-lg border border-primary/40 bg-background/90 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <WifiIcon className="size-4 shrink-0" />
            <span>
              {ap ? '3.' : '4.'} Wi-Fi country ({health.countryChosen ? health.wifiCountry : 'select'}) &amp; bands
            </span>
          </a>
        </div>
      </CardContent>
    </Card>
  );
}

/** Surfaces actionable cross-feature notices without cluttering Home. */
export function HealthConflictsNote({ health }: { health: HomeHealthState | undefined }): ReactElement | null {
  if (health === undefined) return null;
  if (
    !health.luciOn &&
    !health.sqmMultiGig &&
    !health.sqmWithMwan3 &&
    !health.hwOffloadWithSqm &&
    health.emptyVlanLabels.length === 0
  )
    return null;

  return (
    <div className="flex flex-col gap-2">
      {health.luciOn && (
        <Alert variant="warning" className="py-2.5">
          <AppWindowIcon />
          <AlertTitle>LuCI access is currently enabled</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>Keep core router and Wi-Fi changes inside MilkFlint4, and turn LuCI access back off when finished.</span>
            <Button variant="outline" size="sm" asChild>
              <a href={href('luci-access')}>Manage LuCI access</a>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {health.sqmMultiGig && (
        <Alert variant="info" className="py-2.5">
          <GaugeIcon />
          <AlertTitle>High-rate Smart Queue (above 1.5 Gbit/s)</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>Software CAKE above ~1.5 Gbit/s can become CPU-bound on MT7988A. Check latency under load.</span>
            <Button variant="outline" size="sm" asChild>
              <a href={href('sqm')}>Open Smart Queue</a>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {health.hwOffloadWithSqm && (
        <Alert variant="warning" className="py-2.5">
          <TriangleAlertIcon />
          <AlertTitle>Hardware flow offloading and Smart Queue are both on</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>Hardware offloading bypasses CAKE shaping. Re-save Performance tuning to turn hardware offloading off.</span>
            <Button variant="outline" size="sm" asChild>
              <a href={href('tuning')}>Open Performance tuning</a>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {health.emptyVlanLabels.length > 0 && (
        <Alert variant="info" className="py-2.5">
          <TriangleAlertIcon />
          <AlertTitle>
            {health.emptyVlanLabels.length === 1
              ? `VLAN “${health.emptyVlanLabels[0]}” has no ports or Wi-Fi`
              : `${String(health.emptyVlanLabels.length)} VLANs have no ports or Wi-Fi`}
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>Bind at least one Ethernet port or Wi-Fi SSID to {health.emptyVlanLabels.join(', ')}.</span>
            <Button variant="outline" size="sm" asChild>
              <a href={href('vlans')}>Manage VLANs &amp; ports</a>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {health.sqmWithMwan3 && (
        <Alert variant="info" className="py-2.5">
          <TriangleAlertIcon />
          <AlertTitle>Smart Queue and Multi-WAN are both active</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>Confirm each active WAN interface has matching bandwidth limits if traffic fails over.</span>
            <Button variant="outline" size="sm" asChild>
              <a href={href('mwan3')}>Review Multi-WAN</a>
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
