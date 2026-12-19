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

export function MaxMindKey({ source }: { source: 'ipdeny' | 'maxmind' }): ReactElement {
  const geo = useLoad(() => loadLogStatus().catch(() => null));
  const status = geo.data === null ? undefined : geo.data;
  const reload = geo.reload;
  const [licenseKey, setLicenseKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (status?.update_state !== 'running') return;
    const timer = window.setInterval(() => {
      reload();
    }, 3000);
    return () => {
      window.clearInterval(timer);
    };
  }, [reload, status?.update_state]);

  return (
    <div className="flex flex-col gap-3">
      <Note tone="info" icon={<InfoIcon />} title="MaxMind license key">
        {source === 'maxmind'
          ? 'These lists come from your GeoLite2 country database. Save the license key you already use for geoip-shell and NPMplus, then download. Until that download finishes, no country rule is installed. MaxMind lists are inbound only.'
          : 'ipdeny needs no account, and it stays the default. Save a key here for when you switch to MaxMind.'}{' '}
        The same download fills Firewall Log’s country names. The key stays on the router and is not shown back. Leave the field
        empty and save to remove it.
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
          disabled={busy || status?.update_state === 'running'}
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
      {status?.zones === true && <p className="text-xs text-muted-foreground">Country lists from this download are ready.</p>}
      {(note !== '' || (status?.update_message ?? '') !== '') && (
        <p className="text-xs text-muted-foreground">{note !== '' ? note : status?.update_message}</p>
      )}
    </div>
  );
}
