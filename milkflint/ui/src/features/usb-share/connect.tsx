// How a device opens a share: its addresses, and the accounts to sign in with.
import { type ReactElement, type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Facts, LinkButton } from './parts';
import type { SavedShare } from './schema';

/** The new passwords, by account. They are only in the memory of the page, and never come from the router. */
export type Passwords = Readonly<Partial<Record<string, string>>>;

export function Connect({
  share,
  host,
  passwords,
  onCard = false,
}: {
  share: SavedShare;
  host: string;
  passwords: Passwords;
  /** On a card and not in a dialog. The boxes then need another color. */
  onCard?: boolean;
}): ReactElement {
  const accounts = share.people.map(({ name }) => <Account key={name} name={name} password={passwords[name]} onCard={onCard} />);
  if (share.type === 'tm') {
    const small = cn('text-muted-foreground', onCard ? 'text-sm/4' : 'text-sm/4.5');
    const address = `smb://${host}.local/${share.name}`;
    return (
      <>
        <p>On your Mac, connected to your home network:</p>
        <Steps
          steps={[
            <>
              Open <b>System Settings</b>, then General, then Time Machine.
            </>,
            <>
              Click <b>Add Backup Disk</b>, or the + button.
            </>,
            <>
              Choose <b>“{share.name}”</b> on “{host}”. Click <b>Set Up Disk</b>.
            </>,
            <>Sign in as a registered user.{accounts}</>,
            <>
              Turn on <b>Encrypt Backup</b> and choose a backup password. Keep it in a safe place. Without it, nobody can restore
              the backup.
            </>,
          ]}
        />
        <p className={small}>
          Disk not in the list? In Finder, choose Go, then Connect to Server. Enter <Code>{address}</Code>{' '}
          <Copy text={address} what="the address" /> Then try step 2 again.
        </p>
        {onCard && <p className="text-sm/4.5 text-muted-foreground">Before you trust this disk, restore one file from it.</p>}
      </>
    );
  }
  const can = share.guestWrite ? 'open and change' : 'open';
  return (
    <>
      <Addresses share={share} host={host} />
      {!share.show && <p>This share is not in the network list. Type the address.</p>}
      {share.access === 'accounts' && <p>Sign in with:</p>}
      {share.access === 'guests' && <p>No password is needed. Everyone on your home network can {can} the files.</p>}
      {share.access === 'both' && (
        <p>
          Everyone on your home network can {can} the files without a password.{' '}
          {share.guestWrite ? 'You can also' : 'To change files,'} sign in:
        </p>
      )}
      {share.access !== 'guests' && accounts}
    </>
  );
}

/** How a TV plays a media library. MilkFlint is the name of the router in MiniDLNA (usb-media.uc). */
export function ConnectTv({ onAlso }: { /** Not possible without the disk. */ onAlso: (() => void) | undefined }): ReactElement {
  return (
    <>
      <p>
        On the TV or player, open the media app and choose <b>“MilkFlint”</b>. No password is needed.
      </p>
      <p>To add or change files from a computer, also share this folder as a Shared folder.</p>
      <Button variant="outline" className="w-fit" disabled={onAlso === undefined} onClick={onAlso}>
        Also share it as a Shared folder…
      </Button>
    </>
  );
}

export function Addresses({ share, host }: { share: SavedShare; host: string }): ReactElement {
  const mac = `smb://${host}.local/${share.name}`;
  const windows = `\\\\${host}\\${share.name}`;
  return (
    <Facts
      rows={[
        [
          'Home network',
          <>
            <p>
              Mac, phone: <Code>{mac}</Code> <Copy text={mac} what="the Mac address" />
            </p>
            <p>
              Windows: <Code>{windows}</Code> <Copy text={windows} what="the Windows address" />
            </p>
          </>,
        ],
      ]}
    />
  );
}

function Steps({ steps }: { steps: readonly ReactNode[] }): ReactElement {
  return (
    <ol className="grid gap-3">
      {steps.map((step, i) => (
        // The steps never change their order.
        <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)] gap-2.5">
          <span
            aria-hidden
            className="grid size-6.5 place-items-center rounded-full bg-primary-subtle text-sm font-semibold text-primary-subtle-foreground"
          >
            {i + 1}
          </span>
          <div>{step}</div>
        </li>
      ))}
    </ol>
  );
}

function Account({ name, password, onCard }: { name: string; password: string | undefined; onCard: boolean }): ReactElement {
  const [shown, setShown] = useState(false);
  return (
    <div className={cn('mt-2 grid gap-2 rounded-lg px-3.5 py-2.5', onCard ? 'bg-card' : 'bg-muted')}>
      <div className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2.5">
        <span>
          Name <Code>{name}</Code>
        </span>
        <Copy text={name} what="the name" />
      </div>
      {password === undefined ? (
        <div className="text-sm/4 text-muted-foreground">Use the password of this account.</div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2.5">
          <span>
            Password <Code>{shown ? password : '••••••••'}</Code>
          </span>
          <span className="flex flex-wrap items-center gap-x-3.5">
            <LinkButton
              aria-label="Show or hide the password"
              onClick={() => {
                setShown(!shown);
              }}
            >
              {shown ? 'Hide' : 'Show'}
            </LinkButton>
            <Copy text={password} what="the password" />
          </span>
        </div>
      )}
    </div>
  );
}

function Code({ children }: { children: ReactNode }): ReactElement {
  return <code className="font-mono text-xs/4.5 [overflow-wrap:anywhere]">{children}</code>;
}

function Copy({ text, what }: { text: string; what: string }): ReactElement {
  const [done, setDone] = useState<string>();
  return (
    <LinkButton
      aria-label={`Copy ${what}`}
      onClick={(event) => {
        void copyText(text, event.currentTarget).then((copied) => {
          setDone(copied ? 'Copied' : 'Not copied');
          window.setTimeout(() => {
            setDone(undefined);
          }, 1500);
        });
      }}
    >
      {done ?? 'Copy'}
    </LinkButton>
  );
}

async function copyText(text: string, button: HTMLElement): Promise<boolean> {
  if (window.isSecureContext && 'clipboard' in navigator)
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
  // The page of the router is plain http, which has no clipboard. The field must be beside the
  // button, because an open dialog does not let the focus go out.
  const field = document.createElement('textarea');
  field.value = text;
  button.after(field);
  field.select();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the one way to copy on a plain-http page
  const copied = document.execCommand('copy');
  field.remove();
  button.focus();
  return copied;
}
