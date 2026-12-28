import { CircleSlashIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/** In place of the whole app on a router whose ports hang off an old switch (swconfig): the pages would set them wrong. */
export function UnsupportedRouter({ model }: { model: string }): ReactElement {
  return (
    <main className="mx-auto flex min-h-svh max-w-lg flex-col justify-center p-6">
      <Alert variant="info">
        <CircleSlashIcon />
        <AlertTitle>This router isn’t supported</AlertTitle>
        <AlertDescription>
          The {model} has an older kind of network switch, which this interface can’t set up. Nothing on the router was changed.
          Use OpenWrt’s own interface instead.
        </AlertDescription>
      </Alert>
    </main>
  );
}
