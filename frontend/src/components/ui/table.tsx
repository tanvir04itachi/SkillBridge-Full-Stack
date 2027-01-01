import type { ReactNode } from 'react';

interface Column<Row> {
  header: string;
  cell: (row: Row) => ReactNode;
}

/** A table on wide screens. On a phone each row becomes a block with its labels beside it. */
export function Table<Row extends { id: string }>({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
}) {
  return (
    <table role="table" className="block w-full text-left sm:table">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
        <tr role="row">
          {columns.map(({ header }) => (
            <th key={header} role="columnheader" scope="col" className="px-3 py-2">
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block sm:table-row-group">
        {rows.map((row) => (
          <tr
            key={row.id}
            role="row"
            className="border-wall-deep block border-t-2 py-2 sm:table-row"
          >
            {columns.map(({ header, cell }) => (
              <td key={header} role="cell" className="flex gap-3 px-3 py-1 sm:table-cell sm:py-3">
                <span aria-hidden className="text-ink-soft w-28 shrink-0 sm:hidden">
                  {header}
                </span>
                <span>{cell(row)}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
