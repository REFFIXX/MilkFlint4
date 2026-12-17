/** A tunnel with no WireGuard key is `not_configured`. Connect is what registers that key.
 * Login and choosing an account still have to happen first. */
export function tunnelCanConnect(tunnel: { action_required?: string | null | undefined }): boolean {
  return tunnel.action_required !== 'login' && tunnel.action_required !== 'set_account';
}
