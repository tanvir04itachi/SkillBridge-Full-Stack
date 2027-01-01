import Link from 'next/link';
import type { ComponentProps } from 'react';

const BASE =
  'inline-flex min-h-11 items-center justify-center rounded-sm border-2 px-5 py-2 text-center font-semibold transition-colors';
const VARIANTS = {
  primary: 'border-pen bg-pen text-white hover:border-pen-deep hover:bg-pen-deep',
  secondary: 'border-pen bg-white text-pen hover:bg-wall',
  danger: 'border-stamp bg-stamp text-white hover:brightness-90',
};

type Variant = keyof typeof VARIANTS;

interface ButtonProps extends ComponentProps<'button'> {
  variant?: Variant;
  /** Blocks a second click while a request is running. */
  isBusy?: boolean;
}

export function Button({
  variant = 'primary',
  isBusy = false,
  type = 'button',
  className = '',
  onClick,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      // Not "disabled", because that would throw away the keyboard focus.
      aria-disabled={isBusy || undefined}
      onClick={isBusy ? (event) => event.preventDefault() : onClick}
      className={`${BASE} ${VARIANTS[variant]} aria-disabled:cursor-wait aria-disabled:opacity-70 ${className}`}
      {...props}
    />
  );
}

/** A small action inside a list. */
export function TextButton({
  isDanger = false,
  isBusy = false,
  onClick,
  ...props
}: Omit<ComponentProps<'button'>, 'className'> & { isDanger?: boolean; isBusy?: boolean }) {
  return (
    <button
      type="button"
      aria-disabled={isBusy || undefined}
      onClick={isBusy ? undefined : onClick}
      className={`min-h-11 font-semibold underline aria-disabled:opacity-70 ${isDanger ? 'text-stamp' : 'text-pen'}`}
      {...props}
    />
  );
}

export function ButtonLink({
  variant = 'primary',
  className = '',
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`${BASE} ${VARIANTS[variant]} ${className}`} {...props} />;
}
