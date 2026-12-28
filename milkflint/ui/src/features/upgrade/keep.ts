// Whether an upgrade keeps the settings, to start with. Upgrading from an
// earlier MilkFlint keeps them (the release notes say so); coming from or
// going to another firmware starts afresh. The router's check of the image
// (rpcd's validate_firmware_image, sysupgrade --test) says whether it fits
// and whether it can keep settings, not which firmware it is, so that is
// told from the file's name: MilkFlint's images are named
// milkflint-<version>-…-sysupgrade.bin. Anything the name doesn't settle
// keeps nothing unless the user turns keeping on.
// No imports from the app, so the tests (ui/tests) load it as it is.

export type ImageKind = 'milkflint' | 'openwrt' | 'glinet' | 'unknown';

/** Which firmware an image is, from its file name. */
export function imageKind(name: string): ImageKind {
  const n = name.trim().toLowerCase();
  if (n.includes('milkflint')) return 'milkflint';
  // GL.iNet's own: openwrt-be14000-4.7.0-….bin.
  // Stock OpenWrt names the model after the target (openwrt-25.12.0-mediatek-filogic-glinet_gl-be14000-…).
  if (/^(?:openwrt-)?(?:gl-)?be14000-\d+\.\d+/.test(n)) return 'glinet';
  if (n.startsWith('openwrt-')) return 'openwrt';
  return 'unknown';
}

export interface KeepChoice {
  /** what the switch starts at */
  keep: boolean;
  /** the image can keep settings at all */
  allowed: boolean;
  kind: ImageKind;
  /** why it starts where it does, one sentence */
  reason: string;
}

/**
 * Keeping settings, to start with, for an image of this name. `running` is
 * the firmware the router runs now (board's release.distribution, "MilkFlint" / "MilkFlint4"),
 * undefined while it isn't known; `allowBackup` is the image check's
 * allow_backup.
 */
export function keepChoice({
  running,
  image,
  allowBackup,
  addon = false,
}: {
  running: string | undefined;
  image: string;
  allowBackup: boolean | undefined;
  /** MilkUI on someone's own OpenWrt: an image of OpenWrt is the ordinary upgrade. */
  addon?: boolean;
}): KeepChoice {
  const kind = imageKind(image);
  if (allowBackup === false) return { keep: false, allowed: false, kind, reason: 'This image can’t keep the current settings.' };
  if (addon) {
    return kind === 'openwrt' && running === 'OpenWrt'
      ? {
          keep: true,
          allowed: true,
          kind,
          reason: 'An OpenWrt image on OpenWrt keeps your settings. MilkUI comes back by itself when the router is online.',
        }
      : {
          keep: false,
          allowed: true,
          kind,
          reason: 'The file name doesn’t say that this is OpenWrt. Turn this on if you know that your settings fit.',
        };
  }
  const fromMilkFlint = running?.trim().toLowerCase().startsWith('milkflint') === true;
  if (!fromMilkFlint) {
    return {
      keep: false,
      allowed: true,
      kind,
      reason:
        running === undefined
          ? 'Couldn’t read the router’s current firmware, so settings are erased unless you turn this on.'
          : `The router runs ${running} now, not MilkFlint. Start the new firmware with factory settings.`,
    };
  }
  switch (kind) {
    case 'milkflint':
      return { keep: true, allowed: true, kind, reason: 'Upgrading from MilkFlint to a MilkFlint image keeps your settings.' };
    case 'openwrt':
      return {
        keep: false,
        allowed: true,
        kind,
        reason: 'MilkFlint’s settings may not suit stock OpenWrt, so it starts with factory settings.',
      };
    case 'glinet':
      return {
        keep: false,
        allowed: true,
        kind,
        reason: 'MilkFlint’s settings may not suit GL.iNet firmware, so it starts with factory settings.',
      };
    case 'unknown':
      return {
        keep: false,
        allowed: true,
        kind,
        reason: 'The file name doesn’t say which firmware this is. Turn this on if it’s a MilkFlint image.',
      };
  }
}

/** What an upgrade that erases the settings leaves the router as. */
export function erasedText(kind: ImageKind): string {
  return kind === 'glinet'
    ? 'The router comes back with GL.iNet’s own factory settings.'
    : 'The router comes back at http://192.168.1.1/ with no admin password and Wi-Fi off. Only a device on a cable can sign in.';
}
