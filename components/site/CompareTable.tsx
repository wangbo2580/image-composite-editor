// The comparison table shared markup: a plain responsive table whose first
// column holds each product's name, linked to its site except our own row.
export type CompareTableData = {
  caption?: string;
  columns: string[];
  rows: { cells: string[]; sourceUrl?: string }[];
  lastCheckedAt?: string;
};

export default function CompareTableBox({ table }: { table: CompareTableData }) {
  return (
    <table className="compare">
      {table.caption ? <caption>{table.caption}</caption> : null}
      <thead>
        <tr>
          {table.columns.map((col) => (
            <th key={col} scope="col">
              {col}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, r) => (
          <tr key={r}>
            {row.cells.map((cell, c) =>
              c === 0 ? (
                <th key={c} scope="row">
                  {row.sourceUrl && cell !== "StitchPano" ? (
                    <a href={row.sourceUrl}>{cell}</a>
                  ) : (
                    cell
                  )}
                </th>
              ) : (
                <td key={c} data-label={table.columns[c]}>
                  {cell}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
