// Why a package did not come back after an upgrade: `file`, `kernel`, or what apk said.
export function whyNot(reason: string): string {
  if (reason === 'file') return 'It was installed from a file. Install it again the same way.';
  if (reason === 'kernel') return 'Kernel modules only work with the firmware they were made for.';
  if (reason.includes('no such package')) return 'Its package source does not have it any more.';
  return reason === '' ? 'It could not be installed.' : reason;
}
