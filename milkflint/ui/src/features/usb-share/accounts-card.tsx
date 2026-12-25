// The accounts for shares, and which shares use them.
import type { ReactElement } from 'react';
import { Card } from '@/components/ui/card';
import { ACCOUNTS_TITLE, usersOf } from './model';
import { LinkButton } from './parts';
import type { SavedShare } from './schema';

export function AccountsCard({
  accounts,
  shares,
  locked,
  onRemove,
}: {
  accounts: readonly string[];
  shares: readonly SavedShare[];
  locked: boolean;
  onRemove: (account: string) => void;
}): ReactElement {
  const use = (share: SavedShare, account: string): string => {
    if (share.paused !== 0) return 'paused';
    if (share.type === 'tm') return 'backups';
    return share.people.some((person) => person.name === account && person.write) ? 'can change files' : 'can only read';
  };
  return (
    <Card aria-labelledby={ACCOUNTS_TITLE} className="p-4 text-sm min-[701px]:p-5">
      <h2 id={ACCOUNTS_TITLE} tabIndex={-1} className="text-base font-medium">
        Accounts
      </h2>
      <ul className="grid gap-2">
        {accounts.map((account) => {
          const used = usersOf(shares, account);
          return (
            <li key={account} className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2.5 border-t pt-3.5">
              <span className="min-w-0 break-words">
                <b>{account}</b>{' '}
                <span className="text-muted-foreground">
                  ·{' '}
                  {used.length === 0
                    ? 'Not used by a share'
                    : used.map((share) => `${share.name} (${use(share, account)})`).join(', ')}
                </span>
              </span>
              <LinkButton
                aria-label={`Remove the account ${account}`}
                disabled={locked}
                onClick={() => {
                  onRemove(account);
                }}
              >
                Remove
              </LinkButton>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
