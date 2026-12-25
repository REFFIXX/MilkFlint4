/** What was blocked for one device, a line for each site: the most often first. */
export function bySite(items: readonly { domain: string; time: string }[]): { domain: string; count: number; last: string }[] {
  const sites = new Map<string, { domain: string; count: number; last: string }>();
  for (const i of items) {
    const s = sites.get(i.domain);
    if (s === undefined) sites.set(i.domain, { domain: i.domain, count: 1, last: i.time });
    else {
      s.count++;
      if (i.time > s.last) s.last = i.time;
    }
  }
  return [...sites.values()].sort((a, b) => (a.count === b.count ? a.domain.localeCompare(b.domain) : b.count - a.count));
}
