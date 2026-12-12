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
};

// Separator lines between cells that stop short of the top and bottom.
const cellClass =
  "relative h-[36px] whitespace-nowrap first:pl-3 last:pr-6 [&:not(:first-child)]:pl-3 [&:not(:first-child)]:before:absolute [&:not(:first-child)]:before:left-0 [&:not(:first-child)]:before:inset-y-[8px] [&:not(:first-child)]:before:w-px [&:not(:first-child)]:before:bg-white/10 [&:not(:first-child)]:before:content-['']";

/**
 * The compact table of viewpoints shown in the delete, lock and tag dialogs.
 */
const DialogVideoTable = (props: DialogVideoTableProps) => {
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
    // The player cell brings its own left padding so trim ours.
    if (columnId === 'Name') return `${cellClass} !pl-1`;
    // Checkboxes are centred in a fixed width column instead.
    if (columnId === 'Select') return `${cellClass} !pl-0`;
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
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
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
