import { ExternalLinkIcon, InfoIcon, ShieldCheckIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { routerUrl } from '@/lib/router-url';

function burrowUrl(): string {
  return `${routerUrl(window.location.host)}cgi-bin/luci/admin/services/burrow`;
}

export function BurrowVpnPage(): ReactElement {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Burrow VPN"
        description="Route selected traffic through provider based WireGuard tunnels, with a kill switch and connection monitoring."
      />
      <Card>
        <CardContent className="flex flex-col gap-4 pt-5">
          <div className="flex items-start gap-3">
            <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div className="flex flex-col gap-2">
              <h2 className="text-base font-semibold">Set up a VPN tunnel</h2>
              <p className="text-sm text-muted-foreground">
                Burrow provides provider integrations for Proton VPN, NordVPN, Mullvad, and imported WireGuard profiles. Its LuCI
                page manages tunnel instances, server choice, rotation, and which traffic uses each tunnel.
              </p>
            </div>
          </div>
          <Note tone="warning" icon={<ShieldCheckIcon />}>
            Read the help beside each setting before applying routing or kill switch changes. A wrong policy can interrupt
            internet access for selected devices. Keep a working local connection while changing VPN routes.
          </Note>
          <div>
            <Button asChild>
              <a href={burrowUrl()}>
                Open Burrow settings <ExternalLinkIcon />
              </a>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Burrow’s settings page includes field specific help for provider accounts, WireGuard imports, routing rules, IPv6, and
            connection recovery.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
