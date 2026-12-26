// Two radios on one band, as a tri-band router has them: "5 GHz (1)" and "5 GHz (2)" on every page.

/** Its place among the radios of its band, from 1; undefined when it is the only one. */
export function twinOf(radios: readonly { name: string; band: string }[], name: string): number | undefined {
  const own = radios.find((r) => r.name === name);
  const same = radios.filter((r) => r.band === own?.band);
  return own === undefined || same.length < 2 ? undefined : same.indexOf(own) + 1;
}

export function withTwin(label: string, twin: number | undefined): string {
  return twin === undefined ? label : `${label} (${String(twin)})`;
}
