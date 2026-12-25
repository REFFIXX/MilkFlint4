// "Add a share", step by step.
import { type ReactElement, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DISCONNECTED,
  type Mistakes,
  type SaveRequest,
  type ShareDraft,
  TM_NEEDS_EXT4,
  TYPES,
  autoName,
  draftErrors,
  hasPeople,
  newPerson,
  refusal,
  saveRequest,
} from './draft';
import { FolderField } from './folder-field';
import { folderError, isChosen, targetOf } from './folders';
import { diskName } from './model';
import { Actions, CardDialog, Mistake, Note, RadioCard, TechnicalDetails, TextField } from './parts';
import { AccessQuestion, GuestQuestion, PeopleFields, ShowQuestion } from './people-fields';
import type { UsbDisk, UsbStatus } from './schema';
import { useFirstMistake } from './use-first-mistake';
import { useFolders } from './use-folders';

type Step = 'type' | 'folder' | 'access' | 'who';

const STEPS: Record<ShareDraft['type'], readonly Step[]> = {
  shared: ['type', 'folder', 'access', 'who'],
  media: ['type', 'folder'],
  tm: ['type', 'folder', 'who'],
};

/** Which mistakes stop a step. The last step shows all others. */
const FIELDS: Record<Step, RegExp> = { type: /^$/, folder: /^(folder|name)$/, access: /^$/, who: /./ };

const START: ShareDraft = {
  section: '',
  type: 'shared',
  folder: undefined,
  name: '',
  access: 'accounts',
  people: [],
  guestWrite: false,
  show: true,
};

export function AddShare({
  disk,
  at,
  connected,
  status,
  onSave,
  onClose,
}: {
  /** The disk as it is now, or as it was before it was disconnected. */
  disk: UsbDisk;
  /** Start with a shared folder at this path on the disk. */
  at?: readonly string[] | undefined;
  connected: boolean;
  status: UsbStatus;
  /** Answers with why the router refused, or ''. While it runs, the dialog is closed and keeps its choices. */
  onSave: (request: SaveRequest) => Promise<string>;
  onClose: () => void;
}): ReactElement {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const folders = useFolders(disk);
  const [choices, setChoices] = useState<ShareDraft>(() => ({ ...START, people: [newPerson(1)] }));
  /** Until a person types a name, it follows the folder. */
  const [typedName, setTypedName] = useState<string>();
  const [stepAt, setStepAt] = useState(at === undefined ? 0 : STEPS.shared.indexOf('folder'));
  const [folderFor, setFolderFor] = useState<ShareDraft['type'] | undefined>(at === undefined ? undefined : 'shared');
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<Mistakes>({});
  const [running, setRunning] = useState<'check' | 'save'>();
  const showMistake = useFirstMistake(form);

  const start = useEffectEvent(() => {
    if (at !== undefined) folders.read('shared', at);
  });
  useEffect(() => {
    start();
  }, []);

  const draft: ShareDraft = {
    ...choices,
    folder: folders.choice,
    name: typedName ?? autoName(choices.type, folders.choice, status.shares),
  };
  const steps = STEPS[draft.type];
  const step = steps[stepAt] ?? 'type';
  const isLast = stepAt === steps.length - 1;
  const part = disk.parts.find((p) => p.name === disk.part);
  const shares = status.shares.filter((share) => disk.shares.includes(share.section ?? ''));
  const name = diskName(disk);

  const mistakes = (): Mistakes => {
    const folder = folderError(folders.choice);
    return { ...draftErrors(draft, status), ...(folder === '' ? {} : { folder }) };
  };
  const errors: Mistakes = { ...(tried ? mistakes() : {}), ...refused };

  const change = (more: Partial<ShareDraft>): void => {
    setChoices((now) => ({ ...now, ...more }));
    setRefused({});
    // A new person has no name yet, and that is no mistake.
    if (more.people !== undefined && more.people.length > draft.people.length) setTried(false);
  };
  const goTo = (at: number): void => {
    setTried(false);
    setRefused({});
    setStepAt(at);
    if (steps[at] === 'folder' && folderFor !== draft.type) {
      setFolderFor(draft.type);
      setTypedName(undefined);
      folders.read(draft.type);
    }
  };
  /** The router refused. Go to the step of the mistake. */
  const refuse = (error: string): void => {
    const mistake = refusal(error, draft);
    setTried(false);
    setRefused(mistake);
    if (mistake.folder !== undefined || mistake.name !== undefined) setStepAt(steps.indexOf('folder'));
    showMistake();
  };
  const next = async (): Promise<void> => {
    const wrong = mistakes();
    if (Object.keys(wrong).some((field) => FIELDS[step].test(field))) {
      setTried(true);
      showMistake();
      return;
    }
    if (step === 'folder' && folders.choice.kind === 'typed') {
      setRunning('check');
      const error = await folders.check();
      setRunning(undefined);
      if (error !== '') {
        refuse(error);
        return;
      }
    }
    if (!isLast) {
      goTo(stepAt + 1);
      return;
    }
    setRunning('save');
    const error = await onSave(saveRequest(draft, disk));
    setRunning(undefined);
    if (error !== '') refuse(error);
  };

  const titles: Record<Step, string> = {
    type: 'What do you want to add?',
    folder: {
      shared: 'Which folder do you want to share?',
      media: 'Which folder has your media?',
      tm: 'Which folder do you want to use for backups?',
    }[draft.type],
    access: 'Who can open it?',
    who:
      draft.type === 'tm'
        ? 'Who can back up here?'
        : draft.access === 'guests'
          ? 'What can guests do?'
          : 'What can each person do?',
  };

  return (
    <CardDialog
      open={running !== 'save'}
      onClose={onClose}
      title={titles[step]}
      // After a refusal the first mistake has the focus, not the title.
      step={stepAt}
      keepFocus={running === 'save'}
    >
      <p className="-order-1 text-sm/4.5 text-muted-foreground">
        Add a share on {name} · Step {stepAt + 1} of {steps.length}
      </p>
      <form
        ref={form}
        noValidate
        className="grid min-w-0 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void next();
        }}
      >
        {step === 'type' && (
          <div className="grid gap-2.5" role="radiogroup" aria-label={titles.type}>
            {(['shared', 'media', 'tm'] as const).map((type) => {
              const possible = type !== 'tm' || part?.fstype === 'ext4';
              return (
                <RadioCard
                  key={type}
                  name={id}
                  title={TYPES[type].title}
                  text={possible ? TYPES[type].text : TM_NEEDS_EXT4}
                  checked={draft.type === type}
                  disabled={!possible}
                  onChoose={() => {
                    change({ type });
                  }}
                />
              );
            })}
          </div>
        )}
        {step === 'folder' && (
          <>
            <FolderField
              disk={{ name, root: part?.folder ?? '' }}
              type={draft.type}
              folders={{
                ...folders,
                choose: (level, value) => {
                  setTried(false);
                  setRefused({});
                  folders.choose(level, value);
                },
                change: (more) => {
                  setTried(false);
                  setRefused({});
                  folders.change(more);
                },
              }}
              shares={shares}
              section=""
              connected={connected}
              error={errors.folder}
            />
            {draft.type === 'media' ? (
              <>
                <p>
                  TVs and players on your home network can play these files. No password is needed, and nobody can change the
                  files.
                </p>
                <p className="text-sm/4.5 text-muted-foreground">
                  To add or change files from a computer, also share this folder as a Shared folder. You can do this in the next
                  window.
                </p>
                {isChosen(folders.choice) && (
                  <TechnicalDetails
                    lines={[
                      `Folder on the disk:  /${targetOf(folders.choice).join('/')}`,
                      ...(part === undefined
                        ? []
                        : [`Full path:           ${[part.folder, ...targetOf(folders.choice)].join('/')}`]),
                      'Media server:        MiniDLNA (DLNA)',
                    ]}
                  />
                )}
              </>
            ) : (
              <TextField
                id={`${id}-name`}
                label="Name on the network"
                hint="Other devices see this name."
                error={errors.name}
                value={draft.name}
                onValue={(value) => {
                  setTypedName(value);
                  setRefused({});
                }}
              />
            )}
            {draft.type === 'tm' && ((part?.used ?? 0) > 1e9 || shares.length > 0) && (
              <p className="text-sm/4.5 text-muted-foreground">
                Backups can fill this disk. Time Machine deletes its oldest backups when the disk is full.
              </p>
            )}
          </>
        )}
        {step === 'access' && <AccessQuestion draft={draft} onChange={change} />}
        {step === 'who' && (
          <>
            {hasPeople(draft) && (
              <PeopleFields
                draft={draft}
                shares={status.shares}
                accounts={(status.accounts ?? []).map((account) => account.name)}
                errors={errors}
                onChange={change}
              />
            )}
            {draft.type === 'shared' && draft.access !== 'accounts' && <GuestQuestion draft={draft} onChange={change} />}
            {draft.type === 'shared' && <ShowQuestion draft={draft} onChange={change} />}
          </>
        )}
        {errors.other !== undefined ? (
          <Mistake>{errors.other}</Mistake>
        ) : (
          !connected && (
            <Note tone="warning">
              <p>{DISCONNECTED}</p>
            </Note>
          )
        )}
        <Actions>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {stepAt > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                goTo(stepAt - 1);
              }}
            >
              Back
            </Button>
          )}
          <Button type="submit" className="border border-transparent" disabled={running !== undefined || (isLast && !connected)}>
            {isLast ? 'Start sharing' : 'Next'}
          </Button>
        </Actions>
      </form>
    </CardDialog>
  );
}
