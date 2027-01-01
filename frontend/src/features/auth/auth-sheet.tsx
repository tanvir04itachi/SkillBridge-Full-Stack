import type { ReactNode } from 'react';

/** The white sheet that holds every form for signing in and registration. */
export function AuthSheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto mt-6 w-full max-w-xl bg-white px-5 py-8 sm:mt-10 sm:px-10 sm:py-10">
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      <div className="mt-6 grid gap-5">{children}</div>
    </div>
  );
}
