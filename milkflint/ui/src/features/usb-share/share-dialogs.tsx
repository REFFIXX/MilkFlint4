// The dialogs of one share or one account.
import { type ReactElement, type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Addresses, ConnectTv } from './connect';
import {
  type Mistakes,
  type SaveRequest,
  type ShareDraft,
  TYPES,
  draftErrors,
  draftOf,
  hasPeople,
  isSame,
  refusal,
  saveRequest,
} from './draft';
import { FolderField } from './folder-field';
import { folderError } from './folders';
import { type SharePlace, folderOf, listed, shareState, usersOf } from './model';
import { Actions, CardDialog, Facts, LinkButton, Mistake, Note, TechnicalDetails, TextField } from './parts';
import { AccessQuestion, GuestQuestion, PeopleFields, ShowQuestion } from './people-fields';
import type { SavedShare, UsbDisk, UsbStatus } from './schema';
import { useFirstMistake } from './use-first-mistake';
import { useFolders } from './use-folders';

const OTHERS_STOP = 'Other shares on this router disconnect for a few seconds.';

function Buttons({
  cancel = 'Cancel',
  onClose,
  left,
  children,
}: {
  cancel?: string;
  onClose: () => void;
  left?: ReactNode;
  children: ReactNode;
}): ReactElement {
  return (
    <Actions>
      {left !== undefined && <span className="mr-auto flex items-center">{left}</span>}
      <Button type="button" variant="outline" onClick={onClose}>
        {cancel}
      </Button>
      {children}
    </Actions>
  );
}

export function PauseDialog({
  share,
  others,
  onPause,
  onClose,
}: {
  share: SavedShare;
  /** Samba stops, and another share uses it. */
  others: boolean;
  onPause: () => void;
  onClose: () => void;
}): ReactElement {
  return (
    <CardDialog open step={0} onClose={onClose} title={`Pause “${share.name}”?`}>
      <p>
        {share.type === 'media'
          ? 'TVs and players cannot play it until you resume. The settings and files stay.'
          : 'Devices cannot open it until you resume. The settings, accounts and files stay.'}
      </p>
      {others && <p>{OTHERS_STOP}</p>}
      <Buttons onClose={onClose}>
        <Button className="border border-transparent" onClick={onPause}>
          Pause
        </Button>
      </Buttons>
    </CardDialog>
  );
}

export function ResumeDialog({
  share,
  onResume,
  onClose,
}: {
  share: SavedShare;
  onResume: () => void;
  onClose: () => void;
}): ReactElement {
  return (
    <CardDialog open step={0} onClose={onClose} title={`Resume “${share.name}”?`}>
      <p>Other shares disconnect for a few seconds.</p>
      <Buttons onClose={onClose}>
        <Button className="border border-transparent" onClick={onResume}>
          Resume
        </Button>
      </Buttons>
    </CardDialog>
  );
}

export function DeleteDialog({
  share,
  disk,
  shares,
  others,
  onPauseInstead,
  onDelete,
  onClose,
}: {
  share: SavedShare;
  /** undefined for a share that is on no disk. */
  disk: SharePlace | undefined;
  shares: readonly SavedShare[];
  others: boolean;
  onPauseInstead: () => void;
  onDelete: (accounts: string[]) => void;
  onClose: () => void;
}): ReactElement {
  const [remove, setRemove] = useState<readonly string[]>([]);
  const folder = disk === undefined ? share.path : folderOf(share, disk.folder);
  const only = share.people.map((person) => person.name).filter((name) => usersOf(shares, name).length === 1);
  const canPause = disk !== undefined && share.paused === 0;
  return (
    <CardDialog open step={0} onClose={onClose} title={`Delete the share “${share.name}”?`}>
      <p>
        The router forgets this share:{' '}
        {share.type === 'media' ? 'its folder and its settings' : 'its name, its folder and who has access'}.
      </p>
      <p className="break-words">
        <b>The files stay on the disk</b>, {folder === '' ? `the ${disk?.name ?? ''}` : `in the folder ${folder}`}.
      </p>
      {share.type === 'tm' && <p>The Mac cannot back up here any more. The old backup stays on the disk.</p>}
      {others && <p>{OTHERS_STOP}</p>}
      {canPause && <p>Do you need a break only? Pause keeps the settings.</p>}
      {only.map((name) => (
        <label key={name} className="flex cursor-pointer items-start gap-2.5 py-1.5">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-primary"
            checked={remove.includes(name)}
            onChange={(event) => {
              setRemove(event.target.checked ? [...remove, name] : remove.filter((other) => other !== name));
            }}
          />
          <span>
            Also remove the account <b>{name}</b>. No other share uses it.
          </span>
        </label>
      ))}
      <Buttons onClose={onClose}>
        {canPause && (
          <Button variant="outline" onClick={onPauseInstead}>
            Pause instead
          </Button>
        )}
        <Button
          variant="destructive"
          className="border border-transparent"
          onClick={() => {
            onDelete([...remove]);
          }}
        >
          Delete share
        </Button>
      </Buttons>
    </CardDialog>
  );
}

export function DetailsDialog({
  share,
  disk,
  host,
  onEdit,
  onAlso,
  onClose,
}: {
  share: SavedShare;
  disk: SharePlace;
  host: string;
  onEdit: () => void;
  /** Add a shared folder for the folder of this media library. */
  onAlso: (() => void) | undefined;
  onClose: () => void;
}): ReactElement {
  const state = shareState(share, disk);
  const folder = folderOf(share, disk.folder);
  const isMedia = share.type === 'media';
  const level = (write: boolean): string => (write ? 'can change files' : 'can only read');
  const who = [
    ...share.people.map(({ name, write }) => `${name} ${share.type === 'tm' ? '(backups)' : level(write)}`),
    ...(share.access === 'accounts' ? [] : [`guests ${level(share.guestWrite)}`]),
  ];
  return (
    <CardDialog
      open
      step={0}
      onClose={onClose}
      title={
        <>
          {share.name}{' '}
          <Badge
            variant={state.tone}
            className={state.tone === 'secondary' ? 'before:size-1.5 before:rounded-full before:bg-current' : ''}
          >
            {state.badge}
          </Badge>
        </>
      }
    >
      <Facts
        rows={[
          ['Type', TYPES[share.type].title],
          ['Disk', `${disk.name}, ${folder === '' ? 'the whole disk' : `folder ${folder}`}`],
          isMedia ? ['Password', 'Not needed. Nobody can change the files.'] : ['People', who.join(' · ')],
          ...(isMedia || share.type === 'tm'
            ? []
            : [['Network list', share.show ? 'Shows this share' : 'Does not show this share'] as const]),
        ]}
      />
      {isMedia ? <ConnectTv onAlso={onAlso} /> : <Addresses share={share} host={host} />}
      <TechnicalDetails
        lines={[
          `Folder on the router: ${share.path}`,
          `Settings (UCI): ${isMedia ? 'milkflint' : 'samba4'}.${share.section ?? ''}`,
          ...(isMedia ? ['Media server: MiniDLNA (DLNA). There is no Samba share for this folder.'] : []),
        ]}
      />
      <Actions>
        {!isMedia && (
          <Button variant="outline" onClick={onEdit}>
            Edit
          </Button>
        )}
        <Button className="border border-transparent" onClick={onClose}>
          Close
        </Button>
      </Actions>
    </CardDialog>
  );
}

export function AccountDialog({
  account,
  shares,
  onRemove,
  onClose,
}: {
  account: string;
  shares: readonly SavedShare[];
  onRemove: () => void;
  onClose: () => void;
}): ReactElement {
  const used = usersOf(shares, account).map((share) => share.name);
  if (used.length > 0)
    return (
      <CardDialog open step={0} onClose={onClose} title={`${account} is in use`}>
        <p>
          {account} is used by {listed(used)}. Take {account} off {used.length > 1 ? 'these shares' : 'this share'} first.
        </p>
        <Actions>
          <Button className="border border-transparent" onClick={onClose}>
            Close
          </Button>
        </Actions>
      </CardDialog>
    );
  return (
    <CardDialog open step={0} onClose={onClose} title={`Remove the account ${account}?`}>
      <p>Its files stay on the disk.</p>
      <Buttons onClose={onClose}>
        <Button variant="destructive" className="border border-transparent" onClick={onRemove}>
          Remove
        </Button>
      </Buttons>
    </CardDialog>
  );
}

export function EditDialog({
  share,
  disk,
  place,
  status,
  onSame,
  onSave,
  onDelete,
  onClose,
}: {
  share: SavedShare;
  /** Its disk, if it is connected. */
  disk: UsbDisk | undefined;
  place: SharePlace;
  status: UsbStatus;
  /** The person saves without a change. */
  onSame: () => void;
  /** Answers with why the router refused, or ''. While it runs, the dialog is closed and keeps its choices. */
  onSave: (request: SaveRequest) => Promise<string>;
  onDelete: () => void;
  onClose: () => void;
}): ReactElement {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const folders = useFolders(disk ?? { name: '', id: '' });
  /** The folder is gone, so the share needs one. */
  const [needsFolder] = useState(share.missing);
  const [choices, setChoices] = useState<ShareDraft>(() => draftOf(share));
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<Mistakes>({});
  const [saving, setSaving] = useState(false);
  const showMistake = useFirstMistake(form);

  const start = useEffectEvent(() => {
    if (needsFolder) folders.read(share.type);
  });
  useEffect(() => {
    start();
  }, []);

  const draft: ShareDraft = { ...choices, folder: needsFolder ? folders.choice : undefined };
  const isTm = share.type === 'tm';
  const folder = folderOf(share, place.folder);
  const mistakes = (): Mistakes => {
    const wrong = needsFolder ? folderError(folders.choice) : '';
    return { ...draftErrors(draft, status), ...(wrong === '' ? {} : { folder: wrong }) };
  };
  const errors: Mistakes = { ...(tried ? mistakes() : {}), ...refused };
  const forget = (): void => {
    setTried(false);
    setRefused({});
  };
  const change = (more: Partial<ShareDraft>): void => {
    setChoices((now) => ({ ...now, ...more }));
    setRefused({});
    // A new person has no name yet, and that is no mistake.
    if (more.people !== undefined && more.people.length > draft.people.length) setTried(false);
  };
  const save = async (): Promise<void> => {
    if (Object.keys(mistakes()).length > 0) {
      setTried(true);
      showMistake();
      return;
    }
    if (isSame(draft, share)) {
      onSame();
      return;
    }
    setSaving(true);
    const error = await onSave(saveRequest(draft, disk ?? { name: '', id: '' }));
    setSaving(false);
    if (error === '') return;
    setTried(false);
    setRefused(refusal(error, draft));
    showMistake();
  };

  return (
    <CardDialog open={!saving} step={0} onClose={onClose} title={`Edit “${share.name}”`} keepFocus={saving}>
      <form
        ref={form}
        noValidate
        className="grid min-w-0 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <TextField
          id={`${id}-name`}
          label="Name on the network"
          hint=""
          error={errors.name}
          value={draft.name}
          onValue={(name) => {
            change({ name });
          }}
        />
        {draft.name !== share.name && (
          <Note tone="warning">
            {isTm ? (
              <p>
                <b>The Mac loses its backup disk.</b> After you save, add the disk again on the Mac, in System Settings &gt;
                General &gt; Time Machine.
              </p>
            ) : (
              <p>
                Saved connections to “{share.name}” stop working. Devices must connect again with the new name. The folder on the
                disk keeps its name.
              </p>
            )}
          </Note>
        )}
        <div className="border-t pt-3.5">
          {needsFolder ? (
            <div className="grid gap-3.5">
              <p className="break-words">The folder {folder} is not on the disk. Choose the folder again.</p>
              <FolderField
                disk={{ name: place.name, root: place.folder }}
                type={share.type}
                folders={{
                  ...folders,
                  choose: (level, value) => {
                    forget();
                    folders.choose(level, value);
                  },
                  change: (more) => {
                    forget();
                    folders.change(more);
                  },
                }}
                shares={status.shares.filter((other) => disk?.shares.includes(other.section ?? '') === true)}
                section={share.section ?? ''}
                connected={disk !== undefined}
                error={errors.folder}
              />
            </div>
          ) : (
            <>
              <p className="break-words">
                Folder: <b>{folder === '' ? `The whole disk, ${place.name}` : `${folder}, on ${place.name}`}</b>
              </p>
              <p className="text-sm/4.5 text-muted-foreground">To share another folder, add a new share.</p>
            </>
          )}
        </div>
        {!isTm && (
          <div className="grid gap-2.5 border-t pt-3.5">
            <p className="font-medium">Who can open it?</p>
            <AccessQuestion draft={draft} onChange={change} />
          </div>
        )}
        {hasPeople(draft) && (
          <fieldset className="grid min-w-0 gap-3 border-t pt-3.5">
            <legend className="float-left font-medium">{isTm ? 'Who can back up here?' : 'What can each person do?'}</legend>
            <PeopleFields
              draft={draft}
              present={share}
              accounts={(status.accounts ?? []).map((account) => account.name)}
              shares={status.shares}
              errors={errors}
              onChange={change}
            />
          </fieldset>
        )}
        {!isTm && draft.access !== 'accounts' && <GuestQuestion draft={draft} onChange={change} />}
        {!isTm && <ShowQuestion draft={draft} onChange={change} />}
        {share.paused !== 0 ? (
          <p className="text-sm/4.5 text-muted-foreground">The share is paused. The changes apply after you resume.</p>
        ) : (
          place.plugged && (
            <p className="text-sm/4.5 text-muted-foreground">When you save, connected devices disconnect for a few seconds.</p>
          )
        )}
        {errors.other !== undefined && <Mistake>{errors.other}</Mistake>}
        <Buttons
          onClose={onClose}
          left={
            <LinkButton className="min-h-9" onClick={onDelete}>
              Delete share…
            </LinkButton>
          }
        >
          <Button type="submit" className="border border-transparent">
            Save
          </Button>
        </Buttons>
      </form>
    </CardDialog>
  );
}
