/** A tunnel with no WireGuard key is `not_configured`. Connect is what registers that key.
 * Login, choosing an account, and (for AirVPN) selecting a device still have to happen first. */
export function tunnelCanConnect(
  tunnel: { action_required?: string | null | undefined; provider?: string | null | undefined; state?: string | undefined },
  settings?: { provider_options?: Record<string, string> | undefined },
): boolean {
  return tunnelConnectBlockReason(tunnel, settings) === undefined;
}

export function tunnelConnectBlockReason(
  tunnel: { action_required?: string | null | undefined; provider?: string | null | undefined; state?: string | undefined },
  settings?: { provider_options?: Record<string, string> | undefined },
): string | undefined {
  if (tunnel.action_required === 'login') return 'Sign in to this provider account before connecting.';
  if (tunnel.action_required === 'set_account') return 'Assign a provider account to this tunnel before connecting.';
  if (
    tunnel.provider === 'airvpn' &&
    tunnel.state === 'not_configured' &&
    settings !== undefined &&
    (settings.provider_options?.['device'] ?? '').trim() === ''
  ) {
    return 'Choose an AirVPN device in Tunnel settings and save before connecting.';
  }
  return undefined;
}
