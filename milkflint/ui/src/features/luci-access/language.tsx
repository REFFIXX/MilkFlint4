// LuCI's language. Its texts are packages of OpenWrt, so choosing one the
// router does not have yet downloads it, in the background.
import { LoaderCircleIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { z } from 'zod';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { usePoll } from '@/hooks/use-poll';
import { call } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';
import { LUCI_LANGUAGES } from './languages';

const languageSchema = z.object({ code: z.string(), busy: z.boolean(), error: z.string().default('') });

export function LanguageField(): ReactElement {
  const { data, refresh } = usePoll(() => call('milkflint.luci', 'language', {}, languageSchema), 3000);
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState('');

  async function choose(code: string): Promise<void> {
    setChosen(code);
    setError('');
    try {
      const r = await call('milkflint.luci', 'set_language', { code }, languageSchema);
      if (r.error !== '') setError(r.error);
      refresh();
    } catch (e) {
      setError(errorMessage(e));
      setChosen(undefined);
    }
  }

  const busy = data?.busy === true;
  const failed =
    error !== '' ? error : data !== undefined && data.error !== '' ? `Could not get this language. ${data.error}` : '';
  const code = busy ? (chosen ?? data.code) : (data?.code ?? 'auto');
  return (
    <Field
      id="luci-language"
      label="LuCI language"
      {...explain(
        'The language of LuCI and its apps. The router downloads it from OpenWrt, so it has to be online. After a firmware upgrade, the language comes back if Put my packages back is on under Software & Packages. MilkFlint4 itself stays in English.',
        ['luci.main.lang'],
      )}
      error={failed !== '' ? failed : undefined}
    >
      <div className="flex items-center gap-2">
        {busy && <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" aria-label="Downloading the language" />}
        <Select value={code} disabled={busy || data === undefined} onValueChange={(v) => void choose(v)}>
          <SelectTrigger id="luci-language" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Same as the browser</SelectItem>
            <SelectItem value="en">English</SelectItem>
            {LUCI_LANGUAGES.map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </Field>
  );
}
