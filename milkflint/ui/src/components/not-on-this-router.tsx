import { CircleSlashIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { Feature } from '@/features/types';

function reason({ needs }: Feature): string {
  if (needs?.wifi === true) return 'It has no Wi-Fi radio. If you add one, this page comes into the menu.';
  if (needs?.display === true) return 'It has no display.';
  return `It needs the package ${needs?.package ?? ''}, which is not on this router.`;
}

/** In place of a page for hardware this router does not have (an old link or bookmark). */
export function NotOnThisRouter({ feature }: { feature: Feature }): ReactElement {
  return (
    <>
      <PageHeader title={feature.title} description={feature.description} />
      <Alert variant="info">
        <CircleSlashIcon />
        <AlertTitle>Not for this router</AlertTitle>
        <AlertDescription>{reason(feature)}</AlertDescription>
      </Alert>
    </>
  );
}
