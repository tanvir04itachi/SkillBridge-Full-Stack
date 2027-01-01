import type { ReactNode } from 'react';

const TONES = {
  info: 'border-pen',
  success: 'border-leaf',
  error: 'border-stamp',
};

/** A message about the whole page or form. Errors are announced at once. */
export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: keyof typeof TONES;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`border-l-6 bg-white px-4 py-3 ${TONES[tone]}`}
    >
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}
