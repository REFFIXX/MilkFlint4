// The iPerf3 server: measures the speed between a device at home and the router, without the
// internet. It is not in the image. The card installs it with the package plugin.
import { type ReactElement, useState } from 'react';
import { z } from 'zod';
import { CardHeading } from '@/components/card-heading';
import { LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useLoad } from '@/hooks/use-load';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';

const statusSchema = z.object({ installed: z.boolean(), running: z.boolean(), error: z.string().optional() });
const packageReply = z.object({ ok: z.boolean(), output: z.string() });

const load = (): Promise<z.output<typeof statusSchema>> => call('milkflint.diagnostics', 'iperf', {}, statusSchema);

async function install(): Promise<void> {
  const updated = await call('milkflint.packages', 'update', {}, packageReply);
  const r = updated.ok ? await call('milkflint.packages', 'install', { name: 'iperf3' }, packageReply) : updated;
  if (!r.ok) throw new Error(r.output === '' ? 'The router could not install iPerf3.' : r.output);
}

async function turn(enabled: boolean): Promise<void> {
  const r = await call('milkflint.diagnostics', 'iperf_set', { enabled }, statusSchema);
  if (r.error !== undefined) throw new Error(r.error);
}

export function IperfCard(): ReactElement {
  const { data, error, reload } = useLoad(load);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const run = async (job: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setFailed(undefined);
    try {
      await job();
    } catch (err) {
      setFailed(errorMessage(err));
    } finally {
      setBusy(false);
      reload();
    }
  };
  const host = window.location.hostname;
  return (
    <Card>
      <CardHeading
        title="iPerf3 server"
        description="Measures the speed between a device at home and the router. It does not use the internet."
        action={data?.running === true ? <Badge variant="success">On</Badge> : undefined}
      />
      <CardContent className="flex flex-col gap-4">
        {error !== undefined && <LoadError error={error} retry={reload} />}
        {failed !== undefined && (
          <Alert variant="destructive">
            <AlertTitle>That did not work</AlertTitle>
            <AlertDescription className="whitespace-pre-wrap">{failed}</AlertDescription>
          </Alert>
        )}
        {data?.running === true && (
          <div className="flex flex-col gap-2 text-sm">
            <p>Install iPerf3 on a computer or phone at home, and run:</p>
            <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">
              {`iperf3 -c ${host}        # to the router\niperf3 -c ${host} -R     # from the router`}
            </pre>
            <p className="text-muted-foreground">
              On a very fast connection, this can show the limit of the router’s processor and not of your cable or Wi-Fi.
            </p>
          </div>
        )}
        {data !== undefined && (
          <div className="flex flex-wrap items-center gap-3">
            {data.installed || data.running ? (
              <Button
                variant={data.running ? 'outline' : 'default'}
                disabled={busy}
                onClick={() => void run(() => turn(!data.running))}
              >
                {data.running ? 'Turn off' : 'Turn on'}
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => void run(install)}>
                {busy ? 'Installing…' : 'Install iPerf3'}
              </Button>
            )}
            <p className="text-sm text-muted-foreground">
              {data.installed
                ? 'It is off after a restart. The internet and your guests cannot reach it.'
                : 'Needs the internet. A firmware upgrade removes it, so install it again after one.'}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
