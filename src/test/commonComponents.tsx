/**
 * Plain HTML stand-ins for Headlamp's CommonComponents, which need the running app.
 *
 *   vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', () =>
 *     import('../test/commonComponents')
 *   );
 */

import React from 'react';

type Children = { children?: React.ReactNode };

export const Loader = ({ title }: { title: string }) => <div role="progressbar">{title}</div>;

export const SectionHeader = ({
  title,
  actions,
}: {
  title: React.ReactNode;
  actions?: React.ReactNode[];
}) => (
  <header>
    <h1>{title}</h1>
    {actions}
  </header>
);

export const SectionBox = ({ title, children }: { title?: React.ReactNode } & Children) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
);

export const StatusLabel = ({ status, children }: { status: string } & Children) => (
  <span data-status={status}>{children}</span>
);

export const Link = ({
  routeName,
  activeCluster,
  params = {},
  children,
}: {
  activeCluster?: string;
  routeName: string;
  params?: Record<string, string | undefined>;
} & Children) => (
  <a
    data-cluster={activeCluster}
    href={['', routeName, params.namespace, params.name].filter(p => p !== undefined).join('/')}
  >
    {children}
  </a>
);

export const ActionButton = ({
  description,
  onClick,
  iconButtonProps,
}: {
  description: string;
  onClick: () => void;
  iconButtonProps?: { disabled?: boolean };
}) => (
  <button aria-label={description} onClick={onClick} disabled={iconButtonProps?.disabled}>
    {description}
  </button>
);

export const PercentageBar = () => <div data-testid="percentage-bar" />;

export const NameValueTable = ({
  rows,
}: {
  rows: Array<{ name: React.ReactNode; value?: React.ReactNode; hide?: boolean }>;
}) => (
  <dl>
    {rows
      .filter(row => !row.hide)
      .map((row, i) => (
        <div key={i}>
          <dt>{row.name}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
  </dl>
);

function StubTable({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
  return (
    <table>
      <thead>
        <tr>
          {headers.map(header => (
            <th key={header}>{header}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, i) => (
          <tr key={i}>
            {cells.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SimpleTable<T>({
  columns,
  data,
}: {
  columns: Array<{ label: string; getter: (item: T) => React.ReactNode }>;
  data: T[];
}) {
  return (
    <StubTable
      headers={columns.map(c => c.label)}
      rows={data.map(item => columns.map(c => c.getter(item)))}
    />
  );
}

interface TableColumn<T> {
  header: string;
  accessorKey?: keyof T;
  accessorFn?: (item: T) => React.ReactNode;
  Cell?: (props: { row: { original: T } }) => React.ReactNode;
}

export function Table<T>({ columns, data }: { columns: TableColumn<T>[]; data: T[] }) {
  return (
    <StubTable
      headers={columns.map(c => c.header)}
      rows={data.map(item =>
        columns.map(
          c =>
            c.Cell?.({ row: { original: item } }) ??
            c.accessorFn?.(item) ??
            (c.accessorKey && (item[c.accessorKey] as React.ReactNode))
        )
      )}
    />
  );
}
