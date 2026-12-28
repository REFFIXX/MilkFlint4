// Smart Queue sets itself up: the router measures the line, and the page
// fills in the limits. The person looks at them and saves.
import { GaugeIcon } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { CardHeading, InfoRow } from '@/components/card-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatBitrate, formatNumber } from '@/lib/format';
import { errorMessage } from '@/lib/utils';
import { advice, getMeasured, type Measured, measureError, startMeasure, suggested } from './measure';

const POLL_MS = 1500;
/** a run takes about 25 seconds; after this it is not coming */
const GIVE_UP_MS = 75_000;

export function MeasureCard({ disabled, onUse }: { disabled: boolean; onUse: (down: string, up: string) => void }): ReactElement {
  const [running, setRunning] = useState(false);
  const [now, setNow] = useState<Measured>();
  const [failed, setFailed] = useState<string>();
  const [used, setUsed] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const measure = async (): Promise<void> => {
    setRunning(true);
    setFailed(undefined);
    setNow(undefined);
    setUsed(false);
    try {
      const before = (await getMeasured())?.at ?? 0;
      await startMeasure();
      const end = Date.now() + GIVE_UP_MS;
      for (;;) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        if (!alive.current) return;
        // the line is full: one lost answer is nothing
        const m = await getMeasured().catch(() => undefined);
        if (m !== undefined && m !== null && (m.at > before || m.phase === 'down' || m.phase === 'up')) {
          setNow(m);
          if (m.phase === 'failed') throw new Error(measureError(m.error));
          if (m.phase === 'done') return;
        }
        if (Date.now() > end) throw new Error('The router did not finish. Try again in a minute.');
      }
    } catch (err) {
      setFailed(errorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  const done = now?.phase === 'done' && now.down !== undefined && now.up !== undefined ? now : undefined;
  return (
    <Card>
      <CardHeading
        title="Measure my line"
        status="The router tests the line for about 25 seconds and suggests the limits. The test uses a lot of data: up to 1 GB for each 1 Gbit/s."
        action={
          <Button
            size="sm"
            variant={done === undefined ? 'default' : 'outline'}
            disabled={running || disabled}
            onClick={() => {
              void measure();
            }}
          >
            <GaugeIcon />
            {running ? 'Measuring…' : done === undefined ? 'Measure' : 'Measure again'}
          </Button>
        }
      />
      <CardContent aria-live="polite" className={!running && done === undefined && failed === undefined ? 'hidden' : undefined}>
        {running && (
          <p className="text-sm">
            {now?.phase === 'up' ? 'Filling the upload…' : 'Filling the download…'}{' '}
            <span className="text-muted-foreground">Smart Queue is off until the test ends. The internet is slow meanwhile.</span>
          </p>
        )}
        {failed !== undefined && <p className="text-sm text-destructive">{failed}</p>}
        {done?.down !== undefined && done.up !== undefined && (
          <div className="flex flex-col gap-3">
            <div>
              <InfoRow label="Download">
                {formatBitrate(done.down * 1000)}, limit {suggested(done.down)} Mbit/s
              </InfoRow>
              <InfoRow label="Upload">
                {formatBitrate(done.up * 1000)}, limit {suggested(done.up)} Mbit/s
              </InfoRow>
              {typeof done.idle_ms === 'number' && (
                <InfoRow label="Delay">
                  {formatNumber(done.idle_ms)} ms quiet,{' '}
                  {typeof done.down_ms === 'number' ? `${formatNumber(done.down_ms)} ms` : '—'} downloading,{' '}
                  {typeof done.up_ms === 'number' ? `${formatNumber(done.up_ms)} ms` : '—'} uploading
                </InfoRow>
              )}
            </div>
            <p className="text-sm">{advice(done)}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                disabled={disabled}
                onClick={() => {
                  onUse(suggested(done.down ?? 0), suggested(done.up ?? 0));
                  setUsed(true);
                }}
              >
                Turn on with these limits
              </Button>
              {used && <span className="text-sm text-muted-foreground">Filled in below. Save to turn it on.</span>}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
