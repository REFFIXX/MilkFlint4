// Share names and paths the USB page will write into samba4. Kept pure so
// the rules can be tested without a router.

export interface UsbShare {
  name: string;
  path: string;
  readOnly: boolean;
  guest: boolean;
}

const NAME = /^[A-Za-z0-9._-]{1,32}$/;

/** Why a share cannot be saved, or undefined when it is fine. */
export function shareError(share: UsbShare): string | undefined {
  if (!NAME.test(share.name)) return 'Use a short name: letters, numbers, dot, dash or underscore.';
  if (!share.path.startsWith('/mnt/')) return 'The folder has to be on a USB disk, under /mnt/.';
  if (share.path.includes('..')) return 'The folder cannot step out of /mnt/.';
  return undefined;
}

/** OpenWrt samba4 options for one share. */
export function sambaValues(share: UsbShare): Record<string, string> {
  return {
    name: share.name,
    path: share.path,
    read_only: share.readOnly ? 'yes' : 'no',
    guest_ok: share.guest ? 'yes' : 'no',
    create_mask: '0664',
    dir_mask: '0775',
  };
}
