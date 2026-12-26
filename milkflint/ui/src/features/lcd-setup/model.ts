// Settings supported by OpenWrt's glinet-panel-ui controller, presented in
// MilkFlint. Keep the upstream UCI schema and its safe ranges explicit here.
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';

export type PanelPageId =
  | 'traffic'
  | 'weather'
  | 'wifi'
  | 'wifitoggles'
  | 'radio'
  | 'qrcodes'
  | 'clients'
  | 'interfaces'
  | 'ports'
  | 'system'
  | 'brightness'
  | 'reboot';
export type IdleMode = 'on' | 'blank';

export const PANEL_PAGES: readonly { id: PanelPageId; label: string; help: string }[] = [
  { id: 'traffic', label: 'Traffic', help: 'Live upload and download activity.' },
  { id: 'weather', label: 'Weather', help: 'Current conditions and forecast for the coordinates below.' },
  { id: 'wifi', label: 'Wi-Fi networks', help: 'Wireless network names and their status.' },
  { id: 'wifitoggles', label: 'Wi-Fi switches', help: 'Lets someone at the router turn wireless networks on or off.' },
  { id: 'radio', label: 'Radios', help: 'Radio band and channel information.' },
  { id: 'qrcodes', label: 'Wi-Fi QR codes', help: 'Displays QR codes that can reveal wireless credentials to nearby people.' },
  {
    id: 'clients',
    label: 'Connected devices',
    help: 'Wi-Fi devices currently connected, with names from DHCP. The panel shows this page while the DHCP snoop service is running.',
  },
  { id: 'interfaces', label: 'Interfaces', help: 'Network interface addresses and link state.' },
  { id: 'ports', label: 'Ethernet ports', help: 'Wired port link status and negotiated speed.' },
  { id: 'system', label: 'System', help: 'Router load, memory, uptime, and temperature.' },
  { id: 'brightness', label: 'Brightness', help: 'A touchscreen brightness control.' },
  { id: 'reboot', label: 'Reboot', help: 'Allows a physical reboot from the touchscreen.' },
];

/** The languages of /usr/share/milkflint/lcd/languages.json on the router. */
export const PANEL_LANGUAGES: readonly (readonly [code: string, name: string])[] = [
  ['en', 'English'],
  ['da', 'Dansk'],
  ['de', 'Deutsch'],
  ['nl', 'Nederlands'],
  ['no', 'Norsk'],
  ['sv', 'Svenska'],
  ['fi', 'Suomi'],
  ['fr', 'Français'],
  ['es', 'Español'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
  ['pl', 'Polski'],
  ['cs', 'Čeština'],
  ['sk', 'Slovenčina'],
  ['hu', 'Magyar'],
  ['ro', 'Română'],
  ['tr', 'Türkçe'],
  ['ru', 'Русский'],
  ['uk', 'Українська'],
  ['bg', 'Български'],
];

export interface LcdForm {
  brightness: number;
  autoLock: number;
  idleMode: IdleMode;
  background: number;
  /** 0–100, or null when the option is absent. Absent is a solid card. */
  listOpacity: number | null;
  scroll: boolean;
  testPages: boolean;
  latitude: string;
  longitude: string;
  /** Of the weather and the date. */
  language: string;
  /** Enabled physical panel pages, in swipe order. */
  pages: PanelPageId[];
  /** Advance those pages on its own. Off unless the panel section says so. */
  slideshow: boolean;
  /** Seconds each page stays up, 3–60. */
  dwell: number;
  pinEnabled: boolean;
  pinIsSet: boolean;
  /** A replacement PIN typed in this session; the stored PIN is never returned. */
  pinValue: string;
}

export const defaults: LcdForm = {
  brightness: 100,
  autoLock: 5,
  idleMode: 'on',
  background: 7,
  listOpacity: null,
  scroll: true,
  testPages: false,
  latitude: '',
  longitude: '',
  language: 'en',
  pages: PANEL_PAGES.map((page) => page.id),
  slideshow: false,
  dwell: 8,
  pinEnabled: false,
  pinIsSet: false,
  pinValue: '',
};

const validPage = (v: string): v is PanelPageId => PANEL_PAGES.some((page) => page.id === v);
const clamp = (n: number, min: number, max: number, fallback: number): number =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;

/** A saved 0–100. Missing, blank, or out of range is a solid card (the panel's cover). */
function opacityOf(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n);
}

/** A pause the panel will honour. Anything else is the usual 8 seconds, same as the controller. */
function dwellOf(raw: string | undefined): number {
  const n = Number(raw ?? defaults.dwell);
  if (!Number.isFinite(n) || n < 3 || n > 60) return defaults.dwell;
  return Math.round(n);
}

/** Parse the anonymous upstream panel section without ever exposing its PIN. */
export function parseLcd(section: Section | undefined): LcdForm {
  if (section === undefined) return { ...defaults, pages: [...defaults.pages] };
  const rawPages = list(section, 'pages').filter(validPage);
  const rawIdle = str(section, 'idle_mode');
  return {
    brightness: clamp(Number(str(section, 'brightness') ?? defaults.brightness), 10, 100, defaults.brightness),
    autoLock: clamp(Number(str(section, 'auto_lock') ?? defaults.autoLock), 1, 30, defaults.autoLock),
    idleMode: rawIdle === 'blank' ? 'blank' : 'on',
    background: clamp(Number(str(section, 'background') ?? defaults.background), 0, 8, defaults.background),
    listOpacity: opacityOf(str(section, 'list_opacity')),
    scroll: bool(section, 'scroll', true),
    testPages: bool(section, 'test_pages'),
    latitude: str(section, 'latitude') ?? '',
    longitude: str(section, 'longitude') ?? '',
    language: PANEL_LANGUAGES.some(([code]) => code === str(section, 'language')) ? (str(section, 'language') ?? 'en') : 'en',
    pages: rawPages.length > 0 ? rawPages : [...defaults.pages],
    slideshow: str(section, 'slideshow') === '1',
    dwell: dwellOf(str(section, 'dwell')),
    pinEnabled: str(section, 'pin') !== undefined,
    pinIsSet: str(section, 'pin') !== undefined,
    pinValue: '',
  };
}

export function pageOn(form: LcdForm, id: PanelPageId): boolean {
  return form.pages.includes(id);
}

export function withPage(form: LcdForm, id: PanelPageId, on: boolean): LcdForm {
  if (on === pageOn(form, id)) return form;
  const pages = on ? [...form.pages, id] : form.pages.filter((page) => page !== id);
  return { ...form, pages };
}

export function movePage(form: LcdForm, id: PanelPageId, direction: -1 | 1): LcdForm {
  const index = form.pages.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= form.pages.length) return form;
  const pages = [...form.pages];
  const here = pages[index];
  const there = pages[target];
  if (here === undefined || there === undefined) return form;
  pages[index] = there;
  pages[target] = here;
  return { ...form, pages };
}

function coordinate(value: string, min: number, max: number): boolean {
  if (value.trim() === '') return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max;
}

export function validateLcd(form: LcdForm): string | undefined {
  if (form.pages.length === 0) return 'Keep at least one touchscreen page enabled.';
  if (!Number.isInteger(form.brightness) || form.brightness < 10 || form.brightness > 100) {
    return 'Brightness must be a whole number from 10 to 100%.';
  }
  if (!Number.isInteger(form.autoLock) || form.autoLock < 1 || form.autoLock > 30) {
    return 'Idle timer must be a whole number from 1 to 30 minutes.';
  }
  if (!Number.isInteger(form.dwell) || form.dwell < 3 || form.dwell > 60) {
    return 'Slideshow pause is 3 to 60 seconds.';
  }
  if (!Number.isInteger(form.background) || form.background < 0 || form.background > 8) {
    return 'Background pattern must be a whole number from 0 to 8.';
  }
  if (form.listOpacity !== null && (!Number.isInteger(form.listOpacity) || form.listOpacity < 0 || form.listOpacity > 100)) {
    return 'List background opacity must be a whole number from 0 to 100%.';
  }
  if (form.pages.includes('weather')) {
    const latitudeSet = form.latitude.trim() !== '';
    const longitudeSet = form.longitude.trim() !== '';
    if (
      latitudeSet !== longitudeSet ||
      (latitudeSet && !coordinate(form.latitude, -90, 90)) ||
      (longitudeSet && !coordinate(form.longitude, -180, 180))
    ) {
      return 'Weather needs a valid latitude (−90 to 90) and longitude (−180 to 180).';
    }
  }
  if (form.pinEnabled && !form.pinIsSet && !/^\d{6}$/.test(form.pinValue)) {
    return 'Enter a six-digit PIN to enable the panel lock.';
  }
  if (form.pinValue !== '' && !/^\d{6}$/.test(form.pinValue)) return 'Use exactly six digits for the panel PIN.';
  return undefined;
}

/** UCI changes to the first upstream `config panel` section. */
export function toChanges(form: LcdForm, sections: readonly Section[]): Change[] {
  const section = sections.find((item) => item['.type'] === 'panel');
  const values: Record<string, string | string[]> = {
    brightness: String(clamp(form.brightness, 10, 100, defaults.brightness)),
    auto_lock: String(clamp(form.autoLock, 1, 30, defaults.autoLock)),
    idle_mode: form.idleMode,
    background: String(clamp(form.background, 0, 8, defaults.background)),
    scroll: form.scroll ? '1' : '0',
    test_pages: form.testPages ? '1' : '0',
    slideshow: form.slideshow ? '1' : '0',
    dwell: String(clamp(form.dwell, 3, 60, defaults.dwell)),
    pages: form.pages,
  };
  const nextLatitude = form.latitude.trim();
  const nextLongitude = form.longitude.trim();
  // English is what the panel says without this option
  if (form.language !== 'en' || (section !== undefined && str(section, 'language') !== undefined))
    values['language'] = form.language;
  if (nextLatitude !== '') values['latitude'] = nextLatitude;
  if (nextLongitude !== '') values['longitude'] = nextLongitude;
  if (form.listOpacity !== null) values['list_opacity'] = String(clamp(form.listOpacity, 0, 100, 0));

  const changes: Change[] = [
    section === undefined
      ? { op: 'add', config: 'glinet_panel', type: 'panel', name: 'panel', values }
      : { op: 'set', config: 'glinet_panel', section: section['.name'], values },
  ];
  if (section !== undefined) {
    const unset = ['latitude', 'longitude', 'list_opacity'].filter((key) => {
      const desired =
        key === 'latitude' ? nextLatitude : key === 'longitude' ? nextLongitude : form.listOpacity === null ? '' : 'set';
      return desired === '' && section[key] !== undefined;
    });
    if (unset.length > 0) changes.push({ op: 'unset', config: 'glinet_panel', section: section['.name'], options: unset });
    const oldPin = str(section, 'pin');
    if (!form.pinEnabled && oldPin !== undefined) {
      changes.push({ op: 'unset', config: 'glinet_panel', section: section['.name'], options: ['pin'] });
    } else if (form.pinEnabled && form.pinValue !== '') {
      changes.push({ op: 'set', config: 'glinet_panel', section: section['.name'], values: { pin: form.pinValue } });
    }
  } else if (form.pinEnabled && form.pinValue !== '') {
    changes.push({ op: 'set', config: 'glinet_panel', section: 'panel', values: { pin: form.pinValue } });
  }
  return changes;
}
