import { flexRender, Row, stockFeatures } from '@tanstack/react-table';
import { RendererVideo } from 'main/types';
import { ScrollArea } from '../ScrollArea/ScrollArea';

type DialogVideoTableProps = {
  rows: Array<Row<typeof stockFeatures, RendererVideo>>;

  // One entry per column. A number fixes the width, 1 shrinks the column to
  // fit its content, and undefined lets it take up the remaining space.
  colWidths: Array<number | undefined>;

  // Makes rows clickable with a hover effect.
  onRowClick?: (row: Row<typeof stockFeatures, RendererVideo>) => void;

  // Rows to show as selected.
  isRowHighlighted?: (row: Row<typeof stockFeatures, RendererVideo>) => boolean;

  // A column that should fill the remaining width and truncate its content
  // rather than grow the table.
  fillColumnId?: string;

  // The table's row selection state, if it has one. Selecting a row doesn't
  // change the row objects, so without this the table won't re-render.
  rowSelection?: unknown;
};

// Separator lines between cells that stop short of the top and bottom. Cells
// are padded either side of the separators, with extra on the right of the
// last cell to clear the vertical scrollbar.
const cellClass =
  "relative h-[36px] whitespace-nowrap px-3 last:pr-6 [&:not(:first-child)]:pl-3 [&:not(:first-child)]:before:absolute [&:not(:first-child)]:before:left-0 [&:not(:first-child)]:before:inset-y-[8px] [&:not(:first-child)]:before:w-px [&:not(:first-child)]:before:bg-white/10 [&:not(:first-child)]:before:content-['']";

// WoW character names are at most 12 characters. This fits the spec icon and
// a typical 12 character name, so the column doesn't grow with the longest
// name in the group. Unusually wide names truncate.
const nameCellWidth = 160;

/**
 * The compact table of viewpoints shown in the delete, lock and tag dialogs.
 */
const DialogVideoTable = (props: DialogVideoTableProps) => {
  // Cells read live state from the table (e.g. row.getIsSelected()) which the
  // React Compiler can't see, so opt out of its memoization here.
  'use no memo';

  const { rows, colWidths, onRowClick, isRowHighlighted, fillColumnId } = props;

  const getRowClass = (
    row: Row<typeof stockFeatures, RendererVideo>,
    idx: number,
  ) => {
    if (isRowHighlighted?.(row)) {
      return 'bg-secondary';
    }

    const stripe = idx % 2 === 0 ? 'bg-secondary/15' : 'bg-secondary/40';
    return onRowClick ? `${stripe} hover:bg-secondary/80` : stripe;
  };

  const getCellClass = (columnId: string) => {
    // The player cell brings its own left padding so trim ours, and it has
    // some space on the right of the name already.
    if (columnId === 'Name') return `${cellClass} !pl-1 !pr-2`;
    // Checkboxes are centred in a fixed width column instead.
    if (columnId === 'Select') return `${cellClass} !px-0`;
    // Row action buttons have their own padding so want less space around.
    if (columnId === 'Action') return `${cellClass} !pl-2 !pr-0`;
    if (columnId === fillColumnId) return `${cellClass} w-full max-w-0`;
    return cellClass;
  };

  return (
    <div className="rounded-sm border border-white/10 overflow-hidden">
      <ScrollArea
        withScrollIndicators={false}
        className="flex flex-col max-h-[300px] w-full"
      >
        <table className="table-auto w-full border-separate border-spacing-y-0">
          <colgroup>
            {colWidths.map((width, idx) => (
              <col key={idx} style={width ? { width } : undefined} />
            ))}
          </colgroup>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={row.id}
                className={`${onRowClick ? 'cursor-pointer ' : ''}${getRowClass(row, idx)}`}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className={getCellClass(cell.column.id)}>
                    {cell.column.id === 'Name' ? (
                      <div style={{ width: nameCellWidth }}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </div>
                    ) : (
                      flexRender(cell.column.columnDef.cell, cell.getContext())
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </div>
  );
};

export default DialogVideoTable;
