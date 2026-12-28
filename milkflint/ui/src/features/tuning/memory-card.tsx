// Compressed memory (OpenWrt's zram-swap), for a small router with MilkUI. The
// package has it all: it starts by itself, with half of the memory as its limit.
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { NeedsPackage } from '@/components/needs-package';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { href } from '@/lib/router';
import type { Memory } from './memory';

/** With more than this, a router has room enough, and compressing only costs time. */
const SMALL_MB = 512;

export function MemoryCard({
  memory: m,
  onDone,
  addon,
}: {
  memory: Memory;
  onDone: () => void;
  addon?: boolean;
}): ReactElement | null {
  if (m.zram === 0) {
    return m.total > SMALL_MB ? null : (
      <NeedsPackage
        page="zram"
        name="Compressed memory"
        what={`Your router has ${String(m.total)} MB of memory. This packs what it seldom uses, so there is more room for AdGuard Home, banIP, and other hungry packages. It uses a little CPU, and writes nothing to the flash.`}
        onDone={onDone}
        {...(addon === undefined ? {} : { addon })}
      />
    );
  }
  return (
    <Card>
      <CardHeading
        title="Compressed memory"
        action={<Badge variant="success">On</Badge>}
        description="Packs what the router seldom uses, so more fits in its memory. Writes nothing to the flash."
        status={`${String(m.zram_used)} of ${String(m.zram)} MB in use.`}
      />
      <CardContent className="pt-3 text-sm text-muted-foreground">
        To take it away, remove <span className="font-mono">zram-swap</span> on{' '}
        <a href={href('packages')} className="font-medium link">
          Software &amp; Packages
        </a>
        .
      </CardContent>
    </Card>
  );
}
