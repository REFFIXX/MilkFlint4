// Format a disk: what goes away, what stays, and how the disk will be used.
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { call } from '@/lib/ubus';
import { DiskArt } from './art';
import { DISCONNECTED, refusalText } from './draft';
import { conditionOf, diskName, formatMistakes, gb, lastFour } from './model';
import { Actions, CardDialog, Facts, Mistake, Note, RadioCard, TechnicalDetails, TextField } from './parts';
import { type SavedShare, type UsbDisk, folderListSchema } from './schema';
import { useFirstMistake } from './use-first-mistake';

export interface FormatRequest extends Record<string, unknown> {
  dev: string;
  id: string;
  fs: 'ext4' | 'exfat';
  label: string;
  confirm: string;
}

const TITLES = {
  blank: (name: string) => `Format ${name}`,
  again: (name: string) => `Format ${name} again?`,
  erase: (name: string) => `Erase and format ${name}?`,
};

export function FormatDialog({
  disk,
  connected,
  shares,
  others,
  accounts,
  onFormat,
  onClose,
}: {
  /** The disk as it was when the dialog opened. */
  disk: UsbDisk;
  /** It is still there. */
  connected: boolean;
  /** The shares on this disk. */
  shares: readonly SavedShare[];
  /** The other disks that are connected. */
  others: readonly UsbDisk[];
  accounts: readonly string[];
  /** Answers with why the router refused, or ''. */
  onFormat: (request: FormatRequest) => Promise<string>;
  onClose: () => void;
}): ReactElement {
  const [fs, setFs] = useState<FormatRequest['fs']>('ext4');
  const [label, setLabel] = useState('DATA');
  const [sure, setSure] = useState(false);
  const [word, setWord] = useState('');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const showFirstMistake = useFirstMistake(form);

  const name = diskName(disk);
  const condition = conditionOf(disk);
  const erase = condition !== 'blank';
  const part = disk.parts.find((p) => p.name === disk.part);
  const mistakes = formatMistakes({ label, sure, word }, { word: erase, sure: erase && others.length > 0 });
  const shown = tried ? mistakes : {};
  /** Two disks can have the same name. */
  const otherName = (other: UsbDisk): string =>
    diskName(other) === name && other.serial !== '' ? `${name} with serial ${lastFour(other.serial)}` : diskName(other);

  const submit = async (): Promise<void> => {
    setTried(true);
    setRefused('');
    if (Object.keys(mistakes).length > 0) {
      showFirstMistake();
      return;
    }
    setSending(true);
    const error = await onFormat({ dev: disk.name, id: disk.id, fs, label, confirm: erase ? 'erase' : '' });
    // After a format that started, this dialog is gone.
    if (error === '') return;
    setSending(false);
    setRefused(refusalText(error));
  };

  const facts = [
    gb(disk.bytes),
    ...(disk.serial === '' ? [] : [`serial ends in ${lastFour(disk.serial)}`]),
    ...(disk.port === 0 ? [] : [`USB port ${disk.port}`]),
  ];
  const title = TITLES[!erase || condition === 'broken' ? 'blank' : part?.fstype === 'ext4' ? 'again' : 'erase'];
  return (
    <CardDialog
      open
      step={0}
      onClose={() => {
        if (!sending) onClose();
      }}
      title={title(name)}
    >
      <form
        ref={form}
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (connected && !sending) void submit();
        }}
      >
        <div className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-3.5">
          <DiskArt ssd={disk.ssd} className="w-16" />
          <div>
            <b className="break-words">{name}</b>
            <p className="text-xs text-muted-foreground">{facts.join(' · ')}</p>
          </div>
        </div>
        {erase ? (
          <Loss disk={disk} shares={shares} others={others.map(otherName)} accounts={accounts} />
        ) : (
          <p>The disk is empty, so nothing is lost.</p>
        )}
        <fieldset className="grid gap-2.5">
          <legend className="mb-2.5 font-medium">How will you use this disk?</legend>
          <RadioCard
            name="usb-format-fs"
            title="Keep it connected to the router"
            tags={
              <>
                <FormatTag>ext4</FormatTag>{' '}
                <span className="rounded-full bg-success-subtle px-[9px] py-0.5 text-xs whitespace-nowrap text-success">
                  Recommended
                </span>
              </>
            }
            text="Best for sharing at home and for backups. All your computers can use it over the network. If you connect the disk directly to a Windows PC or a Mac, that computer cannot read it."
            checked={fs === 'ext4'}
            onChoose={() => {
              setFs('ext4');
            }}
          />
          <RadioCard
            name="usb-format-fs"
            title="Move it between the router and a computer"
            tags={<FormatTag>exFAT</FormatTag>}
            // Backups on exFAT are off in "Add a share".
            text="Opens directly on Windows and Mac, and also works over the network. Backups need the ext4 format. A power cut can damage files more easily, so always eject it first."
            checked={fs === 'exfat'}
            onChoose={() => {
              setFs('exfat');
            }}
          />
        </fieldset>
        <TextField
          id="usb-format-label"
          label="Name of the disk"
          hint="Up to 11 letters, numbers or dashes."
          error={shown.label}
          value={label}
          onValue={setLabel}
        />
        {erase && others.length > 0 && (
          <div>
            <label className="flex cursor-pointer items-start gap-2.5 py-1.5">
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0 accent-primary"
                checked={sure}
                aria-invalid={shown.sure !== undefined}
                onChange={(event) => {
                  setSure(event.target.checked);
                }}
              />
              <span>
                I want to erase the <b>{name}</b>, not the {others.map(otherName).join(', ')}.
              </span>
            </label>
            {shown.sure !== undefined && <Mistake>{shown.sure}</Mistake>}
          </div>
        )}
        {erase && (
          <TextField
            id="usb-format-word"
            label={
              <>
                Type <b>erase</b> to confirm
              </>
            }
            hint="Nothing changes on the disk before you press the button."
            error={shown.word}
            value={word}
            onValue={setWord}
          />
        )}
        {!connected && (
          <Note tone="warning" role="alert">
            <p>{DISCONNECTED}</p>
          </Note>
        )}
        {connected && refused !== '' && (
          <Note tone="warning" role="alert">
            <p>{refused}</p>
          </Note>
        )}
        <TechnicalDetails lines={technical(disk.name, fs, label)} />
        <Actions>
          <Button type="button" variant="outline" disabled={sending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={erase ? 'destructive' : 'default'}
            className="border border-transparent"
            disabled={!connected || sending}
          >
            {erase ? 'Erase and format' : 'Format'}
          </Button>
        </Actions>
      </form>
    </CardDialog>
  );
}

function FormatTag({ children }: { children: ReactNode }): ReactElement {
  return (
    <span className="ml-1 rounded-md border border-rule px-[7px] py-px font-mono text-xs whitespace-nowrap text-muted-foreground">
      {children}
    </span>
  );
}

/** The commands of the router, from rpcd.uc. */
function technical(dev: string, fs: FormatRequest['fs'], label: string): string[] {
  const name = label === '' ? 'DATA' : label;
  return [
    'One new partition table (GPT) with one partition.',
    `sfdisk --wipe always --wipe-partitions always /dev/${dev}`,
    fs === 'ext4' ? `mkfs.ext4 -F -L ${name} /dev/${dev}1` : `mkfs.exfat -L ${name} /dev/${dev}1`,
    '',
    'Why not NTFS? This firmware can open NTFS, but it has no tool to make or repair it.',
  ];
}

/** The folders at the top of a disk that is mounted. Empty until the router answers. */
function useTopFolders(disk: UsbDisk): string {
  const [text, setText] = useState('');
  const { name: dev, id, part } = disk;
  const mounted = disk.parts.some((p) => p.name === part && p.mount !== '');
  useEffect(() => {
    if (!mounted) return;
    let closed = false;
    const read = async (): Promise<void> => {
      const { folders, more } = await call('milkflint.usb', 'folder_list', { dev, id, path: '' }, folderListSchema);
      const top = folders.filter((folder) => !folder.includes('/'));
      const text = top.slice(0, 6).join(', ') + (more || top.length > 6 ? ' and more' : '');
      if (!closed) setText(text);
    };
    // Without an answer, the dialog only does not name the folders.
    read().catch(() => undefined);
    return () => {
      closed = true;
    };
  }, [dev, id, mounted]);
  return text;
}

/** What the format deletes, and what stays. */
function Loss({
  disk,
  shares,
  others,
  accounts,
}: {
  disk: UsbDisk;
  shares: readonly SavedShare[];
  others: readonly string[];
  accounts: readonly string[];
}): ReactElement {
  const folders = useTopFolders(disk);
  const used = disk.parts.find((part) => part.name === disk.part)?.used ?? 0;
  // A new file system also uses some space.
  const files = [used < 2e9 ? '' : gb(used), folders].filter((word) => word !== '').join(' in ');
  const lost: [string, string][] = [];
  if (files !== '') lost.push(['Files', files]);
  if (shares.length > 0)
    lost.push(['Shares', shares.map((share) => share.name + (share.paused === 0 ? '' : ' (paused)')).join(', ')]);
  const stays: [string, string][] = [];
  if (accounts.length > 0) stays.push(['Accounts', accounts.join(', ')]);
  if (others.length > 0) stays.push(['Other disk', others.join(', ')]);
  return (
    <>
      <Note tone="destructive">
        <p>
          <b>This deletes everything on the disk{lost.length > 0 ? ':' : '.'}</b>
        </p>
        {lost.length > 0 && <Facts rows={lost} tight />}
        {conditionOf(disk) === 'unknown' && <p>The router cannot open it, so it cannot show you what is on it.</p>}
        {shares.some((share) => share.type === 'tm') && <p>This disk has a Time Machine share. Its backups will be deleted.</p>}
      </Note>
      {shares.length > 0 && stays.length > 0 && (
        <div className="grid gap-1.5">
          <p>
            <b>This stays:</b>
          </p>
          <Facts rows={stays} tight />
        </div>
      )}
    </>
  );
}
