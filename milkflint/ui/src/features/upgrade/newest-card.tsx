// The newest release of this firmware. The router looks for it, gets it, and checks it; installing
// it is the same as with a file from this computer.
import { CheckCircle2Icon, DownloadIcon, LoaderCircleIcon, SparklesIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { CardHeading } from '@/components/card-heading';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatBytes } from '@/lib/format';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { arrival } from './build';

const newestSchema = z.object({
  running: z.string(),
  version: z.string().nullable(),
  newer: z.boolean(),
  image: z.object({ name: z.string(), size: z.number() }).optional(),
  error: z.string(),
});
type Newest = z.output<typeof newestSchema>;

export function NewestCard({ releases, onImage }: { releases: string; onImage: (name: string) => void }): ReactElement {
  const [found, setFound] = useState<Newest>();
  const [busy, setBusy] = useState<'look' | 'get'>();
  const [bytes, setBytes] = useState(0);
  const [error, setError] = useState('');
  const stop = useRef<AbortController>(undefined);
  useEffect(
    () => () => {
      stop.current?.abort();
    },
    [],
  );

  const look = async (): Promise<void> => {
    setBusy('look');
    setError('');
    try {
      const answer = await call('milkflint.upgrade', 'newest', {}, newestSchema);
      setFound(answer);
      setError(answer.error);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(undefined);
    }
  };

  const get = async (name: string): Promise<void> => {
    const abort = new AbortController();
    stop.current = abort;
    setBusy('get');
    setBytes(0);
    setError('');
    try {
      const start = await call(
        'milkflint.upgrade',
        'fetch_newest',
        {},
        z.object({ started: z.boolean(), error: z.string().optional() }),
      );
      if (!start.started) throw new Error(start.error ?? 'The router did not start the download.');
      await arrival(setBytes, abort.signal);
      onImage(name);
    } catch (err) {
      if (!abort.signal.aborted) setError(errorMessage(err));
    } finally {
      if (!abort.signal.aborted) setBusy(undefined);
    }
  };

  const image = found?.newer === true ? found.image : undefined;
  return (
    <Card>
      <CardHeading
        title="Newest version"
        description="The router finds, downloads and checks the image. Nothing is installed until you say so."
      />
      <CardContent className="flex flex-col gap-4">
        {found?.newer === true && found.version !== null && (
          <Note tone="info" icon={<SparklesIcon />} title={`MilkFlint ${found.version} is out`}>
            You have {found.running}.{' '}
            <a href={`${releases}/tag/v${found.version}`} target="_blank" rel="noreferrer" className="font-medium link">
              What is new
            </a>
          </Note>
        )}
        {found !== undefined && !found.newer && error === '' && (
          <Note tone="success" icon={<CheckCircle2Icon />} title="You have the newest version">
            Smooth. Milky.
          </Note>
        )}
        {error !== '' && (
          <Note tone="destructive" icon={<TriangleAlertIcon />} title="That did not work">
            {error}
          </Note>
        )}
        {busy === 'get' && image !== undefined && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground tabular">
              {formatBytes(bytes)} of {formatBytes(image.size)}
            </p>
            <Progress value={image.size > 0 ? Math.min(100, (bytes / image.size) * 100) : 0} aria-label="Download progress" />
          </div>
        )}
        <div>
          {image === undefined ? (
            <Button variant="outline" disabled={busy !== undefined} onClick={() => void look()}>
              {busy === 'look' && <LoaderCircleIcon className="animate-spin" />}
              Look for a new version
            </Button>
          ) : (
            <Button disabled={busy !== undefined} onClick={() => void get(image.name)}>
              {busy === 'get' ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
              {busy === 'get' ? 'Getting it…' : 'Get it'}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
