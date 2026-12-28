// "Your own files": what a person put on the router beside its settings, and wants to keep in each
// backup and upgrade. It is OpenWrt's list /etc/sysupgrade.conf.
import { LoaderCircleIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/utils';
import { listOwnFiles, type OwnFile, ownFileError, saveOwnFiles } from './api';

/** An upgrade carries them in memory, and Restore takes no backup above 32 MB. */
const MANY_KB = 24 * 1024;

const size = (kb: number): string => (kb < 1024 ? `${String(kb)} KB` : `${(kb / 1024).toFixed(1)} MB`);

export function OwnFiles({ disabled }: { disabled: boolean }): ReactElement {
  const [files, setFiles] = useState<OwnFile[]>();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();

  useEffect(() => {
    let gone = false;
    listOwnFiles()
      .then((list) => {
        if (!gone) setFiles(list);
      })
      .catch((err: unknown) => {
        if (!gone) setFailed(errorMessage(err));
      });
    return () => {
      gone = true;
    };
  }, []);

  const save = async (paths: string[]): Promise<void> => {
    setBusy(true);
    setFailed(undefined);
    try {
      setFiles(await saveOwnFiles(paths));
      setDraft('');
    } catch (err) {
      setFailed(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const path = draft.trim();
  const wrong =
    path === '' ? undefined : files?.some((f) => f.path === path) === true ? 'It is already on the list.' : ownFileError(path);
  const total = (files ?? []).reduce((sum, f) => sum + (f.kb ?? 0), 0);
  const error = failed ?? wrong;
  return (
    <div className="mt-3 flex flex-col gap-3">
      {files !== undefined && files.length > 0 && (
        <ul className="divide-y rounded-lg border text-foreground" aria-label="Your own files">
          {files.map((f) => (
            <li key={f.path} className="flex items-center gap-3 px-3 py-1.5">
              <span className="min-w-0 flex-1 font-mono text-xs break-all">{f.path}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{f.kb === null ? 'not found' : size(f.kb)}</span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Take ${f.path} off the list`}
                disabled={disabled || busy}
                onClick={() => void save(files.filter((x) => x !== f).map((x) => x.path))}
              >
                <Trash2Icon className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {total > MANY_KB && (
        <p className="text-warning">
          {size(total)} is a lot. An upgrade holds it in the router’s memory, and Restore takes backups up to 32 MB. Keep only the
          folders you need.
        </p>
      )}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (files !== undefined && path !== '' && wrong === undefined) void save([...files.map((f) => f.path), path]);
        }}
      >
        <Input
          aria-label="File or folder to keep"
          placeholder="/root/scripts"
          className="w-64 font-mono"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          aria-invalid={wrong !== undefined}
          disabled={files === undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setFailed(undefined);
          }}
        />
        <Button
          type="submit"
          variant="outline"
          disabled={disabled || busy || files === undefined || path === '' || wrong !== undefined}
        >
          {busy ? <LoaderCircleIcon className="animate-spin" /> : <PlusIcon />} Keep this
        </Button>
      </form>
      {error !== undefined && <p className="text-destructive">{error}</p>}
    </div>
  );
}
