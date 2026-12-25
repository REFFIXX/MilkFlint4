// The folder that a person chooses for a share: its rules and its texts.

export interface FolderList {
  /** tree: all folders of the disk. levels: the folders of one level. */
  mode: 'empty' | 'tree' | 'levels';
  folders: readonly string[];
  /** There are more folders than these. */
  more: boolean;
  skipped: boolean;
}

export interface FolderLevel extends Omit<FolderList, 'mode'> {
  state: 'reading' | 'ready' | 'failed';
}

export interface FolderChoice {
  mode: 'reading' | 'stopped' | FolderList['mode'];
  /** What the router answered if it cannot read the disk. */
  error: string;
  /** With a tree there is one level: it has all folders. */
  levels: readonly FolderLevel[];
  /** list: path is the folder. new and typed: name or typed is a folder in path. */
  kind: 'list' | 'new' | 'typed' | 'whole';
  path: readonly string[];
  name: string;
  typed: string;
}

export const READING: FolderChoice = {
  mode: 'reading',
  error: '',
  levels: [],
  kind: 'list',
  path: [],
  name: '',
  typed: '',
};

/** The folder that the router makes if a person gives no other name. */
export const NEW_FOLDER = { shared: 'Shared', media: 'Media', tm: 'TimeMachine' } as const;

/** The most folders that the router puts in one list. */
export const LEVEL_FOLDERS = 200;

// The same rules as in usb-folders.uc.
const CANNOT_SHARE = /%(?! |$)| {2}|^ | $|\\|\p{Cc}/u;
const CANNOT_MAKE = /^\.| {2}|[/\\:*?"<>|%]|\p{Cc}/u;

const parts = (path: string): string[] => (path === '' ? [] : path.split('/'));

const byName = (a: string, b: string): number => {
  const [x, y] = [parts(a), parts(b)];
  const at = x.findIndex((name, i) => name !== y[i]);
  if (at < 0) return x.length - y.length;
  return (x[at] ?? '').localeCompare(y[at] ?? '', undefined, { numeric: true });
};

export function readyLevel(list: FolderList): FolderLevel {
  return { state: 'ready', folders: [...list.folders].sort(byName), more: list.more, skipped: list.skipped };
}

/** The first choice, after the router has read the disk. */
export function startFolder(type: keyof typeof NEW_FOLDER, list: FolderList): FolderChoice {
  const start: FolderChoice = { ...READING, mode: list.mode, levels: [readyLevel(list)] };
  const isNew = list.mode === 'empty' || (type === 'tm' && !list.folders.includes(NEW_FOLDER.tm));
  return isNew ? { ...start, kind: 'new', name: NEW_FOLDER[type] } : start;
}

/** What a dropdown gives: p: and a path, n: for a new folder, t: for a typed one, d: for the complete disk. */
export function chooseFolder(choice: FolderChoice, level: number, value: string): FolderChoice {
  const kind = ({ 'n:': 'new', 't:': 'typed', 'd:': 'whole' } as const)[value] ?? 'list';
  const listed = value.startsWith('p:') ? parts(value.slice(2)) : undefined;
  if (choice.mode !== 'levels') return { ...choice, kind, path: listed ?? [] };
  const levels = choice.levels.slice(0, level + 1);
  if (listed !== undefined) levels.push({ state: 'reading', folders: [], more: false, skipped: false });
  return { ...choice, kind, levels, path: listed ?? choice.path.slice(0, level) };
}

/** The path of the folder on the disk. Empty for the complete disk, and if nothing is chosen. */
export function targetOf(choice: FolderChoice): readonly string[] {
  if (choice.kind === 'whole') return [];
  if (choice.kind === 'new') return [...choice.path, choice.name.trim()];
  if (choice.kind === 'typed') return [...choice.path, ...parts(choice.typed).map((name) => name.trim())].filter(Boolean);
  return choice.path;
}

/** Is there a folder to show a summary of? */
export function isChosen(choice: FolderChoice): boolean {
  return choice.kind === 'whole' || targetOf(choice).some((name) => name !== '');
}

/** The folders in the folder where a new one goes. */
function siblings(choice: FolderChoice): readonly string[] {
  if (choice.mode === 'levels') return choice.levels[choice.path.length]?.folders ?? [];
  const above = choice.path.map((name) => `${name}/`).join('');
  return (choice.levels[0]?.folders ?? [])
    .filter((path) => path.startsWith(above))
    .map((path) => path.slice(above.length))
    .filter((name) => !name.includes('/'));
}

export const NOT_FOUND = 'The router cannot find this folder. Check capital letters and spaces.';
export const NOT_MADE = 'The router cannot make a folder to share.';

/** Why this folder cannot be shared, or ''. */
export function folderError(choice: FolderChoice): string {
  if (choice.mode === 'reading') return 'Wait until the router has read the disk.';
  if (choice.mode === 'stopped') return 'Connect the disk again.';
  if (choice.kind === 'new') {
    const name = choice.name.trim();
    if (name === '') return 'Type a name for the folder.';
    if (CANNOT_MAKE.test(name)) return 'Do not start with a dot, and do not use two spaces together or / \\ : * ? " < > | %';
    if (new TextEncoder().encode(name).length > 255) return 'This name is too long.';
    if (siblings(choice).some((other) => other.toLowerCase() === name.toLowerCase()))
      return `${name} already exists here. Choose it in the list, or type another name.`;
  }
  if (choice.kind === 'typed') {
    if (choice.typed.trim() === '') return 'Type the folder.';
    if (targetOf(choice).some((name) => CANNOT_SHARE.test(name)))
      return 'Sharing cannot use this folder name. Choose another folder, or rename it on a computer. Not possible: two spaces together, a space at the start or end, \\, or % directly before another character.';
  }
  if (choice.kind === 'list' && choice.path.length === 0) return 'Choose a folder.';
  return '';
}
