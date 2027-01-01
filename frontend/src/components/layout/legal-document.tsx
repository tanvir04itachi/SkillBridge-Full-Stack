interface LegalDocumentProps {
  title: string;
  version: string;
  sections: { title: string; text: string }[];
}

export function LegalDocument({ title, version, sections }: LegalDocumentProps) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1>{title}</h1>
      <p className="text-ink-soft mt-2">{version}</p>
      {sections.map((section) => (
        <section key={section.title} className="mt-8">
          <h2 className="text-xl sm:text-2xl">{section.title}</h2>
          <p className="mt-2">{section.text}</p>
        </section>
      ))}
    </article>
  );
}
