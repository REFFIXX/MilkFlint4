// Opt-in native LuCI. Off by default: /cgi-bin/luci redirects back here.
// On, uhttpd's ucode_prefix serves LuCI for third-party apps.
import { ExternalLinkIcon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { useLoad } from '@/hooks/use-load';
import { call } from '@/lib/ubus';

const statusSchema = z.object({
  enabled: z.boolean(),
  prefix: z.boolean().optional(),
});

type LuciStatus = z.output<typeof statusSchema>;

function loadStatus(): Promise<LuciStatus> {
  return call('milkflint.luci', 'status', {}, statusSchema);
}

export function LuciAccessPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadStatus);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();

  const toggle = useCallback(
    async (on: boolean): Promise<void> => {
      setBusy(true);
      setFailed(undefined);
      try {
        await call('milkflint.luci', on ? 'enable' : 'disable', {}, statusSchema);
        reload();
      } catch (err) {
        setFailed(err instanceof Error ? err.message : 'LuCI access could not be changed.');
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  const on = data?.enabled === true;

  return (
    <>
      <PageHeader title="LuCI access" description="Full native LuCI, for third-party packages. Off until you turn it on." />
      <div className="flex flex-col gap-4">
        {failed !== undefined && <ApplyStatus state={{ phase: 'failed', message: failed }} />}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading && data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4">
                <Field
                  id="luci-access"
                  label="LuCI access"
                  {...explain(
                    'While this is off, /cgi-bin/luci/ comes back to MilkFlint4. Turn it on only for third-party LuCI apps such as Adblock Lean Plus, QoS-Ex and Darkmoon. The web server restarts. Keep core router and Wi-Fi settings in MilkFlint4 so the two interfaces do not overwrite each other.',
                    ['milkflint.luci.access', 'uhttpd.main.ucode_prefix'],
                  )}
                >
                  <Switch
                    id="luci-access"
                    checked={on}
                    disabled={busy || data === undefined}
                    onCheckedChange={(v) => {
                      void toggle(v);
                    }}
                  />
                </Field>
                {on && (
                  <Button variant="outline" className="w-fit" asChild>
                    <a href="/cgi-bin/luci/" target="_blank" rel="noreferrer">
                      <ExternalLinkIcon />
                      Open LuCI /cgi-bin/luci/
                    </a>
                  </Button>
                )}
              </CardContent>
            </Card>
            <Alert>
              <AlertTitle>Use LuCI for extra packages, not the core router</AlertTitle>
              <AlertDescription>
                LuCI is for third-party apps such as Adblock Lean Plus, QoS-Ex and Darkmoon. Keep core router and Wi-Fi settings
                in MilkFlint4 so the two interfaces do not overwrite each other.
              </AlertDescription>
            </Alert>
          </>
        )}
      </div>
    </>
  );
}
