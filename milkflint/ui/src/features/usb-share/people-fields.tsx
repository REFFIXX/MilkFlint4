// Who can open a share, and what each person can do.
import { PlusIcon } from 'lucide-react';
import { type ReactElement, useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { type DraftPerson, type Mistakes, type ShareDraft, allWrite, newPerson } from './draft';
import { LinkButton, Mistake, Note, PasswordField, RadioCard, SelectField, TextField } from './parts';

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
  accounts,
  errors,
  onChange,
}: {
  draft: ShareDraft;
  accounts: readonly string[];
  errors: Mistakes;
  onChange: Change;
}): ReactElement {
  const id = useId();
  const { people } = draft;
  const sameForAll = allWrite(draft);
  const box = useRef<HTMLDivElement>(null);
  /** What gets the focus after a person is added or removed. */
  const focus = useRef<'person' | 'add'>(undefined);
  useEffect(() => {
    const fields = box.current?.querySelectorAll<HTMLElement>('fieldset:last-of-type :is(select, input), [data-add]') ?? [];
    if (focus.current !== undefined) (focus.current === 'person' ? fields[0] : [...fields].at(-1))?.focus();
    focus.current = undefined;
  }, [people.length]);

  const change = (person: DraftPerson, more: Partial<DraftPerson>): void => {
    onChange({ people: people.map((p) => (p === person ? { ...p, ...more } : p)) });
  };
  const remove = (person: DraftPerson): void => {
    focus.current = 'add';
    onChange({ people: people.filter((p) => p !== person) });
  };

  return (
    <div ref={box} className="contents">
      {people.map((person, i) => {
        const free = accounts.filter((name) => !people.some((p) => p !== person && !p.isNew && p.name === name));
        return (
          <fieldset key={person.key} className={i > 0 ? 'grid gap-3 border-t pt-3.5' : 'grid gap-3'}>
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
        {people.length === 0 ? 'Add a person' : 'Add another person'}
      </Button>
      {errors.nobody !== undefined && <Mistake>{errors.nobody}</Mistake>}
    </div>
  );
}
