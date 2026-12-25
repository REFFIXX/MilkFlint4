import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type ShareDraft, autoName, draftErrors, draftOf, isSame, madeUpPassword, saveRequest } from '@/features/usb-share/draft';
import { type FolderChoice, chooseFolder, folderError, startFolder, targetOf } from '@/features/usb-share/folders';

const tree = {
  mode: 'tree' as const,
  folders: ['Photos', 'Photos/2024', 'Photos/2024/Italy', "Mum's photos"],
  more: false,
  skipped: false,
};
const levels = { mode: 'levels' as const, folders: ['Music', 'Photos'], more: true, skipped: false };
const pick = (choice: FolderChoice, value: string, level = 0): FolderChoice => chooseFolder(choice, level, value);

test('a folder in the list, a new one, a typed one and the complete disk give their path', () => {
  const start = startFolder('shared', tree);
  assert.deepEqual(targetOf(pick(start, 'p:Photos/2024')), ['Photos', '2024']);
  assert.deepEqual(targetOf({ ...pick(start, 'n:'), name: ' Films ' }), ['Films']);
  assert.deepEqual(targetOf(pick(pick(start, 'p:Photos'), 'd:')), []);
  const music = pick(startFolder('shared', levels), 'p:Music');
  assert.deepEqual(targetOf({ ...pick(music, 't:', 1), typed: 'Artist 9 / Live' }), ['Music', 'Artist 9', 'Live']);
});

test('backups start with a new folder, and use the one that is there', () => {
  assert.deepEqual(targetOf(startFolder('tm', tree)), ['TimeMachine']);
  assert.deepEqual(targetOf(startFolder('tm', { ...tree, folders: ['TimeMachine'] })), []);
  assert.deepEqual(targetOf(startFolder('shared', { ...tree, mode: 'empty', folders: [] })), ['Shared']);
});

test('a folder that cannot be shared says why', () => {
  const start = startFolder('shared', tree);
  assert.equal(folderError(start), 'Choose a folder.');
  assert.equal(folderError(pick(start, 'd:')), '');
  const named = (name: string): string => folderError({ ...pick(start, 'n:'), name });
  assert.equal(named(''), 'Type a name for the folder.');
  assert.equal(named('.x'), 'Do not start with a dot, and do not use two spaces together or / \\ : * ? " < > | %');
  assert.equal(named('é'.repeat(128)), 'This name is too long.');
  assert.equal(named('photos'), 'photos already exists here. Choose it in the list, or type another name.');
  const typed = (text: string): string => folderError({ ...pick(startFolder('shared', levels), 't:'), typed: text });
  assert.equal(typed(' '), 'Type the folder.');
  assert.match(typed('Old  films'), /^Sharing cannot use this folder name\./);
  assert.equal(typed('Music'), '');
});

const status = { shares: [{ section: 'mf_1', name: 'Photos', type: 'shared' as const }], accounts: [{ name: 'anna' }] };
const draft: ShareDraft = {
  section: '',
  type: 'shared',
  folder: pick(startFolder('shared', tree), 'p:Photos'),
  name: 'Family',
  access: 'accounts',
  people: [{ key: 1, name: 'ben', isNew: true, password: 'long-enough', write: true }],
  guestWrite: false,
  show: true,
};
const person = (more: object): ShareDraft => ({ ...draft, people: draft.people.map((p) => ({ ...p, ...more })) });

test('the share gets a free name from its folder', () => {
  const start = startFolder('shared', tree);
  assert.equal(autoName('shared', pick(start, "p:Mum's photos"), status.shares), 'Mums-photos');
  assert.equal(autoName('shared', pick(start, 'p:Photos'), status.shares), 'Photos2');
  assert.equal(autoName('shared', pick(start, 'd:'), status.shares), 'Everything');
  assert.equal(autoName('tm', startFolder('tm', tree), status.shares), 'TimeMachine');
});

test('each mistake has the text of its field', () => {
  assert.deepEqual(draftErrors(draft, status), {});
  assert.deepEqual(draftErrors({ ...draft, name: 'my photos' }, status), {
    name: 'Use letters, numbers, dots, dashes or underscores. No spaces. At most 32.',
  });
  assert.deepEqual(draftErrors({ ...draft, name: 'Homes' }, status), {
    name: 'The router uses this name itself. Choose another.',
  });
  assert.deepEqual(draftErrors({ ...draft, name: 'photos' }, status), {
    name: 'Another share has this name. It can be paused. Choose another.',
  });
  assert.deepEqual(draftErrors({ ...draft, name: 'photos', section: 'mf_1' }, status), {});
  assert.deepEqual(draftErrors(person({ name: 'Ben' }), status), {
    user0: 'Use lower-case letters, numbers, dashes or underscores. Start with a letter.',
  });
  assert.deepEqual(draftErrors(person({ name: 'root' }), status), {
    user0: 'The router already uses this name. Choose another.',
  });
  assert.deepEqual(draftErrors(person({ name: 'anna' }), status), {
    user0: 'This account exists already. Choose it in the list above.',
  });
  assert.deepEqual(draftErrors(person({ password: 'short' }), status), { pw0: 'Use at least 8 characters.' });
  assert.deepEqual(draftErrors(person({ password: 'x'.repeat(65) }), status), { pw0: 'Use at most 64 characters.' });
  assert.deepEqual(draftErrors({ ...draft, people: [] }, status), { nobody: 'Choose at least one person.' });
  assert.deepEqual(draftErrors({ ...draft, people: [], access: 'guests' }, status), {});
  const twice = { key: 2, name: 'anna', isNew: false, password: '', write: false };
  assert.deepEqual(draftErrors({ ...draft, people: [twice, { ...twice, key: 3 }] }, status), {
    use1: 'This person is in the list already.',
  });
});

test('the router gets no password of a present account, and no people for guests', () => {
  const disk = { name: 'sda', id: '1 X' };
  const known = person({ name: 'anna', isNew: false, password: 'typed-before', write: false });
  assert.deepEqual(saveRequest(known, disk).people, [{ name: 'anna', write: false, password: '' }]);
  // Everybody can change files, so a level for each person has no effect.
  assert.deepEqual(saveRequest({ ...known, access: 'both', guestWrite: true }, disk).people, [
    { name: 'anna', write: true, password: '' },
  ]);
  assert.deepEqual(saveRequest({ ...draft, access: 'guests' }, disk).people, []);
  const { access, people } = saveRequest({ ...known, type: 'tm', access: 'guests' }, disk);
  assert.deepEqual([access, people], ['accounts', [{ name: 'anna', write: true, password: '' }]]);
});

test('a password that the page makes has 12 characters in three groups', () => {
  assert.match(madeUpPassword(), /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
});

test('a present share gives its choices, and says when nothing changed', () => {
  const share = {
    section: 'mf_1',
    name: 'Family',
    path: '/mnt/usb-1/Family',
    type: 'shared' as const,
    access: 'both' as const,
    people: [{ name: 'anna', write: true }],
    guestWrite: false,
    show: true,
    paused: 0,
    missing: false,
  };
  const present = draftOf(share);
  assert.equal(isSame(present, share), true);
  assert.equal(isSame({ ...present, show: false }, share), false);
  assert.equal(isSame({ ...present, people: [] }, share), false);
  assert.equal(isSame({ ...present, people: present.people.map((p) => ({ ...p, write: false })) }, share), false);
  const renewed = { ...present, people: present.people.map((p) => ({ ...p, renew: true, password: 'long-enough' })) };
  assert.equal(isSame(renewed, share), false);
  assert.equal(saveRequest(renewed, { name: '', id: '' }).people[0]?.password, 'long-enough');
  assert.deepEqual(draftErrors({ ...renewed, people: renewed.people.map((p) => ({ ...p, password: 'x' })) }, status), {
    chg0: 'Use at least 8 characters.',
  });
});
