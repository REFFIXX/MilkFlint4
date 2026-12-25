import { BellRingIcon, CheckCircle2Icon, LoaderCircleIcon, SendIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useLoad } from '@/hooks/use-load';
import { errorMessage } from '@/lib/utils';
import { getNotificationSettings, saveNotificationSettings, sendTestNotification, type NotificationSettings } from './api';

interface Form extends Omit<NotificationSettings, 'token_set'> {
  token: string;
  token_set: boolean;
  clear_token: boolean;
}

const empty: Form = {
  enabled: false,
  server: 'https://ntfy.sh',
  topic: '',
  token: '',
  token_set: false,
  clear_token: false,
  new_device: true,
  interface_down: true,
};

function fromSettings(settings: NotificationSettings): Form {
  return { ...settings, token: '', clear_token: false };
}

export function NotificationsPage(): ReactElement {
  const loadedSettings = useLoad(getNotificationSettings);
  const [edit, setEdit] = useState<Form>();
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string }>();

  const saved = loadedSettings.data !== undefined ? fromSettings(loadedSettings.data) : empty;
  const form = edit ?? saved;
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(saved);
  const serverOk = /^https?:\/\/[^/\s]+/i.test(form.server.trim());
  const topicOk = /^[A-Za-z0-9_-]{1,128}$/.test(form.topic.trim());
  const canTest = serverOk && topicOk;
  const invalid = form.enabled && (!serverOk || !topicOk);

  const update = <K extends keyof Form>(key: K, value: Form[K]): void => {
    setEdit((current) => ({
      ...(current ?? (loadedSettings.data !== undefined ? fromSettings(loadedSettings.data) : empty)),
      [key]: value,
    }));
    setResult(undefined);
  };

  const save = async (): Promise<void> => {
    setSaving(true);
    setResult(undefined);
    try {
      const replaceToken = form.token.trim() !== '' || form.clear_token;
      await saveNotificationSettings({
        enabled: form.enabled,
        server: form.server.trim(),
        topic: form.topic.trim(),
        token: form.clear_token ? '' : form.token.trim(),
        token_set: replaceToken,
        new_device: form.new_device,
        interface_down: form.interface_down,
      });
      setEdit(undefined);
      loadedSettings.reload();
      setResult({ ok: true, text: 'Notification settings saved.' });
    } catch (error) {
      setResult({ ok: false, text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const test = async (): Promise<void> => {
    setTesting(true);
    setResult(undefined);
    try {
      const replaceToken = form.token.trim() !== '' || form.clear_token;
      await sendTestNotification({
        server: form.server.trim(),
        topic: form.topic.trim(),
        token: form.clear_token ? '' : form.token.trim(),
        token_set: replaceToken,
      });
      setResult({ ok: true, text: 'Test notification sent.' });
    } catch (error) {
      setResult({ ok: false, text: errorMessage(error) });
    } finally {
      setTesting(false);
    }
  };

  if (loadedSettings.loading && loadedSettings.data === undefined) return <FormSkeleton />;
  if (loadedSettings.error !== undefined && loadedSettings.data === undefined)
    return <LoadError error={loadedSettings.error} retry={loadedSettings.reload} />;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Notifications"
        description="Send selected router events to an ntfy server you control or trust."
        actions={
          <Button
            variant="outline"
            disabled={testing || saving || !canTest}
            onClick={() => {
              void test();
            }}
          >
            {testing ? <LoaderCircleIcon className="animate-spin" /> : <SendIcon />}
            {testing ? 'Sending…' : 'Send test'}
          </Button>
        }
      />
      <Card>
        <CardHeading title="ntfy connection" status="Credentials stay on the router and are never returned to the browser." />
        <CardContent className="flex flex-col gap-5 pt-4">
          <Field
            id="notifications-enabled"
            label="Send event notifications"
            {...explain(
              'Sends router alerts to your ntfy topic when enabled. When off, no event messages are sent, though Send test still works.',
              ['milkflint.notifications.enabled'],
              { recommended: 'Off until Send test succeeds' },
            )}
          >
            <Switch
              id="notifications-enabled"
              checked={form.enabled}
              onCheckedChange={(checked) => {
                update('enabled', checked);
              }}
            />
          </Field>
          <Field
            id="notifications-server"
            label="ntfy server URL"
            {...explain(
              'Base URL of your ntfy server, without the topic path. Use https://ntfy.sh or your own self-hosted HTTPS server.',
              ['milkflint.notifications.server'],
              { recommended: 'https://ntfy.sh or your self-hosted HTTPS URL' },
            )}
            error={form.enabled && !serverOk ? 'Enter an address that starts with https:// or http://.' : undefined}
          >
            <Input
              id="notifications-server"
              value={form.server}
              autoComplete="url"
              placeholder="https://ntfy.sh"
              onChange={(event) => {
                update('server', event.target.value);
              }}
            />
          </Field>
          <Field
            id="notifications-topic"
            label="Topic"
            {...explain(
              'Choose a private, hard-to-guess topic name. Anyone who knows a public ntfy topic name can subscribe to its messages.',
              ['milkflint.notifications.topic'],
              { recommended: 'Random 16+ character string' },
            )}
            error={form.enabled && !topicOk ? 'Enter a topic: letters, digits, - and _ only.' : undefined}
          >
            <Input
              id="notifications-topic"
              value={form.topic}
              autoComplete="off"
              spellCheck={false}
              placeholder="my-private-router-topic"
              onChange={(event) => {
                update('topic', event.target.value);
              }}
            />
          </Field>
          <Field
            id="notifications-token"
            label="Access token"
            hint={
              form.token_set
                ? 'A token is saved. Leave this blank to keep it, or enter a new token to replace it.'
                : 'Optional for public topics; required by many private servers.'
            }
          >
            <Input
              id="notifications-token"
              type="password"
              value={form.token}
              autoComplete="new-password"
              placeholder={form.token_set ? 'Saved on router' : 'Optional bearer token'}
              onChange={(event) => {
                const value = event.target.value;
                setEdit((current) => ({
                  ...(current ?? saved),
                  token: value,
                  ...(value !== '' ? { clear_token: false } : {}),
                }));
                setResult(undefined);
              }}
            />
          </Field>
          {form.token_set && (
            <Field
              id="notifications-clear-token"
              label="Remove the saved token"
              hint="Use this if you changed to a public topic or revoked the token."
            >
              <Switch
                id="notifications-clear-token"
                checked={form.clear_token}
                onCheckedChange={(checked) => {
                  update('clear_token', checked);
                }}
              />
            </Field>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeading title="Events" status="Choose which events may include router or device details in a message." />
        <CardContent className="flex flex-col gap-5 pt-4">
          <Field
            id="notifications-new-device"
            label="A device gets a new DHCP lease"
            {...explain(
              'Alerts when a device connects for the first time. Sends its hostname, local IP, and MAC address; routine lease renewals are skipped.',
              ['milkflint.notifications.new_device'],
              { recommended: 'On for home security awareness' },
            )}
          >
            <Switch
              id="notifications-new-device"
              checked={form.new_device}
              onCheckedChange={(checked) => {
                update('new_device', checked);
              }}
            />
          </Field>
          <Field
            id="notifications-interface-down"
            label="A network interface goes down"
            {...explain(
              'Alerts when a WAN or LAN interface drops. Planned reloads and config applies can also briefly trigger this event.',
              ['milkflint.notifications.interface_down'],
              { recommended: 'On if troubleshooting line drops' },
            )}
          >
            <Switch
              id="notifications-interface-down"
              checked={form.interface_down}
              onCheckedChange={(checked) => {
                update('interface_down', checked);
              }}
            />
          </Field>
          <Note tone="info" icon={<BellRingIcon />}>
            Test delivery before enabling events. Keep the token private and use HTTPS whenever the server supports it.
          </Note>
          {result !== undefined &&
            (result.ok ? (
              <Note tone="success" icon={<CheckCircle2Icon />}>
                {result.text}
              </Note>
            ) : (
              <Alert variant="destructive" role="alert">
                <TriangleAlertIcon />
                <AlertTitle>Notification error</AlertTitle>
                <AlertDescription>{result.text}</AlertDescription>
              </Alert>
            ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={saving || testing || !dirty || invalid}
              onClick={() => {
                void save();
              }}
            >
              {saving && <LoaderCircleIcon className="animate-spin" />}
              {saving ? 'Saving…' : 'Save notifications'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
