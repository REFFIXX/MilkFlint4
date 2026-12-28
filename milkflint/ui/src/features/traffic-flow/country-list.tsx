import { DownloadIcon, LoaderCircleIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/utils';
import { getCountryList, type TrafficSnapshot } from './api';

/** Offers the country list, on a router that has none. */
export function CountryList({ state }: { state: TrafficSnapshot['geoFetch'] }): ReactElement {
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<string>();
  const busy = state === 'busy' || asked;
  return (
    <div className="flex flex-col items-start gap-2 text-xs text-muted-foreground">
      <p>
        The globe needs a list of which address is in which country. The free download is about 4 MB and takes 8 MB on the router.
        After that, the router looks up every address itself.
      </p>
      {!busy && state !== '' && (
        <p className="text-destructive">
          {state === 'room'
            ? 'There is not enough room on the router for it.'
            : 'The download did not work. Check the internet connection.'}
        </p>
      )}
      {error !== undefined && <p className="text-destructive">{error}</p>}
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => {
          setAsked(true);
          setError(undefined);
          getCountryList()
            .catch((e: unknown) => {
              setError(errorMessage(e));
            })
            .finally(() => {
              setAsked(false);
            });
        }}
      >
        {busy ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />} {busy ? 'Getting it…' : 'Get the country list'}
      </Button>
    </div>
  );
}
