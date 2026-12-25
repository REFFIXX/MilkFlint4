// What the Cloudflare Tunnel page makes of the text a person pastes, and of
// the lines cloudflared writes when it cannot connect.
export const tunnelStates = ['off', 'starting', 'connected', 'failing', 'stopped'] as const;
export type TunnelState = (typeof tunnelStates)[number];

export function phaseText(state: TunnelState): string {
  switch (state) {
    case 'off':
      return 'Off';
    case 'starting':
      return 'Connecting';
    case 'connected':
      return 'Connected';
    case 'failing':
      return 'Cannot connect';
    case 'stopped':
      return 'Not running';
  }
}

/**
 * The token in the pasted text. Cloudflare's dashboard shows a whole command
 * with the token at its end, so that is accepted too. Undefined when the text
 * holds no token. The router checks what is inside it.
 */
export function tokenIn(pasted: string): string | undefined {
  // a token is base64 of a JSON object, and {" is always eyJ
  return /(?:^|[\s='"])(eyJ[A-Za-z0-9+/]{20,}={0,2})(?=$|[\s'"])/.exec(pasted)?.[1];
}

/** `Message error="reason" connIndex=0` as "Message: reason". */
export function errorText(line: string): string {
  const reason = /\serror="((?:[^"\\]|\\.)*)"/.exec(line)?.[1]?.replace(/\\(.)/g, '$1');
  const message = line.replace(/(?:\s[A-Za-z]\w*=(?:"(?:[^"\\]|\\.)*"|\S*))+$/, '').trim();
  return reason === undefined || reason === '' ? message : `${message}: ${reason}`;
}

/** What to do about an error, for the two causes a person can fix here. */
export function errorAdvice(line: string): string | undefined {
  if (/failed to get tunnel|unauthorized|invalid tunnel secret|tunnel not found/i.test(line))
    return 'Cloudflare does not accept this token. The tunnel was deleted, or its token was replaced. Copy the token again from the Cloudflare dashboard.';
  if (/lookup .*argotunnel\.com|network is unreachable|no such host/i.test(line))
    return 'The router could not find Cloudflare. Check that its internet connection and its DNS work.';
  return undefined;
}

export const refusals = ['', 'missing', 'no_token', 'bad_token', 'write'] as const;
export type Refusal = (typeof refusals)[number];

export function refusalText(refused: Exclude<Refusal, ''>): string {
  switch (refused) {
    case 'missing':
      return 'Install cloudflared first.';
    case 'no_token':
      return 'Save a tunnel token first.';
    case 'bad_token':
      return 'That is not a tunnel token. Copy it again from the Cloudflare dashboard.';
    case 'write':
      return 'The router could not save the change. Its storage may be full.';
  }
}
