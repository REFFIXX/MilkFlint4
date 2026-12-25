// What a person chooses for a share, before the router saves it.
import { type FolderChoice, NEW_FOLDER, NOT_FOUND, NOT_MADE, targetOf } from './folders';
import type { SavedShare } from './schema';

export type ShareType = SavedShare['type'];

export interface DraftPerson {
  /** Tells one line of the form from the next one. */
  key: number;
  name: string;
  /** The router makes this account. */
  isNew: boolean;
  password: string;
  write: boolean;
  /** This person is on the share now. */
  present?: boolean;
  /** This present account gets the password. */
  renew?: boolean;
}

export interface ShareDraft {
  /** Empty for a new share. */
  section: string;
  type: ShareType;
  /** undefined keeps the folder of the share. */
  folder: FolderChoice | undefined;
  name: string;
  access: SavedShare['access'];
  people: readonly DraftPerson[];
  guestWrite: boolean;
  show: boolean;
}

export const TYPES = {
  shared: { title: 'Shared folder', text: 'Open, add and change files from computers and phones.' },
  media: { title: 'Media library', text: 'Play videos, music and photos on TVs and players at home.' },
  tm: { title: 'Time Machine', text: 'Back up Macs to a folder on this disk.' },
} as const;

/** What is wrong, for each field. The number is the place of the person in the list. */
export interface Mistakes {
  folder?: string;
  name?: string;
  nobody?: string;
  /** Not about one field. */
  other?: string;
  [person: `${'use' | 'user' | 'pw' | 'chg'}${number}`]: string;
}

/** The arguments of share_save. */
export interface SaveRequest {
  section: string;
  dev: string;
  id: string;
  path: string;
  make: boolean;
  type: ShareType;
  name: string;
  access: SavedShare['access'];
  people: { name: string; write: boolean; password: string }[];
  guestWrite: boolean;
  show: boolean;
}

const ROUTER_SHARES = ['global', 'homes', 'printers'];
const ROUTER_USERS = ['root', 'daemon', 'nobody', 'network', 'ftp', 'admin', 'dnsmasq', 'ntp', 'ubus'];

export const DISCONNECTED = 'The disk was disconnected. Connect it again to continue.';
export const CANNOT_OPEN = 'The router cannot open this disk now. Connect it again to continue.';
const NAME_USED = 'Another share has this name. It can be paused. Choose another.';
const ACCOUNT_REFUSED = 'The router already uses this name. Choose another.';

export const TM_NEEDS_EXT4 = 'Backups need a disk with the ext4 format.';

const nobody = (draft: Pick<ShareDraft, 'section'>): string =>
  `Choose at least one person.${draft.section === '' ? '' : ' Or pause the share.'}`;

/** Why the router refused a change, if it is not about one field. */
export function refusalText(error: string): string {
  const texts: Partial<Record<string, string>> = {
    changed: DISCONNECTED,
    mount: CANNOT_OPEN,
    busy: 'A disk format is still running.',
    format: TM_NEEDS_EXT4,
  };
  return texts[error] ?? error;
}

/** Why the router did not save the share, at the field that it is about. */
export function refusal(error: string, draft: ShareDraft): Mistakes {
  const person = draft.people.findIndex((p) => p.isNew);
  if (error === 'path') return { folder: draft.folder?.kind === 'new' ? NOT_MADE : NOT_FOUND };
  if (error === 'name') return { name: NAME_USED };
  if (error === 'people') return { nobody: nobody(draft) };
  if (error === 'account') return { [person < 0 ? 'other' : (`user${person}` as const)]: ACCOUNT_REFUSED };
  return { other: refusalText(error) };
}

export function newPerson(key: number): DraftPerson {
  return { key, name: '', isNew: true, password: madeUpPassword(), write: true };
}

/** A password that is easy to read aloud and to type. */
export function madeUpPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const random = [...crypto.getRandomValues(new Uint8Array(12))].map((n) => letters[n % letters.length] ?? '');
  return [0, 4, 8].map((at) => random.slice(at, at + 4).join('')).join('-');
}

/** Does this share name people? Backups always need an account. */
export function hasPeople(draft: Pick<ShareDraft, 'type' | 'access'>): boolean {
  return draft.type === 'tm' || (draft.type === 'shared' && draft.access !== 'guests');
}

/** Can all people change files? Then there is no choice for each person. */
export function allWrite(draft: Pick<ShareDraft, 'type' | 'access' | 'guestWrite'>): boolean {
  return draft.type === 'tm' || (draft.access === 'both' && draft.guestWrite);
}

/** A name for the share from its folder, that no other share has. */
export function autoName(type: ShareType, folder: FolderChoice, shares: readonly Pick<SavedShare, 'name' | 'type'>[]): string {
  const from = folder.kind === 'whole' ? 'Everything' : (targetOf(folder).at(-1) ?? '');
  const clean = from
    .replace(/['’]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const name = clean === '' ? NEW_FOLDER[type] : clean;
  const used = new Set(shares.filter((share) => share.type !== 'media').map((share) => share.name.toLowerCase()));
  let free: string = name;
  for (let n = 2; used.has(free.toLowerCase()); n++) free = `${name}${n}`;
  return free;
}

function passwordError(password: string): string {
  if (password.length < 8) return 'Use at least 8 characters.';
  return password.length > 64 ? 'Use at most 64 characters.' : '';
}

/** What is wrong with the name and the people. */
export function draftErrors(
  draft: ShareDraft,
  status: {
    shares: readonly Pick<SavedShare, 'section' | 'name' | 'type'>[];
    accounts?: readonly { name: string }[] | undefined;
  },
): Mistakes {
  const errors: Mistakes = {};
  // A media library has only a folder.
  if (draft.type === 'media') return errors;
  const name = draft.name.toLowerCase();
  if (!/^[A-Za-z0-9._-]{1,32}$/.test(draft.name))
    errors.name = 'Use letters, numbers, dots, dashes or underscores. No spaces. At most 32.';
  else if (ROUTER_SHARES.includes(name)) errors.name = 'The router uses this name itself. Choose another.';
  else if (
    status.shares.some((share) => share.type !== 'media' && share.section !== draft.section && share.name.toLowerCase() === name)
  )
    errors.name = NAME_USED;
  if (!hasPeople(draft)) return errors;
  const seen = new Set<string>();
  draft.people.forEach((person, i) => {
    const field = `${person.isNew ? 'user' : 'use'}${i}` as const;
    if (person.isNew) {
      if (!/^[a-z][a-z0-9_-]{0,30}$/.test(person.name))
        errors[field] = 'Use lower-case letters, numbers, dashes or underscores. Start with a letter.';
      else if (ROUTER_USERS.includes(person.name)) errors[field] = ACCOUNT_REFUSED;
      else if (status.accounts?.some((account) => account.name === person.name) === true)
        errors[field] = 'This account exists already. Choose it in the list above.';
      const password = passwordError(person.password);
      if (password !== '') errors[`pw${i}`] = password;
    }
    if (person.renew === true) {
      const password = passwordError(person.password);
      if (password !== '') errors[`chg${i}`] = password;
    }
    if (person.name !== '' && seen.has(person.name)) errors[field] = 'This person is in the list already.';
    seen.add(person.name);
  });
  if (draft.people.length === 0) errors.nobody = nobody(draft);
  return errors;
}

export function saveRequest(draft: ShareDraft, disk: { name: string; id: string }): SaveRequest {
  const { section, type, folder, name, show } = draft;
  return {
    section,
    dev: folder === undefined ? '' : disk.name,
    id: folder === undefined ? '' : disk.id,
    path: folder === undefined ? '' : targetOf(folder).join('/'),
    make: folder?.kind === 'new',
    type,
    name,
    access: type === 'tm' ? 'accounts' : draft.access,
    people: hasPeople(draft)
      ? draft.people.map((person) => ({
          name: person.name,
          write: allWrite(draft) || person.write,
          // An empty password keeps the present one.
          password: person.isNew || person.renew === true ? person.password : '',
        }))
      : [],
    guestWrite: type === 'shared' && draft.access !== 'accounts' && draft.guestWrite,
    show,
  };
}

/** The choices of a present share. */
export function draftOf(share: SavedShare): ShareDraft {
  const { section = '', type, name, access, guestWrite, show } = share;
  const people = share.people.map((p, key) => ({ ...p, key, isNew: false, password: '', present: true }));
  return { section, type, folder: undefined, name, access, people, guestWrite, show };
}

/** Would saving this change nothing? */
export function isSame(draft: ShareDraft, share: SavedShare): boolean {
  const request = (of: ShareDraft): string => JSON.stringify(saveRequest(of, { name: '', id: '' }));
  return draft.folder === undefined && request(draft) === request(draftOf(share));
}
