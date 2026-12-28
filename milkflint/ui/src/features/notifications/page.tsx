import { BellRingIcon, CheckCircle2Icon, LoaderCircleIcon, SendIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert as AlertBox, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useLoad } from '@/hooks/use-load';
import { errorMessage } from '@/lib/utils';
import {
  getNotificationSettings,
  saveNotificationSettings,
  sendTestNotification,
  type Alert,
  type NotificationSettings,
} from './api';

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
  internet_down: true,
  firmware: true,
  attack: true,
  weekly: true,
  interface_down: false,
  public_address: false,
};

const EVENTS: readonly { alert: Alert; label: string; why: string; recommended: string }[] = [
  {
    alert: 'new_device',
    label: 'A new device connects',
    why: 'You get a message the first time the router sees a device, with its name, address and MAC. The router learns your devices during its first day and reports new ones after that. A phone with a private Wi-Fi address can count as new when the address changes.',
    recommended: 'On',
  },
  {
    alert: 'internet_down',
    label: 'The internet goes down',
    why: 'When the line is back, you get a message with how long it was down. With a second line or your own server at home, you also get one when it goes down.',
    recommended: 'On',
  },
  {
    alert: 'public_address',
    label: 'The public address changes',
    why: 'When your provider gives a line another IPv4 address, also after an outage or a restart. The message has the new address and the old one. Useful with a VPN or a server at home. This does not work if the router is behind another router, or if your provider shares one address among many homes.',
    recommended: 'On, if you reach your home from outside',
  },
  {
    alert: 'attack',
    label: 'An attack is blocked',
    why: 'When banIP blocks an address that repeatedly tried to sign in or break in. The router checks every half hour and sends one message for all of them. Addresses on the blocklists are only counted in the Weekly Report.',
    recommended: 'On, with banIP on',
  },
  {
    alert: 'firmware',
    label: 'New MilkFlint firmware is out',
    why: 'The router asks GitHub once a day for the newest version. It installs nothing by itself.',
    recommended: 'On',
  },
  {
    alert: 'weekly',
    label: 'The weekly report',
    why: 'Every Monday: data used, outages, blocked threats, new devices, and the weakest Wi-Fi. It needs Weekly Report on.',
    recommended: 'On',
  },
  {
    alert: 'interface_down',
    label: 'A network interface goes down',
    why: 'Every interface, also VPNs and guest networks, and also when a save restarts one. Useful while you look for a fault.',
    recommended: 'Off',
  },
];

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
        internet_down: form.internet_down,
        firmware: form.firmware,
        attack: form.attack,
        weekly: form.weekly,
        interface_down: form.interface_down,
        public_address: form.public_address,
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
              'Sends alerts to your ntfy topic. Send test also works while this is off.',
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
            {...explain('The address of your ntfy server, without the topic.', ['milkflint.notifications.server'], {
              recommended: 'https://ntfy.sh or your self-hosted HTTPS URL',
            })}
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
              'Choose a name that is hard to guess. Anyone who knows the name of a public ntfy topic can subscribe to its messages.',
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
                : 'Not needed for public topics. Many private servers require one.'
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
              hint="For a topic that is now public, or a token you revoked."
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
        <CardHeading title="Events" status="Choose what to hear about. A message can have a device’s name and address in it." />
        <CardContent className="flex flex-col gap-5 pt-4">
          {EVENTS.map((event) => (
            <Field
              key={event.alert}
              id={`notifications-${event.alert}`}
              label={event.label}
              {...explain(event.why, [`milkflint.notifications.${event.alert}`], { recommended: event.recommended })}
            >
              <Switch
                id={`notifications-${event.alert}`}
                checked={form[event.alert]}
                onCheckedChange={(checked) => {
                  update(event.alert, checked);
                }}
              />
            </Field>
          ))}
          <Note tone="info" icon={<BellRingIcon />}>
            Send a test before you turn on events. Keep the token private, and use HTTPS whenever the server supports it.
          </Note>
          {result !== undefined &&
            (result.ok ? (
              <Note tone="success" icon={<CheckCircle2Icon />}>
                {result.text}
              </Note>
            ) : (
              <AlertBox variant="destructive" role="alert">
                <TriangleAlertIcon />
                <AlertTitle>Notification error</AlertTitle>
                <AlertDescription>{result.text}</AlertDescription>
              </AlertBox>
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
