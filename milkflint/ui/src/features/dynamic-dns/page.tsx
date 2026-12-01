import { ExternalLinkIcon, InfoIcon, ShieldCheckIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { routerUrl } from '@/lib/router-url';

function ddnsUrl(): string {
  return `${routerUrl(window.location.host)}cgi-bin/luci/admin/services/ddns`;
}

export function DynamicDnsPage(): ReactElement {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Dynamic DNS"
        description="Update your DNS provider when your internet address changes, so your home services stay reachable by name."
      />
      <Card>
        <CardContent className="flex flex-col gap-4 pt-5">
          <div className="flex items-start gap-3">
            <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div className="flex flex-col gap-2">
              <h2 className="text-base font-semibold">Set up a provider</h2>
              <p className="text-sm text-muted-foreground">
                MilkFlint uses OpenWrt’s ddns-scripts service and its provider list. Create a service, choose your provider, then
                enter the hostname and credentials from that provider. Enable the service to start automatic updates.
              </p>
            </div>
          </div>
          <Note tone="info" icon={<ShieldCheckIcon />}>
            Use a provider token limited to DNS updates for the hostname you need. The router stores the credential in its
            protected configuration. A DNS update makes a name resolve to your router; it does not open a firewall port or make a
            private service safe to expose.
          </Note>
          <div>
            <Button asChild>
              <a href={ddnsUrl()}>
                Configure Dynamic DNS <ExternalLinkIcon />
              </a>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The configuration page includes provider-specific help for update URLs, address detection, intervals, and TLS.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
