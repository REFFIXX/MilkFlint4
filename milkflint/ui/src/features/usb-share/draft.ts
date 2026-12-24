// What a person chooses for a share, before the router saves it.
import { type FolderChoice, NEW_FOLDER, targetOf } from './folders';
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
export const NAME_USED = 'Another share has this name. It can be paused. Choose another.';
export const ACCOUNT_REFUSED = 'The router already uses this name. Choose another.';
export const NOBODY = 'Choose at least one person.';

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
  return draft.type === 'tm' || draft.access !== 'guests';
}

/** Can all people change files? Then there is no choice for each person. */
export function allWrite(draft: Pick<ShareDraft, 'type' | 'access' | 'guestWrite'>): boolean {
  return draft.type === 'tm' || (draft.access === 'both' && draft.guestWrite);
}

/** A name for the share from its folder, that no other share has. */
export function autoName(type: ShareType, folder: FolderChoice, shares: readonly { name: string }[]): string {
  const from = folder.kind === 'whole' ? 'Everything' : (targetOf(folder).at(-1) ?? '');
  const clean = from
    .replace(/['’]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const name = clean === '' ? NEW_FOLDER[type] : clean;
  const used = new Set(shares.map((share) => share.name.toLowerCase()));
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
  status: { shares: readonly Pick<SavedShare, 'section' | 'name'>[]; accounts?: readonly { name: string }[] | undefined },
): Mistakes {
  const errors: Mistakes = {};
  const name = draft.name.toLowerCase();
  if (!/^[A-Za-z0-9._-]{1,32}$/.test(draft.name))
    errors.name = 'Use letters, numbers, dots, dashes or underscores. No spaces. At most 32.';
  else if (ROUTER_SHARES.includes(name)) errors.name = 'The router uses this name itself. Choose another.';
  else if (status.shares.some((share) => share.section !== draft.section && share.name.toLowerCase() === name))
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
    if (person.name !== '' && seen.has(person.name)) errors[field] = 'This person is in the list already.';
    seen.add(person.name);
  });
  if (draft.people.length === 0) errors.nobody = NOBODY;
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
          password: person.isNew ? person.password : '',
        }))
      : [],
    guestWrite: type === 'shared' && draft.access !== 'accounts' && draft.guestWrite,
    show,
  };
}
