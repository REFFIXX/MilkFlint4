// The firmware VM's home client and PR 90's phone have the same role.
// The identity endpoint returns the source address after masquerading.
import { isIPv4 } from 'node:net';
import type { Device, Router } from './router.ts';

export function network(backend: Router['backend'], exec: Router['exec']): Pick<Router, 'online' | 'addressOf' | 'mac'> {
  const vm = backend === 'vm';
  const mac = vm
    ? { phone: '02:11:22:33:44:50', laptop: '02:11:22:33:44:51' }
    : { phone: '02:00:00:00:00:01', laptop: '02:00:00:00:00:02' };
  const url = vm ? 'http://11.22.33.1/cgi-bin/ip' : 'http://198.51.100.80/cgi-bin/address';
  const fetch = vm ? 'curl -fsS -m 4' : 'uclient-fetch -q -T 4 -O -';
  async function addressOf(device: Device): Promise<string | undefined> {
    const ns = vm && device === 'phone' ? 'home' : device;
    const result = await exec(`ip netns exec ${ns} ${fetch} ${url}`);
    if (result.code === 0 && isIPv4(result.stdout.trim())) return result.stdout.trim();

    // A refused connection or timeout only counts as offline if the namespace,
    // its route and the destination service still work.
    if (vm ? [7, 28].includes(result.code) : result.code === 4) {
      const isp = vm ? 'isp' : 'internet';
      const control = await exec(
        `ip -n ${ns} route get ${new URL(url).hostname} >/dev/null && ip netns exec ${isp} ${fetch} ${url}`,
      );
      if (control.code === 0 && isIPv4(control.stdout.trim())) return undefined;
      throw new Error(`Broken ${ns} route or ${isp} service: ${control.stderr} ${control.stdout}`);
    }
    throw new Error(`${device} probe failed (${result.code}): ${result.stderr} ${result.stdout}`);
  }
  return { mac, addressOf, online: async (device) => (await addressOf(device)) !== undefined };
}
