// A shell of the router, in Monokai colours. xterm.js draws it, and shell.ts talks to the router.
import '@xterm/xterm/css/xterm.css';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import {
  AArrowDownIcon,
  AArrowUpIcon,
  ArrowDownIcon,
  ClipboardPasteIcon,
  CopyIcon,
  EraserIcon,
  Maximize2Icon,
  Minimize2Icon,
  PowerIcon,
  TypeIcon,
} from 'lucide-react';
import { type ComponentProps, type CSSProperties, type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { PopOut } from '@/components/pop-out';
import { copyText } from '@/lib/copy-text';
import { cn } from '@/lib/utils';
import { terminalTheme, terminalVars } from '@/theme/terminal';
import { fontStack, savedFont, saveFont } from './font';
import { glide } from './glide';
import { Shell, type ShellState } from './shell';

const TEXT_SIZE = 'milkflint.terminal.text';
const SMALLEST = 10;
const LARGEST = 22;

const STATES: Record<ShellState, { text: string; dot: string }> = {
  opening: { text: 'Opening', dot: 'bg-[var(--term-yellow)] motion-safe:animate-pulse' },
  open: { text: 'Connected', dot: 'bg-[var(--term-green)]' },
  lost: { text: 'No answer from the router', dot: 'bg-[var(--term-orange)] motion-safe:animate-pulse' },
  ended: { text: 'Closed', dot: 'bg-[var(--term-pink)]' },
};

/** For a phone, whose keyboard lacks them. */
const KEYS: readonly { name: string; text: string; says?: string; arrow?: true }[] = [
  { name: 'Esc', text: '\x1b' },
  { name: 'Tab', text: '\t' },
  { name: 'Ctrl C', text: '\x03', says: 'Ctrl+C, stop the program' },
  { name: 'Ctrl D', text: '\x04' },
  { name: '↑', text: 'A', says: 'Up', arrow: true },
  { name: '↓', text: 'B', says: 'Down', arrow: true },
  { name: '←', text: 'D', says: 'Left', arrow: true },
  { name: '→', text: 'C', says: 'Right', arrow: true },
];

function savedTextSize(): number {
  try {
    const saved = Number(localStorage.getItem(TEXT_SIZE));
    if (saved >= SMALLEST && saved <= LARGEST) return saved;
  } catch {
    // storage is blocked: the usual size
  }
  // more words on a line of a phone
  return window.innerWidth < 640 ? 12 : 14;
}

/** A button on the dark ground of the terminal, which is the same in a light theme. */
function BarButton({ className, title, ...props }: ComponentProps<'button'> & { title: string }): ReactElement {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      // the terminal keeps the keyboard
      onMouseDown={(e) => {
        e.preventDefault();
      }}
      className={cn(
        'inline-flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs text-[var(--term-dim)] transition-[color,background-color,scale,opacity] duration-150 hover:bg-[var(--term-line)] hover:text-[var(--term-text)] focus-visible:outline-2 focus-visible:outline-[var(--term-cyan)] active:scale-95 disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}

export function TerminalPage(): ReactElement {
  const placeRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal>(null);
  const fitRef = useRef<FitAddon>(null);
  const shellRef = useRef<Shell>(null);
  const [state, setState] = useState<ShellState>('opening');
  const [why, setWhy] = useState<string>();
  const [title, setTitle] = useState('');
  const [selected, setSelected] = useState(false);
  const [above, setAbove] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [textSize, setTextSize] = useState(savedTextSize);
  const [font, setFont] = useState(savedFont);
  const [choosing, setChoosing] = useState(false);
  /** Counts the shells: a new number opens a new one. */
  const [round, setRound] = useState(0);

  const copy = useCallback(() => {
    const term = termRef.current;
    if (term?.hasSelection() !== true) return;
    copyText(term.getSelection());
    term.clearSelection();
    term.focus();
  }, []);

  useEffect(() => {
    const place = placeRef.current;
    if (place === null) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const term = new Terminal({
      theme: terminalTheme,
      fontFamily: fontStack(savedFont(), getComputedStyle(place).fontFamily),
      fontSize: savedTextSize(),
      lineHeight: 1.25,
      cursorBlink: !calm,
      cursorStyle: 'bar',
      cursorWidth: 2,
      cursorInactiveStyle: 'outline',
      scrollback: 5000,
      minimumContrastRatio: 3,
      drawBoldTextInBrightColors: false,
      macOptionIsMeta: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(place);
    fit.fit();
    const stopGlide = calm ? undefined : glide(term);
    termRef.current = term;
    fitRef.current = fit;

    // answers of xterm.js to questions in old output are not for the shell
    let again = false;
    let sizeTimer: ReturnType<typeof setTimeout> | undefined;
    const shell = new Shell(
      { rows: term.rows, cols: term.cols },
      {
        output: (bytes, old) => {
          again = old;
          return new Promise((done) => {
            term.write(bytes, () => {
              again = false;
              done();
            });
          });
        },
        state: (next, text) => {
          setState(next);
          setWhy(text);
          term.options.disableStdin = next === 'ended';
          if (next === 'ended') term.options.cursorBlink = false;
        },
      },
    );
    shellRef.current = shell;

    term.onData((text) => {
      if (!again) shell.type(text);
    });
    term.onTitleChange(setTitle);
    term.onSelectionChange(() => {
      setSelected(term.hasSelection());
    });
    const look = (): void => {
      setAbove(term.buffer.active.viewportY < term.buffer.active.baseY);
    };
    term.onScroll(look);
    term.onWriteParsed(look);
    term.onResize((size) => {
      // the shell hears it once, when the window has its new size
      clearTimeout(sizeTimer);
      sizeTimer = setTimeout(() => {
        shell.resize({ rows: size.rows, cols: size.cols });
      }, 150);
    });
    term.attachCustomKeyEventHandler((e) => {
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
      // Ctrl+C copies what is selected, and stops the program when nothing is
      if ((ctrl && key === 'c' && (e.shiftKey || term.hasSelection())) || (ctrl && key === 'insert')) {
        if (e.type === 'keydown') {
          e.preventDefault();
          copy();
        }
        return false;
      }
      // the browser pastes, and xterm.js gets the text: that works without HTTPS too
      if ((ctrl && key === 'v') || (e.shiftKey && key === 'insert')) return false;
      return true;
    });

    let frame = 0;
    const sizes = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        fit.fit();
      });
    });
    sizes.observe(place);
    if (window.matchMedia('(pointer: fine)').matches) term.focus();
    return () => {
      sizes.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(sizeTimer);
      shell.leave();
      stopGlide?.();
      term.dispose();
      termRef.current = null;
    };
  }, [round, copy]);

  useEffect(() => {
    const term = termRef.current;
    if (term === null || term.options.fontSize === textSize) return;
    term.options.fontSize = textSize;
    fitRef.current?.fit();
    try {
      localStorage.setItem(TEXT_SIZE, String(textSize));
    } catch {
      // it stays for this visit
    }
  }, [textSize]);

  useEffect(() => {
    const term = termRef.current;
    const place = placeRef.current;
    if (term === null || place === null) return;
    const stack = fontStack(font, getComputedStyle(place).fontFamily);
    if (term.options.fontFamily === stack) return;
    term.options.fontFamily = stack;
    fitRef.current?.fit();
    saveFont(font);
  }, [font]);

  const paste = (text: string): void => {
    termRef.current?.paste(text);
    termRef.current?.focus();
  };
  const askPaste = (): void => {
    // plain http has no way to read the clipboard, so there you paste it in a field
    if (!window.isSecureContext || !('clipboard' in navigator)) {
      setChoosing(false);
      setPasting(true);
      return;
    }
    navigator.clipboard.readText().then(paste, () => {
      setChoosing(false);
      setPasting(true);
    });
  };
  const restart = (): void => {
    void shellRef.current?.close().then(() => {
      setTitle('');
      setAbove(false);
      setRound((n) => n + 1);
    });
  };
  const press = (key: (typeof KEYS)[number]): void => {
    const application = termRef.current?.modes.applicationCursorKeysMode === true;
    shellRef.current?.type(key.arrow === true ? `\x1b${application ? 'O' : '['}${key.text}` : key.text);
    termRef.current?.focus();
  };

  return (
    <div>
      <PageHeader
        title="Terminal"
        description="The command line of your router. You are root here. A command can change or delete everything, and Undo does not cover it. The shell keeps running when you open another page, and closes when you sign out."
      />
      <PopOut label="terminal" className="h-[calc(100dvh-12rem)] min-h-96" ownKeys>
        {({ out, toggle }) => (
          <div
            style={terminalVars as CSSProperties}
            className="flex h-full flex-col overflow-hidden rounded-xl border border-[var(--term-line)] bg-[var(--term-ground)] text-[var(--term-text)] shadow-lg transition-[opacity,translate] duration-300 ease-out motion-safe:starting:translate-y-2 motion-safe:starting:opacity-0"
          >
            <div className="flex items-center gap-1 border-b border-[var(--term-line)] bg-[var(--term-raised)] py-1 pr-1.5 pl-3.5">
              <span className={cn('size-2 shrink-0 rounded-full transition-colors duration-300', STATES[state].dot)} />
              <span role="status" className="sr-only">
                {STATES[state].text}
              </span>
              <span className="min-w-0 flex-1 truncate px-2 font-mono text-xs text-[var(--term-dim)]">
                {state === 'open' && title !== '' ? title : STATES[state].text}
              </span>
              <BarButton title="Copy the selected text (Ctrl+C)" disabled={!selected} onClick={copy}>
                <CopyIcon />
              </BarButton>
              <BarButton title="Paste (Ctrl+V)" disabled={state !== 'open'} onClick={askPaste}>
                <ClipboardPasteIcon />
              </BarButton>
              <BarButton
                title="Clear the screen"
                onClick={() => {
                  termRef.current?.clear();
                  termRef.current?.focus();
                }}
              >
                <EraserIcon />
              </BarButton>
              <span className="mx-1 h-4 w-px bg-[var(--term-line)] max-sm:hidden" />
              <BarButton
                title="Smaller text"
                className="max-sm:hidden"
                disabled={textSize <= SMALLEST}
                onClick={() => {
                  setTextSize(textSize - 1);
                }}
              >
                <AArrowDownIcon />
              </BarButton>
              <BarButton
                title="Larger text"
                className="max-sm:hidden"
                disabled={textSize >= LARGEST}
                onClick={() => {
                  setTextSize(textSize + 1);
                }}
              >
                <AArrowUpIcon />
              </BarButton>
              <BarButton
                title="Font"
                aria-expanded={choosing}
                onClick={() => {
                  setPasting(false);
                  setChoosing(!choosing);
                }}
              >
                <TypeIcon />
              </BarButton>
              <span className="mx-1 h-4 w-px bg-[var(--term-line)]" />
              <BarButton title="Close this shell and open a new one" disabled={state === 'opening'} onClick={restart}>
                <PowerIcon />
              </BarButton>
              <BarButton
                title={out ? 'Back to the page' : 'Fill the page'}
                onClick={() => {
                  toggle();
                  termRef.current?.focus();
                }}
              >
                {out ? <Minimize2Icon /> : <Maximize2Icon />}
              </BarButton>
            </div>

            <div className="relative min-h-0 flex-1">
              <div
                ref={placeRef}
                className={cn(
                  'absolute inset-y-2.5 right-1 left-3.5 touch-none overflow-hidden font-mono transition-opacity duration-300',
                  state === 'opening' && 'opacity-60',
                  state === 'lost' && 'opacity-70',
                )}
              />
              <BarButton
                title="To the newest line"
                tabIndex={above ? 0 : -1}
                className={cn(
                  'absolute right-5 bottom-3 size-9 rounded-full border border-[var(--term-line)] bg-[var(--term-raised)] shadow-lg transition-[opacity,translate,background-color,color] duration-200',
                  !above && 'pointer-events-none translate-y-2 opacity-0',
                )}
                onClick={() => {
                  termRef.current?.scrollToBottom();
                  termRef.current?.focus();
                }}
              >
                <ArrowDownIcon />
              </BarButton>
              {state === 'ended' && (
                <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--term-line)] bg-[var(--term-raised)] py-2 pr-2 pl-4 text-sm shadow-lg transition-[opacity,translate] duration-300 motion-safe:starting:translate-y-3 motion-safe:starting:opacity-0">
                  <span>{why ?? 'This shell is closed.'}</span>
                  <BarButton
                    title="Open a new shell"
                    className="bg-[var(--term-pink)] px-3 font-medium text-[var(--term-ground)] hover:bg-[var(--term-text)] hover:text-[var(--term-ground)]"
                    onClick={restart}
                  >
                    Open a new shell
                  </BarButton>
                </div>
              )}
              {choosing && (
                <form
                  className="absolute inset-x-3 bottom-3 rounded-lg border border-[var(--term-line)] bg-[var(--term-raised)] p-3 shadow-lg transition-[opacity,translate] duration-300 motion-safe:starting:translate-y-3 motion-safe:starting:opacity-0"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const own = new FormData(e.currentTarget).get('font');
                    setChoosing(false);
                    if (typeof own === 'string') setFont(own.trim());
                    termRef.current?.focus();
                  }}
                >
                  <label className="block text-sm">
                    Font of this computer
                    <input
                      name="font"
                      defaultValue={font}
                      placeholder="JetBrainsMono Nerd Font"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={200}
                      onKeyDown={(e) => {
                        if (e.key !== 'Escape') return;
                        setChoosing(false);
                        termRef.current?.focus();
                      }}
                      ref={(field) => {
                        field?.focus();
                      }}
                      className="mt-1.5 w-full rounded-md bg-[var(--term-ground)] p-2.5 font-mono text-sm text-[var(--term-text)] outline-none placeholder:text-[var(--term-dim)] focus-visible:outline-2 focus-visible:outline-[var(--term-cyan)]"
                    />
                  </label>
                  <p className="mt-2 text-xs text-[var(--term-dim)]">
                    Leave empty for the usual font. Prompt icons come from a Nerd Font if this computer has one. The choice stays
                    in this browser.
                  </p>
                  <div className="mt-2 flex justify-end gap-2">
                    <BarButton
                      title="Cancel"
                      className="px-3"
                      onClick={() => {
                        setChoosing(false);
                        termRef.current?.focus();
                      }}
                    >
                      Cancel
                    </BarButton>
                    <BarButton
                      type="submit"
                      title="Use this font"
                      className="bg-[var(--term-pink)] px-3 font-medium text-[var(--term-ground)] hover:bg-[var(--term-text)] hover:text-[var(--term-ground)]"
                    >
                      Use it
                    </BarButton>
                  </div>
                </form>
              )}
              {pasting && (
                <form
                  className="absolute inset-x-3 bottom-3 rounded-lg border border-[var(--term-line)] bg-[var(--term-raised)] p-3 shadow-lg transition-[opacity,translate] duration-300 motion-safe:starting:translate-y-3 motion-safe:starting:opacity-0"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = new FormData(e.currentTarget).get('text');
                    setPasting(false);
                    if (typeof text === 'string' && text !== '') paste(text);
                  }}
                >
                  <textarea
                    name="text"
                    rows={4}
                    aria-label="Text for the terminal"
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') return;
                      setPasting(false);
                      termRef.current?.focus();
                    }}
                    placeholder="Paste your text here, then send it to the terminal"
                    ref={(field) => {
                      field?.focus();
                    }}
                    className="w-full resize-none rounded-md bg-[var(--term-ground)] p-2.5 font-mono text-sm text-[var(--term-text)] outline-none placeholder:text-[var(--term-dim)] focus-visible:outline-2 focus-visible:outline-[var(--term-cyan)]"
                  />
                  <div className="mt-2 flex justify-end gap-2">
                    <BarButton
                      title="Cancel"
                      className="px-3"
                      onClick={() => {
                        setPasting(false);
                        termRef.current?.focus();
                      }}
                    >
                      Cancel
                    </BarButton>
                    <BarButton
                      type="submit"
                      title="Send"
                      className="bg-[var(--term-pink)] px-3 font-medium text-[var(--term-ground)] hover:bg-[var(--term-text)] hover:text-[var(--term-ground)]"
                    >
                      Send
                    </BarButton>
                  </div>
                </form>
              )}
            </div>

            <div className="hidden gap-1 overflow-x-auto border-t border-[var(--term-line)] bg-[var(--term-raised)] p-1.5 pointer-coarse:flex">
              {KEYS.map((key) => (
                <BarButton
                  key={key.name}
                  title={key.says ?? key.name}
                  className="min-w-10 flex-1 bg-[var(--term-ground)] font-mono whitespace-nowrap"
                  disabled={state !== 'open'}
                  onClick={() => {
                    press(key);
                  }}
                >
                  {key.name}
                </BarButton>
              ))}
            </div>
          </div>
        )}
      </PopOut>
    </div>
  );
}
