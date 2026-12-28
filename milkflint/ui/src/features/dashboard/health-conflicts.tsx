// Home setup helper and cross-feature notices.
// Loaded once by DashboardPage (no duplicate backend RPCs or active WAN probes).
import {
  AppWindowIcon,
  CheckCircle2Icon,
  GaugeIcon,
  KeyRoundIcon,
  RouterIcon,
  SparklesIcon,
  TriangleAlertIcon,
  WifiIcon,
  XIcon,
} from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { href } from '@/lib/router';
import { useSession } from '@/lib/session';
import type { HomeHealthState } from './home-health';

interface HomeNotice {
  id: string;
  tone: 'warning' | 'info';
  icon: typeof TriangleAlertIcon;
  title: string;
  detail: string;
  actionLabel: string;
  actionHref: string;
}

function buildNotices(health: HomeHealthState | undefined, ap = false): HomeNotice[] {
  if (health === undefined) return [];
  const items: HomeNotice[] = [];
  if (health.luciOn) {
    items.push({
      id: 'luci',
      tone: 'warning',
      icon: AppWindowIcon,
      title: 'LuCI Access is on',
      detail: 'Turn it off when you finish using third-party LuCI apps.',
      actionLabel: 'LuCI Access',
      actionHref: href('luci-access'),
    });
  }
  if (!ap && health.hwOffloadWithSqm) {
    items.push({
      id: 'hw-sqm',
      tone: 'warning',
      icon: TriangleAlertIcon,
      title: 'Hardware offload bypasses Smart Queue',
      detail: 'Save Performance Tuning again to turn off hardware offload.',
      actionLabel: 'Performance Tuning',
      actionHref: href('tuning'),
    });
  }
  if (!ap && health.sqmMultiGig) {
    items.push({
      id: 'sqm-rate',
      tone: 'info',
      icon: GaugeIcon,
      title: 'Smart Queue set above 1.5 Gbit/s',
      detail: 'CAKE can max out the CPU at this speed. Check latency under load.',
      actionLabel: 'Smart Queue',
      actionHref: href('sqm'),
    });
  }
  if (health.emptyVlanLabels.length > 0) {
    items.push({
      id: 'empty-vlan',
      tone: 'info',
      icon: TriangleAlertIcon,
      title:
        health.emptyVlanLabels.length === 1
          ? `VLAN “${health.emptyVlanLabels[0]}” has no ports or Wi-Fi`
          : `${String(health.emptyVlanLabels.length)} VLANs have no ports or Wi-Fi`,
      detail: `Assign a port or Wi-Fi network to ${health.emptyVlanLabels.join(', ')}.`,
      actionLabel: 'VLANs & Ports',
      actionHref: href('vlans'),
    });
  }
  if (!ap && health.sqmWithMwan3) {
    items.push({
      id: 'sqm-mwan3',
      tone: 'info',
      icon: TriangleAlertIcon,
      title: 'Smart Queue and Multi-WAN both active',
      detail: 'Check that failover links have matching bandwidth limits.',
      actionLabel: 'Multi-WAN',
      actionHref: href('mwan3'),
    });
  }
  return items;
}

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
            <h2 className="text-sm font-semibold">Quick setup</h2>
          </div>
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
        <div className={ap ? 'grid gap-2 sm:grid-cols-2 xl:grid-cols-4' : 'grid gap-2 sm:grid-cols-2 xl:grid-cols-5'}>
          <a
            href={href('admin-password')}
            className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/50"
          >
            {passwordSet ? (
              <CheckCircle2Icon className="size-4 shrink-0 text-success" />
            ) : (
              <KeyRoundIcon className="size-4 shrink-0 text-warning" />
            )}
            <span>Admin password</span>
          </a>
          <a
            href={href('mode')}
            className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/50"
          >
            <RouterIcon className="size-4 shrink-0 text-muted-foreground" />
            <span>{ap ? 'Access point' : 'Router or access point?'}</span>
          </a>
          <a
            href={href('time')}
            className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/50"
          >
            <CheckCircle2Icon
              className={health.timeChosen ? 'size-4 shrink-0 text-success' : 'size-4 shrink-0 text-muted-foreground'}
            />
            <span>Name &amp; time zone</span>
          </a>
          {!ap && (
            <a
              href={href('internet')}
              className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/50"
            >
              <CheckCircle2Icon className={wanUp ? 'size-4 shrink-0 text-success' : 'size-4 shrink-0 text-warning'} />
              <span>Internet</span>
            </a>
          )}
          <a
            href={href('wifi')}
            className="flex items-center gap-2 rounded-lg border border-primary/40 bg-background/90 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <WifiIcon className="size-4 shrink-0" />
            <span>Wi-Fi{health.countryChosen ? ` · ${health.wifiCountry}` : ' setup'}</span>
          </a>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Compact header pill replacing stacked Home banners. Clicking opens a clean
 * dialog with each notice and a direct link to the page that owns it.
 */
export function HealthNoticesPill({
  health,
  ap = false,
}: {
  health: HomeHealthState | undefined;
  ap?: boolean;
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  const notices = buildNotices(health, ap);
  if (notices.length === 0) return null;

  const hasWarning = notices.some((n) => n.tone === 'warning');
  const label = notices.length === 1 ? '1 notice' : `${String(notices.length)} notices`;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        className="cursor-pointer rounded-full focus-visible:outline-none"
      >
        <Badge
          variant={hasWarning ? 'warning' : 'outline'}
          className="gap-1.5 transition-colors before:hidden hover:border-primary/50 hover:text-foreground"
        >
          <TriangleAlertIcon className="size-3.5" />
          {label}
        </Badge>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>Items needing attention.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2.5">
            {notices.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <Icon
                      className={
                        item.tone === 'warning'
                          ? 'mt-0.5 size-4 shrink-0 text-warning'
                          : 'mt-0.5 size-4 shrink-0 text-muted-foreground'
                      }
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.detail}</p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <a
                      href={item.actionHref}
                      onClick={() => {
                        setOpen(false);
                      }}
                    >
                      {item.actionLabel}
                    </a>
                  </Button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
