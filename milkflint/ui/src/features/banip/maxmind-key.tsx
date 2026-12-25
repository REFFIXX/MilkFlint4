// The MaxMind license key lives with country blocking. The same download
// also fills the country database Firewall Log reads. The key is stored by
// milkflint.firewalllog and is never returned.
import { InfoIcon } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loadLogStatus, setMaxMindKey, updateGeo } from '@/features/firewall-log/api';
import { useLoad } from '@/hooks/use-load';

const BUSY_STATES = new Set(['running', 'downloading', 'validating', 'applying', 'queued', 'busy']);

function updateBusy(state: string | undefined): boolean {
  return state !== undefined && BUSY_STATES.has(state);
}

export function MaxMindKey({ source }: { source: 'ipdeny' | 'maxmind' }): ReactElement {
  const geo = useLoad(() => loadLogStatus().catch(() => null));
  const status = geo.data === null ? undefined : geo.data;
  const reload = geo.reload;
  const [licenseKey, setLicenseKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const downloading = updateBusy(status?.update_state);
  const finished =
    status?.update_state === 'complete' ||
    status?.update_state === 'done' ||
    status?.update_state === 'error' ||
    status?.update_state === 'failed';

  useEffect(() => {
    if (!downloading) return;
    const timer = window.setInterval(() => {
      reload();
    }, 3000);
    return () => {
      window.clearInterval(timer);
    };
  }, [reload, downloading]);

  const statusText =
    (downloading || finished) && (status?.update_message ?? '') !== ''
      ? (status?.update_message ?? '')
      : note !== ''
        ? note
        : (status?.update_message ?? '');

  return (
    <div className="flex flex-col gap-3">
      <Note tone="info" icon={<InfoIcon />} title="MaxMind license key">
        {source === 'maxmind'
          ? 'Uses your MaxMind GeoLite2 country database (inbound only). Save your license key and download to activate country rules.'
          : 'ipdeny needs no account and remains the default. Save a key here if you switch to MaxMind.'}{' '}
        Also populates Firewall log country names. Keys stay on the router and are never shown again; save an empty field to
        clear.
      </Note>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field id="banip-maxmind" label="MaxMind license key" className="min-w-0 flex-1">
          <Input
            id="banip-maxmind"
            type="password"
            autoComplete="off"
            value={licenseKey}
            placeholder={status?.has_key === true ? 'Saved. Enter a new key to replace it.' : 'License key'}
            onChange={(event) => {
              setLicenseKey(event.target.value);
            }}
          />
        </Field>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setNote('');
            void setMaxMindKey(licenseKey)
              .then((ok) => {
                if (!ok) {
                  setNote('That key was not saved. Use letters, digits, and underscores.');
                  return;
                }
                setLicenseKey('');
                setNote(licenseKey.trim() === '' ? 'The key was removed.' : 'The key is saved on the router.');
                geo.reload();
              })
              .catch(() => {
                setNote('The key could not be saved.');
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          Save key
        </Button>
      </div>
      <div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || downloading}
          onClick={() => {
            setBusy(true);
            setNote('');
            void updateGeo()
              .then(() => {
                setNote('The download has started.');
                geo.reload();
              })
              .catch(() => {
                setNote('The download could not be started.');
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          Download country data
        </Button>
      </div>
      {status?.zones === true && <p className="text-xs text-muted-foreground">Database ready.</p>}
      {statusText !== '' && <p className="text-xs text-muted-foreground">{statusText}</p>}
    </div>
  );
}
