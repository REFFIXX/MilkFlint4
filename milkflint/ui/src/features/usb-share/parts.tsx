// Small parts that the cards and dialogs of the USB sharing page have in common.
import { CheckIcon, CircleXIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { type ComponentProps, type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { inputClass } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { madeUpPassword } from './draft';

export function CardDialog({
  open,
  onClose,
  title,
  described = false,
  step,
  keepFocus = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** It has a DialogDescription. */
  described?: boolean;
  /** The title gets the focus when the dialog opens, and when this changes. */
  step?: number;
  /** Do not give the focus back when it closes: something else took it. */
  keepFocus?: boolean;
  children: ReactNode;
}): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step !== undefined) heading.current?.focus({ preventScroll: true });
  }, [step]);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        showClose={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-4.5 text-sm min-[701px]:p-6 sm:max-w-lg"
        onOpenAutoFocus={(event) => {
          if (step === undefined) return;
          event.preventDefault();
          heading.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          if (keepFocus) event.preventDefault();
        }}
        {...(described ? {} : { 'aria-describedby': undefined })}
      >
        <DialogTitle ref={heading} tabIndex={-1} className="pr-0">
          {title}
        </DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Actions({ children }: { children: ReactNode }): ReactElement {
  return <div className="flex flex-wrap justify-end gap-2 max-[701px]:*:flex-auto">{children}</div>;
}

const NOTES = {
  success: { icon: CheckIcon, box: 'bg-success-subtle', color: 'text-success' },
  warning: { icon: TriangleAlertIcon, box: 'bg-warning-subtle', color: 'text-warning' },
  destructive: { icon: CircleXIcon, box: 'bg-destructive-subtle', color: 'text-destructive' },
  info: { icon: InfoIcon, box: 'bg-info-subtle', color: 'text-info' },
} as const;

export function Note({
  tone,
  children,
  ...props
}: { tone: keyof typeof NOTES; children: ReactNode } & Pick<ComponentProps<'div'>, 'role'>): ReactElement {
  const { icon: Icon, box, color } = NOTES[tone];
  return (
    <div {...props} className={cn('flex gap-2.5 rounded-lg px-3.5 py-3 text-sm', box)}>
      <Icon aria-hidden className={cn('mt-0.5 size-4.5 shrink-0', color)} />
      <div className="grid min-w-0 gap-1 break-words">{children}</div>
    </div>
  );
}

export function TechnicalDetails({ lines }: { lines: readonly string[] }): ReactElement {
  return (
    <details className="text-xs">
      <summary className="w-fit cursor-pointer py-1.5 font-medium text-muted-foreground hover:text-foreground">
        Technical details
      </summary>
      <pre className="mt-1 rounded-lg bg-muted px-3.5 py-3 font-mono text-xs/4.5 [overflow-wrap:anywhere] whitespace-pre-wrap">
        {lines.join('\n')}
      </pre>
    </details>
  );
}

/** A mistake. data-mistake lets a dialog find the first one. */
export function Mistake({ children }: { children: ReactNode }): ReactElement {
  return (
    <p data-mistake tabIndex={-1} className="text-xs font-medium text-destructive">
      {children}
    </p>
  );
}

const fieldClass = cn(inputClass, 'aria-invalid:shadow-[0_0_0_1px_var(--destructive)] max-[700px]:text-base');

interface FieldProps {
  id: string;
  label: ReactNode;
  /** Only screen readers get the label. */
  labelHidden?: boolean;
  hint?: ReactNode;
  largeHint?: boolean;
  /** The field is wrong. */
  invalid?: boolean;
  /** Shows in the place of the hint. */
  error?: string | undefined;
}

function FieldBox({
  id,
  label,
  labelHidden = false,
  hint,
  largeHint = false,
  error,
  children,
}: FieldProps & { children: ReactNode }): ReactElement {
  return (
    <div className="grid max-w-[448px] gap-1.5">
      <label htmlFor={id} className={labelHidden ? 'sr-only' : 'font-medium'}>
        {label}
      </label>
      {children}
      {(error !== undefined || hint !== undefined) && (
        <p
          id={`${id}-hint`}
          className={cn(
            largeHint ? 'text-sm/4.5' : 'text-xs',
            error === undefined ? 'text-muted-foreground' : 'font-medium text-destructive',
          )}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

const described = ({ id, hint, invalid, error }: FieldProps): ComponentProps<'input'> & ComponentProps<'select'> => ({
  id,
  ...(invalid === true || error !== undefined ? { 'aria-invalid': true } : {}),
  ...(hint !== undefined || error !== undefined ? { 'aria-describedby': `${id}-hint` } : {}),
});

export function TextField({
  value,
  onValue,
  ...field
}: FieldProps & { value: string; onValue: (value: string) => void }): ReactElement {
  return (
    <FieldBox {...field}>
      <input
        {...described(field)}
        type="text"
        className={fieldClass}
        value={value}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => {
          onValue(event.target.value);
        }}
      />
    </FieldBox>
  );
}

export function SelectField({
  value,
  onValue,
  disabled = false,
  children,
  ...field
}: FieldProps & {
  value: string;
  onValue?: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <FieldBox {...field}>
      <select
        {...described(field)}
        className={fieldClass}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onValue?.(event.target.value);
        }}
      >
        {children}
      </select>
    </FieldBox>
  );
}

export function PasswordField({
  whose = '',
  value,
  onValue,
  ...field
}: FieldProps & {
  /** For the names of the buttons, such as " for anna". */
  whose?: string;
  value: string;
  onValue: (value: string) => void;
}): ReactElement {
  const [shown, setShown] = useState(false);
  return (
    <FieldBox hint="At least 8 characters. Do not use the router’s admin password." {...field}>
      <div className="flex flex-wrap gap-2">
        <input
          {...described({ hint: '', ...field })}
          type={shown ? 'text' : 'password'}
          className={cn(fieldClass, 'w-auto flex-[1_1_200px]')}
          value={value}
          autoComplete="new-password"
          onChange={(event) => {
            onValue(event.target.value);
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="px-[13px]"
          aria-label={`${shown ? 'Hide' : 'Show'} the password${whose}`}
          onClick={() => {
            setShown(!shown);
          }}
        >
          {shown ? 'Hide' : 'Show'}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="px-[13px]"
          aria-label={`Make up a password${whose}`}
          onClick={() => {
            onValue(madeUpPassword());
            setShown(true);
          }}
        >
          Make one up
        </Button>
      </div>
    </FieldBox>
  );
}

export function RadioCard({
  name,
  title,
  tags,
  text,
  checked,
  disabled = false,
  onChoose,
}: {
  name: string;
  title: string;
  /** Short words after the title. */
  tags?: ReactNode;
  text?: string;
  checked: boolean;
  disabled?: boolean;
  onChoose: () => void;
}): ReactElement {
  return (
    <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-lg border bg-card px-3.5 py-3 hover:border-primary has-checked:border-primary has-checked:bg-primary/5 has-checked:shadow-[0_0_0_1px_var(--primary)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary has-disabled:cursor-not-allowed has-disabled:border-border has-disabled:opacity-68">
      <input
        type="radio"
        name={name}
        className="mt-0.5 size-4 accent-primary outline-none"
        checked={checked}
        disabled={disabled}
        onChange={onChoose}
      />
      <span>
        <b className="font-semibold">{title}</b>
        {tags}
        {text !== undefined && <span className="block text-xs text-muted-foreground">{text}</span>}
      </span>
    </label>
  );
}

export function LinkButton({ className, ...props }: ComponentProps<'button'>): ReactElement {
  return (
    <button
      type="button"
      className={cn(
        'min-h-6 cursor-pointer text-sm font-medium link underline-offset-3 disabled:cursor-not-allowed disabled:text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

/** The facts in a dialog, one line for each. */
export function Facts({
  rows,
  tight = false,
}: {
  rows: readonly (readonly [string, ReactNode])[];
  /** Less space between the lines. */
  tight?: boolean;
}): ReactElement {
  return (
    <dl
      className={cn(
        'grid text-sm min-[701px]:grid-cols-[8.5em_minmax(0,1fr)] min-[701px]:gap-x-3.5',
        tight ? 'min-[701px]:gap-y-1' : 'min-[701px]:gap-y-2',
      )}
    >
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="mb-2 min-w-0 break-words min-[701px]:mb-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
