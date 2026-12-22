// Reads live CSS theme variables from document.documentElement so the 3D globe
// and device pipeline follow Monokai milk (and every other MilkFlint theme)
// automatically, with zero hard-coded colour literals.
export interface TrafficPalette {
  bg: string;
  card: string;
  popover: string;
  fg: string;
  muted: string;
  border: string;
  primary: string;
  web: string;
  quic: string;
  dns: string;
  probe: string;
  success: string;
  warning: string;
  grid: string;
  white: string;
}

function token(styles: CSSStyleDeclaration, name: string): string {
  return styles.getPropertyValue(name).trim();
}

export function readTrafficPalette(): TrafficPalette {
  const styles = getComputedStyle(document.documentElement);
  return {
    bg: token(styles, '--background'),
    card: token(styles, '--card'),
    popover: token(styles, '--popover'),
    fg: token(styles, '--foreground'),
    muted: token(styles, '--muted-foreground'),
    border: token(styles, '--border'),
    primary: token(styles, '--primary'),
    web: token(styles, '--chart-2'),
    quic: token(styles, '--chart-3'),
    dns: token(styles, '--chart-4'),
    probe: token(styles, '--destructive'),
    success: token(styles, '--success'),
    warning: token(styles, '--warning'),
    grid: token(styles, '--chart-grid'),
    white: token(styles, '--primary-foreground'),
  };
}

export function withAlpha(color: string, pct: number): string {
  return `color-mix(in srgb, ${color} ${String(Math.round(pct))}%, transparent)`;
}
