'use client';

import { useTranslations } from 'next-intl';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';

interface FieldTexts {
  label: string;
  hint?: string;
  error?: string;
}

const INPUT =
  'border-line aria-invalid:border-stamp min-h-12 w-full min-w-0 rounded-sm border-2 bg-white px-3 py-2';

const describe = (id: string, hint?: string, error?: string) =>
  [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;

function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={`${id}-error`} className="text-stamp font-semibold">
      {children}
    </p>
  );
}

/** Label, hint and error around one control. Screen readers announce them with the control. */
function Field({
  id,
  label,
  hint,
  error,
  children,
}: FieldTexts & { id: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-ink-soft text-base">
          {hint}
        </p>
      )}
      {children}
      <FieldError id={id}>{error}</FieldError>
    </div>
  );
}

const linkTo = (id: string, { hint, error }: FieldTexts) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': describe(id, hint, error),
});

type TextFieldProps = ComponentProps<'input'> & FieldTexts;

export function TextField({ label, hint, error, type = 'text', ...props }: TextFieldProps) {
  const t = useTranslations('common');
  const id = useId();
  const [isShown, setIsShown] = useState(false);
  const isPassword = type === 'password';
  const texts = { label, hint, error };
  return (
    <Field id={id} {...texts}>
      <div className="flex">
        <input
          {...props}
          {...linkTo(id, texts)}
          type={isPassword && isShown ? 'text' : type}
          className={INPUT}
        />
        {isPassword && (
          <button
            type="button"
            aria-pressed={isShown}
            aria-controls={id}
            onClick={() => setIsShown(!isShown)}
            className="text-pen min-h-11 px-3 font-semibold underline"
          >
            {t(isShown ? 'hidePassword' : 'showPassword')}
          </button>
        )}
      </div>
    </Field>
  );
}

/** Phones offer both the camera and saved files, because no "capture" is forced (UI-09). */
export function FileField({ label, hint, error, ...props }: TextFieldProps) {
  const id = useId();
  const texts = { label, hint, error };
  return (
    <Field id={id} {...texts}>
      <input
        {...props}
        {...linkTo(id, texts)}
        type="file"
        className={`${INPUT} file:text-pen file:mr-3 file:font-semibold file:underline`}
      />
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  ...props
}: ComponentProps<'textarea'> & FieldTexts) {
  const id = useId();
  const texts = { label, hint, error };
  return (
    <Field id={id} {...texts}>
      <textarea rows={4} {...props} {...linkTo(id, texts)} className={INPUT} />
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  children,
  ...props
}: ComponentProps<'select'> & FieldTexts) {
  const id = useId();
  const texts = { label, hint, error };
  return (
    <Field id={id} {...texts}>
      <select {...props} {...linkTo(id, texts)} className={`${INPUT} h-12 py-0!`}>
        {children}
      </select>
    </Field>
  );
}

export function Checkbox({
  children,
  error,
  ...props
}: ComponentProps<'input'> & { children: ReactNode; error?: string }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <div className="flex items-start gap-3">
        <input
          {...props}
          id={id}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={describe(id, undefined, error)}
          className="accent-pen mt-1 size-5 shrink-0"
        />
        <label htmlFor={id}>{children}</label>
      </div>
      <FieldError id={id}>{error}</FieldError>
    </div>
  );
}

export function RadioCards({
  legend,
  options,
  ...props
}: Omit<ComponentProps<'input'>, 'value'> & {
  legend: string;
  options: { value: string; label: string; hint: string }[];
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-semibold">{legend}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="border-line has-checked:border-pen has-checked:bg-wall flex cursor-pointer gap-3 rounded-sm border-2 p-3"
          >
            <input {...props} type="radio" value={option.value} className="accent-pen size-5" />
            <span className="-mt-0.5">
              <span className="block font-semibold">{option.label}</span>
              <span className="text-ink-soft block text-base leading-snug">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
