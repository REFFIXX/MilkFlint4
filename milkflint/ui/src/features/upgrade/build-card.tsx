// "The newest OpenWrt, with your packages": MilkUI only. See ./build.ts.
import { CheckCircle2Icon, LoaderCircleIcon, PackageIcon, SparklesIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { Board } from '@/lib/api/system';
import { formatBytes } from '@/lib/format';
import { OPENWRT_IMAGES } from '@/lib/product';
import { errorMessage } from '@/lib/utils';
import { buildImage, type BuildInfo, type Check, checkForNew, fetchImage, getBuildInfo } from './build';

type Work = { kind: 'none' } | { kind: 'checking' } | { kind: 'working'; text: string } | { kind: 'failed'; message: string };

export function BuildCard({
  board,
  onImage,
}: {
  board: Board;
  /** The image is on the router and its checksum is right: the page goes on as with an uploaded one. */
  onImage: (name: string) => void;
}): ReactElement {
  const [work, setWork] = useState<Work>({ kind: 'none' });
  const [found, setFound] = useState<{ info: BuildInfo; check: Check }>();
  const stop = useRef<AbortController>(undefined);
  useEffect(
    () => () => {
      stop.current?.abort();
    },
    [],
  );

  const check = async (): Promise<void> => {
    setWork({ kind: 'checking' });
    try {
      const info = await getBuildInfo();
      setFound({ info, check: await checkForNew(info, board) });
      setWork({ kind: 'none' });
    } catch (err) {
      setWork({ kind: 'failed', message: errorMessage(err) });
    }
  };

  const make = async (): Promise<void> => {
    if (found?.check.kind !== 'offer') return;
    const control = new AbortController();
    stop.current = control;
    const say = (text: string): void => {
      setWork({ kind: 'working', text });
    };
    try {
      const image = await buildImage(found.info, found.check.offer, board.rootfs_type ?? 'squashfs', say, control.signal);
      say('The router is downloading the image…');
      await fetchImage(
        image,
        (bytes) => {
          say(`The router is downloading the image: ${formatBytes(bytes)}…`);
        },
        control.signal,
      );
      setWork({ kind: 'none' });
      onImage(image.name);
    } catch (err) {
      setWork(control.signal.aborted ? { kind: 'none' } : { kind: 'failed', message: errorMessage(err) });
    }
  };

  const busy = work.kind === 'checking' || work.kind === 'working';
  const result = found?.check;
  const offer = result?.kind === 'offer' ? result.offer : undefined;
  return (
    <Card>
      <CardHeading
        title="New OpenWrt, with your packages"
        description="OpenWrt’s build service makes an image for this router with the packages you have now. Your settings stay, and MilkFlint4 comes back by itself."
      />
      <CardContent className="flex flex-col gap-4">
        {offer !== undefined && (
          <>
            <Note tone="info" icon={<SparklesIcon />} title={`OpenWrt ${offer.version} is out`}>
              This router runs {board.release?.version}.{' '}
              <a
                href={`https://openwrt.org/releases/${offer.version.split('.').slice(0, 2).join('.')}/notes-${offer.version}`}
                target="_blank"
                rel="noreferrer"
                className="font-medium link"
              >
                What is new
              </a>
            </Note>
            <details className="rounded-lg border px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">
                <PackageIcon className="mr-2 inline size-4 text-muted-foreground" aria-hidden />
                {offer.plan.packages.length} packages go into it
              </summary>
              <p className="mt-2 max-h-48 overflow-auto font-mono text-xs leading-relaxed text-muted-foreground">
                {offer.plan.packages.join(' ')}
              </p>
            </details>
            {offer.plan.missing.length > 0 && (
              <Note tone="warning" icon={<TriangleAlertIcon />} title="OpenWrt does not have these packages">
                <span className="font-mono">{offer.plan.missing.join(', ')}</span>. They are not in the image. Before the install,
                this page shows which of them the router can’t put back by itself.
              </Note>
            )}
          </>
        )}
        {result?.kind === 'newest' && (
          <Note tone="success" icon={<CheckCircle2Icon />} title="You have the newest OpenWrt">
            {result.version} is the latest release.
          </Note>
        )}
        {result?.kind === 'other' && (
          <Note tone="info" icon={<TriangleAlertIcon />} title="Not a finished release of OpenWrt">
            This works only from one OpenWrt release to the next. This router runs{' '}
            {result.version === '' ? 'something else' : result.version}, so upload an image below.
          </Note>
        )}
        {result?.kind === 'unknown' && (
          <Note
            tone="warning"
            icon={<TriangleAlertIcon />}
            title={`OpenWrt ${result.version} is out, but not found for this model`}
          >
            Look for your model in the{' '}
            <a href={OPENWRT_IMAGES} target="_blank" rel="noreferrer" className="font-medium link">
              OpenWrt firmware selector
            </a>
            .
          </Note>
        )}
        {work.kind === 'failed' && (
          <Note tone="destructive" icon={<TriangleAlertIcon />} title="That did not work">
            {work.message}
          </Note>
        )}
        {work.kind === 'working' && (
          <div role="status" className="flex items-center gap-3 rounded-lg border px-4 py-3 text-sm">
            <LoaderCircleIcon className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
            <span className="min-w-0 flex-1">{work.text}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                stop.current?.abort();
              }}
            >
              Stop
            </Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {offer !== undefined ? (
            <Button disabled={busy} onClick={() => void make()}>
              Build and download
            </Button>
          ) : (
            <Button variant="outline" disabled={busy} onClick={() => void check()}>
              {work.kind === 'checking' && <LoaderCircleIcon className="animate-spin" />}
              Look for a new version
            </Button>
          )}
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {offer !== undefined
              ? 'You see the image and confirm before anything is installed.'
              : 'This asks sysupgrade.openwrt.org only when you press the button. A build sends your model and the names of your packages.'}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
