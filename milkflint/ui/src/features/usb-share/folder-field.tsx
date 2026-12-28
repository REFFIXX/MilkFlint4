// Which folder of a disk to share: a dropdown with all folders, or one dropdown for each level.
import { Fragment, type ReactElement, type ReactNode, useId } from 'react';
import { Button } from '@/components/ui/button';
import { CANNOT_OPEN, type ShareType, TYPES } from './draft';
import { type FolderChoice, LEVEL_FOLDERS, isChosen, targetOf } from './folders';
import { folderOf } from './model';
import { Mistake, Note, SelectField, TechnicalDetails, TextField } from './parts';
import type { SavedShare } from './schema';
import type { Folders } from './use-folders';

const lastName = (path: string): string => path.split('/').at(-1) ?? '';

export function FolderField({
  disk,
  type,
  folders,
  shares: all,
  section,
  connected,
  error,
}: {
  disk: { name: string; root: string };
  type: ShareType;
  folders: Folders;
  /** The shares of this disk. */
  shares: readonly SavedShare[];
  /** The share that this folder is for. Empty for a new share. */
  section: string;
  connected: boolean;
  error: string | undefined;
}): ReactElement {
  const id = useId();
  const { choice } = folders;
  const shares = all.filter((share) => share.section !== section);
  const sharedAs = (path: string): SavedShare | undefined => shares.find((share) => folderOf(share, disk.root) === path);
  const mark = (path: string, text: string): string => {
    const share = sharedAs(path);
    return share === undefined ? text : `${text} (shared as ${share.name})`;
  };

  if (choice.mode === 'reading')
    return (
      <SelectField id={`${id}-folder`} label="Folder" value="" disabled>
        <option value="">Reading the folders…</option>
      </SelectField>
    );
  if (choice.mode === 'stopped')
    return (
      <div className="grid gap-3.5">
        <Note tone="warning">
          {choice.error === 'changed' ? (
            <>
              <p>
                <b>The disk is disconnected.</b>
              </p>
              <p>Nothing was shared. Connect the disk again.</p>
            </>
          ) : (
            <p>
              {choice.error === 'mount'
                ? CANNOT_OPEN
                : choice.error === 'busy'
                  ? 'A disk format is still running.'
                  : choice.error}
            </p>
          )}
        </Note>
        <Button
          type="button"
          variant="outline"
          className="w-fit"
          disabled={!connected}
          onClick={() => {
            folders.read(type);
          }}
        >
          Read the disk again
        </Button>
        {error !== undefined && <Mistake>{error}</Mistake>}
      </div>
    );

  const invalid = error !== undefined;
  const special = { list: '', new: 'n:', typed: 't:', whole: 'd:' }[choice.kind];
  const nameField = (label: string, hint: string): ReactElement => (
    <TextField
      id={`${id}-name`}
      label={label}
      hint={hint}
      largeHint
      invalid={invalid}
      value={choice.name}
      onValue={(name) => {
        folders.change({ name });
      }}
    />
  );
  const wholeDisk = type !== 'tm' && (
    <>
      <hr />
      <option value="d:">{mark('', 'The whole disk')}</option>
    </>
  );
  /** Folders in folders have 4 spaces before them for each level. */
  const tree = (indent: number): ReactNode =>
    choice.levels[0]?.folders.map((path) => (
      <option key={path} value={`p:${path}`}>
        {'\u00a0'.repeat(4 * (path.split('/').length - 1 + indent)) + mark(path, lastName(path))}
      </option>
    ));

  return (
    <div className="grid gap-3.5">
      {choice.mode === 'empty' && nameField('Folder', 'This disk has no folders. The router makes this folder on it.')}
      {choice.mode === 'tree' && (
        <>
          <SelectField
            largeHint
            id={`${id}-folder`}
            label="Folder"
            hint=""
            invalid={invalid && choice.kind !== 'new'}
            value={special !== '' ? special : choice.path.length > 0 ? `p:${choice.path.join('/')}` : ''}
            onValue={(value) => {
              folders.choose(0, value);
            }}
          >
            <option value="">Choose a folder</option>
            <option value="n:">New folder…</option>
            <hr />
            {tree(0)}
            {wholeDisk}
          </SelectField>
          {choice.kind === 'new' && (
            <>
              {nameField('Name of the new folder', 'The router makes this folder.')}
              <SelectField
                largeHint
                id={`${id}-parent`}
                label="Make it inside"
                hint=""
                value={`p:${choice.path.join('/')}`}
                onValue={(value) => {
                  folders.change({ path: value.slice(2).split('/').filter(Boolean) });
                }}
              >
                <option value="p:">{disk.name} (not in a folder)</option>
                {tree(1)}
              </SelectField>
            </>
          )}
        </>
      )}
      {choice.mode === 'levels' &&
        choice.levels.map((level, i) => {
          const base = choice.path.slice(0, i);
          const here = base.at(-1) ?? '';
          const isLast = i === choice.path.length;
          const key = `${i} ${base.join('/')}`;
          if (level.state === 'failed')
            return (
              <p key={key} className="text-sm/4.5 text-muted-foreground">
                The router cannot read the folders inside {here}. You can share all of {here}.
              </p>
            );
          return (
            <Fragment key={key}>
              <SelectField
                largeHint
                id={`${id}-level${i}`}
                label={i === 0 ? 'Folder' : `Folder inside ${here} (optional)`}
                hint={
                  level.state === 'reading'
                    ? 'Reading the folders…'
                    : level.more
                      ? `This list shows the first ${LEVEL_FOLDERS} folders, A to Z.`
                      : ''
                }
                invalid={invalid && isLast && choice.kind === 'list'}
                value={isLast ? special : `p:${choice.path.slice(0, i + 1).join('/')}`}
                onValue={(value) => {
                  folders.choose(i, value);
                }}
              >
                <option value="">{i === 0 ? 'Choose a folder' : `Share all of ${here}`}</option>
                <option value="n:">{i === 0 ? 'New folder…' : `New folder in ${here}…`}</option>
                {level.folders.length > 0 && <hr />}
                {level.folders.map((name) => {
                  const path = [...base, name].join('/');
                  return (
                    <option key={name} value={`p:${path}`}>
                      {mark(path, name)}
                    </option>
                  );
                })}
                {level.more && <option value="t:">Folder not in this list…</option>}
                {i === 0 && wholeDisk}
              </SelectField>
              {isLast && choice.kind === 'new' && nameField('Name of the new folder', 'The router makes this folder.')}
              {isLast && choice.kind === 'typed' && (
                <TextField
                  id={`${id}-typed`}
                  label="Type the folder"
                  largeHint
                  hint={`Type its name as it is on the disk${here === '' ? '' : `, inside ${here}`}.`}
                  invalid={invalid}
                  value={choice.typed}
                  onValue={(typed) => {
                    folders.change({ typed });
                  }}
                />
              )}
            </Fragment>
          );
        })}
      <p role="status" className="sr-only">
        {choice.levels.length > 1 && levelNews(choice)}
      </p>
      {choice.levels.some((level) => level.skipped) && (
        <p className="text-sm/4.5 text-muted-foreground">
          Some folders are not in this list, because sharing cannot use their names.
        </p>
      )}
      {isChosen(choice) && (
        <Summary disk={disk} type={type} choice={choice} shares={shares} same={sharedAs(targetOf(choice).join('/'))} />
      )}
      {error !== undefined && <Mistake>{error}</Mistake>}
      {isChosen(choice) && type !== 'media' && (
        <TechnicalDetails
          lines={[
            `Folder on the disk:  /${targetOf(choice).join('/')}`,
            ...(disk.root === '' ? [] : [`Full path:           ${[disk.root, ...targetOf(choice)].join('/')}`]),
          ]}
        />
      )}
    </div>
  );
}

/** For screen readers: what the router found in the folder. */
function levelNews(choice: FolderChoice): string {
  const level = choice.levels.at(-1);
  const here = choice.path.at(-1) ?? '';
  if (level === undefined || level.state === 'reading' || level.state === 'failed') return '';
  if (level.folders.length === 0) return `${here} has no folders in it.`;
  return `${here} has ${level.more ? 'more than ' : ''}${level.folders.length} folders. You can choose one in the next list.`;
}

/** What the share gives access to, and which other shares overlap with it. */
function Summary({
  disk,
  type,
  choice,
  shares,
  same,
}: {
  disk: { name: string; root: string };
  type: ShareType;
  choice: FolderChoice;
  shares: readonly SavedShare[];
  same: SavedShare | undefined;
}): ReactElement {
  const path = targetOf(choice).join('/');
  const isNew = choice.kind === 'new';
  // A media library gives nobody access to its files.
  const others = shares
    .filter((share) => share.type !== 'media')
    .map((share) => ({ name: share.name, path: folderOf(share, disk.root) }));
  const inside = others.filter((share) => share.path !== '' && (path === '' || share.path.startsWith(`${path}/`)));
  const around =
    path === '' || type === 'media' ? undefined : others.find((share) => share.path === '' || path.startsWith(`${share.path}/`));
  return (
    <>
      {choice.kind === 'whole' ? (
        <p className="text-xs [overflow-wrap:anywhere]">
          Shares everything on <b>{disk.name}</b>, including files that you add later.
        </p>
      ) : (
        <p className="text-xs [overflow-wrap:anywhere]">
          Shares <b>{[disk.name, ...targetOf(choice)].join(' › ')}</b>
          {isNew ? '. This folder is new.' : ' and everything in it.'}
        </p>
      )}
      {same !== undefined && !isNew && (
        <p className="text-sm/4.5 text-muted-foreground">
          This folder is also shared as {same.name} ({TYPES[same.type].title}).
        </p>
      )}
      {!isNew && inside.length > 0 && (
        <Note tone="warning">
          <p>
            It includes {inside.map((share) => `${lastName(share.path)}, shared as ${share.name}`).join('; ')}.{' '}
            {type === 'media'
              ? 'TVs and players can then also play the files in it.'
              : 'People with access to this new share can also open it.'}
          </p>
        </Note>
      )}
      {around !== undefined && (
        <Note tone="warning">
          <p>
            This folder is inside {around.path === '' ? 'the whole disk' : lastName(around.path)}, shared as {around.name}. People
            with access to {around.name} can already open it.
          </p>
        </Note>
      )}
    </>
  );
}
