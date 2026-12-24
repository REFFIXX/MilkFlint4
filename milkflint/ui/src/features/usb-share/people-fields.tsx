// Who can open a share, and what each person can do.
import { PlusIcon } from 'lucide-react';
import { type ReactElement, useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { type DraftPerson, type Mistakes, type ShareDraft, allWrite, newPerson } from './draft';
import { usersOf } from './model';
import { LinkButton, Mistake, Note, PasswordField, RadioCard, SelectField, TextField } from './parts';
import type { SavedShare } from './schema';

type Change = (more: Partial<ShareDraft>) => void;

export function AccessQuestion({ draft, onChange }: { draft: ShareDraft; onChange: Change }): ReactElement {
  const id = useId();
  const choices = [
    ['accounts', 'People with accounts'],
    ['both', 'People with accounts, and guests'],
    ['guests', 'Guests only'],
  ] as const;
  return (
    <>
      <div className="grid gap-2.5" role="radiogroup" aria-label="Who can open it?">
        {choices.map(([access, title]) => (
          <RadioCard
            key={access}
            name={id}
            title={title}
            checked={draft.access === access}
            onChoose={() => {
              onChange({ access });
            }}
          />
        ))}
      </div>
      <p className="text-sm/4.5 text-muted-foreground">A guest is anyone on your home network, without a password.</p>
    </>
  );
}

export function GuestQuestion({ draft, onChange }: { draft: ShareDraft; onChange: Change }): ReactElement {
  const id = useId();
  return (
    <fieldset className="grid gap-2.5">
      <legend className="mb-2.5 font-medium">What can guests do?</legend>
      {[false, true].map((guestWrite) => (
        <RadioCard
          key={String(guestWrite)}
          name={id}
          title={guestWrite ? 'Can change files' : 'Can only read'}
          checked={draft.guestWrite === guestWrite}
          onChoose={() => {
            onChange({ guestWrite });
          }}
        />
      ))}
      {draft.guestWrite && (
        <Note tone="warning">
          <p>Everyone on your home network can then change and delete files.</p>
        </Note>
      )}
    </fieldset>
  );
}

export function ShowQuestion({ draft, onChange }: { draft: ShareDraft; onChange: Change }): ReactElement {
  const id = useId();
  return (
    <div className="border-t pt-3.5">
      <div className="flex items-center justify-between gap-3.5">
        <label htmlFor={id} className="font-bold">
          Show this share in the network list
        </label>
        <Switch
          id={id}
          checked={draft.show}
          onCheckedChange={(show) => {
            onChange({ show });
          }}
        />
      </div>
      {!draft.show && <p className="text-sm/4.5 text-muted-foreground">People can still open it if they type its address.</p>}
    </div>
  );
}

export function PeopleFields({
  draft,
  present,
  accounts,
  shares,
  errors,
  onChange,
}: {
  draft: ShareDraft;
  /** The share as it is now, if this changes one. */
  present?: SavedShare;
  accounts: readonly string[];
  /** All shares of the router. */
  shares: readonly SavedShare[];
  errors: Mistakes;
  onChange: Change;
}): ReactElement {
  const id = useId();
  const { people } = draft;
  const sameForAll = allWrite(draft);
  const box = useRef<HTMLDivElement>(null);
  /** What gets the focus after the next change of the people. */
  const focus = useRef<'person' | 'add' | `password${number}`>(undefined);
  useEffect(() => {
    if (focus.current?.startsWith('password') === true) document.getElementById(`${id}-${focus.current}`)?.focus();
    const fields = box.current?.querySelectorAll<HTMLElement>('fieldset:last-of-type :is(select, input), [data-add]') ?? [];
    if (focus.current !== undefined) (focus.current === 'person' ? fields[0] : [...fields].at(-1))?.focus();
    focus.current = undefined;
  }, [people, id]);

  const change = (person: DraftPerson, more: Partial<DraftPerson>): void => {
    onChange({ people: people.map((p) => (p === person ? { ...p, ...more } : p)) });
  };
  const remove = (person: DraftPerson): void => {
    focus.current = 'add';
    onChange({ people: people.filter((p) => p !== person) });
  };

  return (
    <div ref={box} className="contents">
      {people.some((person) => person.present === true) && (
        <ul className="grid gap-3">
          {people.map(
            (person, i) =>
              person.present === true && (
                <li
                  key={person.key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 min-[701px]:grid-cols-[5.5em_minmax(0,1fr)_auto]"
                >
                  <b className="[overflow-wrap:anywhere]">{person.name}</b>
                  <div className="max-w-[448px] max-[701px]:col-span-full max-[701px]:row-start-2">
                    {sameForAll ? (
                      <span className="text-muted-foreground">Can change files</span>
                    ) : (
                      <SelectField
                        id={`${id}-level${person.key}`}
                        label={`Access for ${person.name}`}
                        labelHidden
                        value={person.write ? '1' : '0'}
                        onValue={(level) => {
                          change(person, { write: level === '1' });
                        }}
                      >
                        <option value="1">Can change files</option>
                        <option value="0">Can only read</option>
                      </SelectField>
                    )}
                  </div>
                  <span className="flex flex-wrap items-center gap-x-3.5">
                    {person.renew !== true && (
                      <LinkButton
                        aria-label={`Change the password of ${person.name}`}
                        onClick={() => {
                          focus.current = `password${person.key}`;
                          change(person, { renew: true, password: '' });
                        }}
                      >
                        Password
                      </LinkButton>
                    )}
                    <LinkButton
                      aria-label={`Remove ${person.name} from this share`}
                      onClick={() => {
                        remove(person);
                      }}
                    >
                      Remove
                    </LinkButton>
                  </span>
                  {person.renew === true && (
                    <div className="col-span-full grid justify-items-start gap-2 border-l-3 border-rule pl-3.5">
                      <PasswordField
                        id={`${id}-password${person.key}`}
                        label={`New password for ${person.name}`}
                        whose={` for ${person.name}`}
                        error={errors[`chg${i}`]}
                        value={person.password}
                        onValue={(password) => {
                          change(person, { password });
                        }}
                      />
                      <p className="text-sm/4.5 text-muted-foreground">
                        {person.name} uses this account for:{' '}
                        {usersOf(shares, person.name)
                          .map((share) => share.name)
                          .join(', ')}
                        . Devices must sign in again with the new password.
                      </p>
                      <LinkButton
                        aria-label={`Keep the old password of ${person.name}`}
                        onClick={() => {
                          change(person, { renew: false, password: '' });
                        }}
                      >
                        Keep the old password
                      </LinkButton>
                    </div>
                  )}
                </li>
              ),
          )}
        </ul>
      )}
      {present !== undefined &&
        draft.access === 'accounts' &&
        present.people
          .filter((old) => !people.some((person) => person.name === old.name))
          .map((old) => (
            <Note key={old.name} tone="info">
              <p>
                {old.name} cannot open “{present.name}” after you save.
              </p>
            </Note>
          ))}
      {people.map((person, i) => {
        if (person.present === true) return null;
        const free = accounts.filter((name) => !people.some((p) => p !== person && !p.isNew && p.name === name));
        return (
          <fieldset key={person.key} className={i > 0 || present !== undefined ? 'grid gap-3 border-t pt-3.5' : 'grid gap-3'}>
            <legend className="sr-only">Person {i + 1}</legend>
            {free.length > 0 && (
              <SelectField
                id={`${id}-account${person.key}`}
                label="Account"
                error={errors[`use${i}`]}
                value={person.isNew ? '' : person.name}
                onValue={(name) => {
                  change(person, { name, isNew: name === '' });
                }}
              >
                <option value="">New account</option>
                {free.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </SelectField>
            )}
            {person.isNew && (
              <>
                <TextField
                  id={`${id}-name${person.key}`}
                  label="Name of the new account"
                  hint="For example: anna"
                  error={errors[`user${i}`]}
                  value={person.name}
                  onValue={(name) => {
                    change(person, { name });
                  }}
                />
                <PasswordField
                  id={`${id}-password${person.key}`}
                  label="Password"
                  error={errors[`pw${i}`]}
                  value={person.password}
                  onValue={(password) => {
                    change(person, { password });
                  }}
                />
              </>
            )}
            {!sameForAll && (
              <SelectField
                id={`${id}-level${person.key}`}
                label="What can this person do?"
                value={person.write ? '1' : '0'}
                onValue={(level) => {
                  change(person, { write: level === '1' });
                }}
              >
                <option value="1">Can change files</option>
                <option value="0">Can only read</option>
              </SelectField>
            )}
            {people.length > 1 && (
              <LinkButton
                className="w-fit"
                onClick={() => {
                  remove(person);
                }}
              >
                Remove this person
              </LinkButton>
            )}
          </fieldset>
        );
      })}
      {draft.type === 'tm' && (
        <p className="text-sm/4.5 text-muted-foreground">Each person can back up here. Backups always need an account.</p>
      )}
      <Button
        type="button"
        data-add
        variant="outline"
        className="w-fit"
        onClick={() => {
          focus.current = 'person';
          onChange({ people: [...people, newPerson(Math.max(0, ...people.map((p) => p.key)) + 1)] });
        }}
      >
        <PlusIcon />
        {present !== undefined || people.length === 0 ? 'Add a person' : 'Add another person'}
      </Button>
      {errors.nobody !== undefined && <Mistake>{errors.nobody}</Mistake>}
    </div>
  );
}
