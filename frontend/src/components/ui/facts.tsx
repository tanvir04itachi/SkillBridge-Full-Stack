/** Short facts with their labels, such as the details of an account. */
export function Facts({ facts }: { facts: [label: string, value: string][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-4 bg-white p-6 sm:grid-cols-2">
      {facts.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-ink-soft">{label}</dt>
          <dd className="font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
