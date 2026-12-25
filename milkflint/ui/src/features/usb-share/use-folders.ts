import { useRef, useState } from 'react';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import {
  type FolderChoice,
  type FolderLevel,
  type FolderList,
  READING,
  chooseFolder,
  readyLevel,
  startFolder,
  targetOf,
} from './folders';
import type { ShareType } from './draft';
import { folderListSchema } from './schema';

export interface Folders {
  choice: FolderChoice;
  /**
   * Read the disk, and start again with no choice, or with the folder at this path. The router
   * mounts the disk if necessary.
   */
  read: (type: ShareType, at?: readonly string[]) => void;
  /** A person chose this value in the dropdown of this level. */
  choose: (level: number, value: string) => void;
  /** A person typed a name, or chose where the new folder goes. */
  change: (more: Partial<Pick<FolderChoice, 'name' | 'typed' | 'path'>>) => void;
  /** Ask the router for the folder that a person typed. Answers with what is wrong, or ''. */
  check: () => Promise<string>;
}

type Answer = { list: FolderList } | { error: string };

const levelOf = (answer: Answer): FolderLevel =>
  'list' in answer ? readyLevel(answer.list) : { state: 'failed', folders: [], more: false, skipped: false };

/** The folders of a disk, and the one that a person chooses. */
export function useFolders(disk: { name: string; id: string }): Folders {
  const [choice, setChoice] = useState<FolderChoice>(READING);
  const latest = useRef(0);

  const ask = async (path: readonly string[]): Promise<Answer> => {
    try {
      const args = { dev: disk.name, id: disk.id, path: path.join('/') };
      const { ok, error, ...list } = await call('milkflint.usb', 'folder_list', args, folderListSchema);
      return ok ? { list } : { error: error ?? '' };
    } catch (err) {
      return { error: errorMessage(err) };
    }
  };

  /** Forget the answer if the person did something else in the meantime. */
  const askFor = (path: readonly string[], use: (answer: Answer) => void): void => {
    const request = ++latest.current;
    void ask(path).then((answer) => {
      if (request === latest.current) use(answer);
    });
  };

  return {
    choice,
    read: (type, at) => {
      setChoice(READING);
      const request = ++latest.current;
      void (async (): Promise<FolderChoice> => {
        const answer = await ask([]);
        if (!('list' in answer)) return { ...READING, mode: 'stopped', error: answer.error };
        const start = startFolder(type, answer.list);
        if (at === undefined) return start;
        if (at.length === 0) return { ...start, kind: 'whole' };
        const levels = [...start.levels];
        if (start.mode === 'levels')
          for (let depth = 1; depth <= at.length; depth++) levels.push(levelOf(await ask(at.slice(0, depth))));
        return { ...start, levels, path: at };
      })().then((next) => {
        if (request === latest.current) setChoice(next);
      });
    },
    choose: (level, value) => {
      const next = chooseFolder(choice, level, value);
      setChoice(next);
      latest.current++;
      if (next.levels.at(-1)?.state !== 'reading') return;
      askFor(next.path, (answer) => {
        setChoice((now) => ({ ...now, levels: [...now.levels.slice(0, -1), levelOf(answer)] }));
      });
    },
    change: (more) => {
      setChoice((now) => ({ ...now, ...more }));
    },
    check: async () => {
      const answer = await ask(targetOf(choice));
      return 'list' in answer ? '' : answer.error;
    },
  };
}
