// What the Tailscale page shows from the router's status. The login link is
// only opened when it is an https URL, so a stray line from the daemon
// cannot become the address of the button.
export const tailscaleStates = ['off', 'starting', 'login', 'connected', 'stopped'] as const;
export type TailscaleState = (typeof tailscaleStates)[number];

export function phaseText(state: TailscaleState): string {
  switch (state) {
    case 'off':
      return 'Off';
    case 'starting':
      return 'Starting';
    case 'login':
      return 'Waiting for sign-in';
    case 'connected':
      return 'Connected';
    case 'stopped':
      return 'Stopped';
  }
}

/** An https login link, or nothing when the text is not one. */
export function authUrl(raw: string): string | undefined {
  if (!/^https:\/\/\S+$/.test(raw)) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}
