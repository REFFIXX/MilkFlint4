// Native MilkFlint settings for the upstream GL.iNet touchscreen controller.
import { ChevronDownIcon, ChevronUpIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { errorMessage } from '@/lib/utils';
import { loadLcd, reloadLcd, setLcdMode, type LcdPower } from './api';
import { movePage, pageOn, PANEL_LANGUAGES, PANEL_PAGES, type LcdForm, toChanges, validateLcd, withPage } from './model';

const IDLE_OPTIONS: readonly { value: 'on' | 'blank'; label: string; title: string }[] = [
  { value: 'on', label: 'Clock stays on', title: 'Leave the idle clock visible' },
  { value: 'blank', label: 'Turn panel dark', title: 'Switch off the backlight after inactivity' },
];

const POWER_OPTIONS: readonly { value: LcdPower; label: string; title: string }[] = [
  { value: 'on', label: 'On', title: 'Start the panel and wake the screen' },
  { value: 'off', label: 'Off', title: 'Stop the panel until something turns it on' },
  { value: 'idle', label: 'Idle', title: 'Lock the panel now' },
];

function shownPower(mode: LcdPower | undefined, running: boolean | undefined): LcdPower {
  if (mode === 'on' || mode === 'off' || mode === 'idle') return mode;
  return running === false ? 'off' : 'on';
}

export function LcdSetupPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadLcd);
  const [edit, setEdit] = useState<LcdForm>();
  const [reloadError, setReloadError] = useState<string>();
  const [modeBusy, setModeBusy] = useState(false);
  const [modeError, setModeError] = useState<string>();
  const [modeNote, setModeNote] = useState<string>();
  const form = edit ?? data?.form;

  const onApplied = useCallback(() => {
    setEdit(undefined);
    setReloadError(undefined);
    reload();
  }, [reload]);
  const { state, apply } = useApply(onApplied);
  const set = <K extends keyof LcdForm>(key: K, value: LcdForm[K]): void => {
    setEdit((current) => {
      const base = current ?? data?.form;
      return base === undefined ? undefined : { ...base, [key]: value };
    });
  };
  const validation = form === undefined ? undefined : validateLcd(form);
  const dirty = edit !== undefined && data !== undefined && JSON.stringify(edit) !== JSON.stringify(data.form);

  return (
    <>
      <PageHeader
        title="LCD Setup"
        description="Configure the Flint 4 touchscreen and its GL.iNet panel controller from MilkFlint."
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {reloadError !== undefined && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>Panel settings were saved, but the controller did not restart</AlertTitle>
            <AlertDescription>{reloadError}</AlertDescription>
          </Alert>
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || form === undefined || data === undefined ? (
          <FormSkeleton />
        ) : (
          <div className="flex flex-col gap-6">
            {data.liveStatus === undefined ? (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>Panel status is unavailable</AlertTitle>
                <AlertDescription>
                  The controller may not be installed yet. Settings can still be edited and will take effect when the GL.iNet
                  panel controller is available.
                </AlertDescription>
              </Alert>
            ) : !data.liveStatus.display_present ? (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>Touchscreen display not detected</AlertTitle>
                <AlertDescription>The DRM display device is missing. Check the Flint 4 panel drivers.</AlertDescription>
              </Alert>
            ) : (
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
                  <CardHeading
                    title="Front panel"
                    status={
                      data.liveStatus.service_running
                        ? 'Display connected · controller running'
                        : 'Display connected · controller stopped'
                    }
                  />
                  {/* Compact live preview of the Flint 4 touchscreen using theme tokens */}
                  <div
                    role="img"
                    aria-label="Touchscreen preview"
                    className="flex h-20 w-40 flex-col justify-between overflow-hidden rounded-lg border-2 border-primary/50 bg-background p-2.5 text-foreground shadow-xs transition-opacity"
                    style={{
                      opacity:
                        shownPower(data.liveStatus.mode, data.liveStatus.service_running) === 'off'
                          ? 0.2
                          : shownPower(data.liveStatus.mode, data.liveStatus.service_running) === 'idle' &&
                              form.idleMode === 'blank'
                            ? 0.2
                            : Math.max(
                                0.45,
                                Math.min(1, (Number.isFinite(form.brightness) ? form.brightness : data.form.brightness) / 100),
                              ),
                    }}
                  >
                    <div className="flex items-center justify-between text-xs font-medium tracking-wide text-primary">
                      <span>MF4</span>
                      <span className="text-success">
                        {shownPower(data.liveStatus.mode, data.liveStatus.service_running).toUpperCase()}
                      </span>
                    </div>
                    <div className="font-mono text-xs font-semibold tabular">
                      {shownPower(data.liveStatus.mode, data.liveStatus.service_running) === 'off'
                        ? 'PANEL OFF'
                        : shownPower(data.liveStatus.mode, data.liveStatus.service_running) === 'idle'
                          ? form.idleMode === 'blank'
                            ? 'PANEL DARK'
                            : 'CLOCK'
                          : `${Number.isFinite(form.brightness) ? `${String(form.brightness)}%` : '—'} · ${form.slideshow ? `${Number.isFinite(form.dwell) ? String(form.dwell) : '—'}s` : 'STATIC'}`}
                    </div>
                    <div className="flex items-center gap-1">
                      {form.pages.length > 0
                        ? form.pages.map((id) => <span key={id} className="size-1.5 rounded-full bg-warning" />)
                        : PANEL_PAGES.map((p) => (
                            <span
                              key={p.id}
                              className={
                                pageOn(form, p.id)
                                  ? 'size-1.5 rounded-full bg-warning'
                                  : 'size-1 rounded-full bg-muted-foreground/30'
                              }
                            />
                          ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent className="flex flex-col gap-1 pt-5">
                <CardHeading
                  title="Panel power"
                  description="On shows the pages. Off stops the panel. Idle locks it now. A schedule can do the same three things."
                />
                <Field
                  id="lcd-power"
                  label="Right now"
                  {...explain(
                    'On starts the panel and wakes the screen. Off stops it until you turn it on, or a schedule does. Idle locks it now: the clock stays up, or the panel goes dark, following Idle display below. A PIN, if you set one, is still required to leave that lock.',
                    ['lcd-ctl on', 'lcd-ctl off', 'lcd-ctl idle'],
                  )}
                >
                  <Segmented<LcdPower>
                    label="Panel power"
                    value={shownPower(data.liveStatus?.mode, data.liveStatus?.service_running)}
                    options={POWER_OPTIONS}
                    disabled={modeBusy}
                    onChange={(value) => {
                      if (modeBusy) return;
                      setModeBusy(true);
                      setModeError(undefined);
                      setModeNote(undefined);
                      void setLcdMode(value)
                        .then(() => {
                          setModeNote(`Front panel set to ${value.toUpperCase()}.`);
                          reload();
                        })
                        .catch((err: unknown) => {
                          setModeError(errorMessage(err));
                        })
                        .finally(() => {
                          setModeBusy(false);
                        });
                    }}
                  />
                </Field>
                {modeBusy && <p className="px-1 pb-2 text-xs text-muted-foreground">Updating panel power…</p>}
                {modeNote !== undefined && <p className="px-1 pb-2 text-xs text-success">{modeNote}</p>}
                {modeError !== undefined && (
                  <Alert variant="destructive" className="mt-2">
                    <TriangleAlertIcon />
                    <AlertTitle>Couldn’t change panel power</AlertTitle>
                    <AlertDescription>{modeError}</AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>

            <div className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardContent className="flex flex-col gap-1 pt-5">
                  <CardHeading title="Display behaviour" description="Brightness and what the panel does while idle." />
                  <Field
                    id="lcd-brightness"
                    label="Brightness"
                    {...explain('Panel brightness as a percentage. The upstream controller supports 10–100%.', [
                      'glinet_panel.panel.brightness',
                    ])}
                  >
                    <Input
                      id="lcd-brightness"
                      type="number"
                      min={10}
                      max={100}
                      className="w-28"
                      value={Number.isNaN(form.brightness) ? '' : form.brightness}
                      onChange={(event) => {
                        const raw = event.target.value;
                        if (raw === '') {
                          set('brightness', Number.NaN);
                          return;
                        }
                        const value = Number(raw);
                        if (Number.isFinite(value)) set('brightness', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-auto-lock"
                    label="Idle after"
                    {...explain(
                      'Minutes without a touchscreen tap before the panel enters its idle state. Range: 1–30 minutes.',
                      ['glinet_panel.panel.auto_lock'],
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        id="lcd-auto-lock"
                        type="number"
                        min={1}
                        max={30}
                        className="w-28"
                        value={Number.isNaN(form.autoLock) ? '' : form.autoLock}
                        onChange={(event) => {
                          const raw = event.target.value;
                          if (raw === '') {
                            set('autoLock', Number.NaN);
                            return;
                          }
                          const value = Number(raw);
                          if (Number.isFinite(value)) set('autoLock', value);
                        }}
                      />
                      <span className="text-sm text-muted-foreground">minutes</span>
                    </div>
                  </Field>
                  <Field
                    id="lcd-idle-mode"
                    label="Idle display"
                    {...explain('Choose whether the clock remains visible or the backlight turns off after the idle timer.', [
                      'glinet_panel.panel.idle_mode',
                    ])}
                  >
                    <Segmented<'on' | 'blank'>
                      label="Idle display"
                      value={form.idleMode}
                      options={IDLE_OPTIONS}
                      onChange={(value) => {
                        set('idleMode', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-slideshow"
                    label="Slideshow"
                    {...explain(
                      'Off unless you turn it on, including after an upgrade, so a panel that was sitting still stays still. On, the panel moves to the next enabled page after the pause below, and only while a page is already on screen. The idle clock, a dark panel, a PIN prompt, and an open detail stay where they are.',
                      ['glinet_panel.panel.slideshow'],
                    )}
                  >
                    <Switch
                      id="lcd-slideshow"
                      checked={form.slideshow}
                      onCheckedChange={(value) => {
                        set('slideshow', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-dwell"
                    label="Slideshow pause"
                    {...explain(
                      'How long each page stays before the next one, from 3 to 60 seconds. Eight seconds is the usual pause.',
                      ['glinet_panel.panel.dwell'],
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        id="lcd-dwell"
                        type="number"
                        min={3}
                        max={60}
                        className="w-28"
                        value={Number.isNaN(form.dwell) ? '' : form.dwell}
                        onChange={(event) => {
                          const raw = event.target.value;
                          if (raw === '') {
                            set('dwell', Number.NaN);
                            return;
                          }
                          const value = Number(raw);
                          if (Number.isFinite(value)) set('dwell', value);
                        }}
                      />
                      <span className="text-sm text-muted-foreground">seconds</span>
                    </div>
                  </Field>
                  <Field
                    id="lcd-background"
                    label="Background pattern"
                    {...explain('Choose one of eight subtle background patterns, or use 0 for a plain black background.', [
                      'glinet_panel.panel.background',
                    ])}
                  >
                    <Input
                      id="lcd-background"
                      type="number"
                      min={0}
                      max={8}
                      className="w-28"
                      value={Number.isNaN(form.background) ? '' : form.background}
                      onChange={(event) => {
                        const raw = event.target.value;
                        if (raw === '') {
                          set('background', Number.NaN);
                          return;
                        }
                        const value = Number(raw);
                        if (Number.isFinite(value)) set('background', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-opacity"
                    label="List background opacity"
                    {...explain(
                      'How much the panel background shows through behind lists. 100 is half opaque; remove the setting for a solid card.',
                      ['glinet_panel.panel.list_opacity'],
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        id="lcd-opacity"
                        type="number"
                        min={0}
                        max={100}
                        className="w-28"
                        value={form.listOpacity ?? ''}
                        onChange={(event) => {
                          const raw = event.target.value;
                          if (raw === '') {
                            set('listOpacity', null);
                            return;
                          }
                          const value = Number(raw);
                          if (Number.isFinite(value)) set('listOpacity', value);
                        }}
                      />
                      <span className="text-sm text-muted-foreground">%</span>
                    </div>
                  </Field>
                  <Field
                    id="lcd-scroll"
                    label="Smooth scrolling"
                    {...explain('When enabled, lists follow a finger swipe. Turn this off for page-by-page scrolling.', [
                      'glinet_panel.panel.scroll',
                    ])}
                  >
                    <Switch
                      id="lcd-scroll"
                      checked={form.scroll}
                      onCheckedChange={(value) => {
                        set('scroll', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-tests"
                    label="Developer pages"
                    {...explain(
                      'Adds touch, font, and colour test screens to the physical panel. Leave this off for everyday use.',
                      ['glinet_panel.panel.test_pages'],
                    )}
                  >
                    <Switch
                      id="lcd-tests"
                      checked={form.testPages}
                      onCheckedChange={(value) => {
                        set('testPages', value);
                      }}
                    />
                  </Field>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="flex flex-col gap-1 pt-5">
                  <CardHeading title="Touchscreen pages" description="Choose which screens appear and their swipe order." />
                  <Field
                    id="lcd-pages"
                    label="Pages"
                    {...explain(
                      'Wi-Fi QR codes may reveal network credentials to someone near the router. Wi-Fi switches and reboot are physical controls.',
                      ['glinet_panel.panel.pages'],
                    )}
                  >
                    <ul className="flex w-full flex-col gap-1.5" aria-label="Touchscreen pages">
                      {[...form.pages, ...PANEL_PAGES.map((page) => page.id).filter((id) => !form.pages.includes(id))].map(
                        (id) => {
                          const page = PANEL_PAGES.find((item) => item.id === id);
                          if (page === undefined) return null;
                          const enabled = pageOn(form, id);
                          const index = form.pages.indexOf(id);
                          return (
                            <li key={id} className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5">
                              <Switch
                                id={`lcd-page-${id}`}
                                checked={enabled}
                                aria-label={page.label}
                                onCheckedChange={(value) => {
                                  setEdit(withPage(form, id, value));
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <label htmlFor={`lcd-page-${id}`} className="text-sm font-medium">
                                  {page.label}
                                </label>
                                <p className="text-xs text-muted-foreground">{page.help}</p>
                              </div>
                              <div className="flex shrink-0 gap-0.5">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  disabled={!enabled || index <= 0}
                                  aria-label={`Move ${page.label} earlier`}
                                  onClick={() => {
                                    setEdit(movePage(form, id, -1));
                                  }}
                                >
                                  <ChevronUpIcon className="size-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  disabled={!enabled || index < 0 || index >= form.pages.length - 1}
                                  aria-label={`Move ${page.label} later`}
                                  onClick={() => {
                                    setEdit(movePage(form, id, 1));
                                  }}
                                >
                                  <ChevronDownIcon className="size-4" />
                                </Button>
                              </div>
                            </li>
                          );
                        },
                      )}
                    </ul>
                  </Field>
                  <Field
                    id="lcd-language"
                    label="Weather and date language"
                    {...explain('The weather, the days and the date on the panel. The other pages of the panel are in English.', [
                      'glinet_panel.panel.language',
                    ])}
                  >
                    <Select
                      value={form.language}
                      onValueChange={(v) => {
                        set('language', v);
                      }}
                    >
                      <SelectTrigger id="lcd-language" className="w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PANEL_LANGUAGES.map(([code, name]) => (
                          <SelectItem key={code} value={code}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  {form.pages.includes('weather') && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        id="lcd-latitude"
                        label="Weather latitude"
                        {...explain('Latitude from −90 to 90. Weather is hidden when either coordinate is blank.', [
                          'glinet_panel.panel.latitude',
                        ])}
                      >
                        <Input
                          id="lcd-latitude"
                          inputMode="decimal"
                          placeholder="e.g. 55.68"
                          value={form.latitude}
                          onChange={(event) => {
                            set('latitude', event.target.value);
                          }}
                        />
                      </Field>
                      <Field
                        id="lcd-longitude"
                        label="Weather longitude"
                        {...explain(
                          'Longitude from −180 to 180. These coordinates are sent to the weather provider by the panel app.',
                          ['glinet_panel.panel.longitude'],
                        )}
                      >
                        <Input
                          id="lcd-longitude"
                          inputMode="decimal"
                          placeholder="e.g. 12.57"
                          value={form.longitude}
                          onChange={(event) => {
                            set('longitude', event.target.value);
                          }}
                        />
                      </Field>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="xl:col-span-2">
                <CardContent className="flex flex-col gap-1 pt-5">
                  <CardHeading title="Panel lock" description="Require a PIN when someone leaves the locked panel screen." />
                  <Field
                    id="lcd-pin-enabled"
                    label="Require a six-digit PIN"
                    {...explain(
                      'The PIN is stored on the router and never shown back in MilkFlint. Enter a new PIN to replace it.',
                      ['glinet_panel.panel.pin'],
                    )}
                  >
                    <Switch
                      id="lcd-pin-enabled"
                      checked={form.pinEnabled}
                      onCheckedChange={(value) => {
                        set('pinEnabled', value);
                      }}
                    />
                  </Field>
                  {form.pinEnabled && (
                    <Field
                      id="lcd-pin"
                      label={form.pinIsSet ? 'Replace PIN (optional)' : 'Six-digit PIN'}
                      {...explain('The panel accepts exactly six digits. Leave blank to keep the current PIN.', [
                        'glinet_panel.panel.pin',
                      ])}
                    >
                      <Input
                        id="lcd-pin"
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={6}
                        pattern="[0-9]{6}"
                        className="w-40"
                        value={form.pinValue}
                        onChange={(event) => {
                          set('pinValue', event.target.value.replace(/\D/g, '').slice(0, 6));
                        }}
                      />
                    </Field>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
        {validation !== undefined && form !== undefined && <p className="text-sm text-destructive">{validation}</p>}
      </div>

      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={validation !== undefined}
        onSave={() => {
          if (form === undefined || data === undefined || validation !== undefined) return;
          void apply(toChanges(form, data.sections), { after: reloadLcd });
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}
