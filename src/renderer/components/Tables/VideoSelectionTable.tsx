import { AppState, RendererVideo } from 'main/types';

import {
  Cell,
  Column,
  flexRender,
  Header,
  Row,
  stockFeatures,
} from '@tanstack/react-table';
import React, { Fragment, RefObject, useCallback, useEffect } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { povDiskFirstNameSort } from '../../rendererutils';
import { Button } from '../Button/Button';
import { getLocalePhrase } from 'localisation/translations';
import { ScrollArea } from '../ScrollArea/ScrollArea';
import { Phrase } from 'localisation/phrases';
import useVideoSelectionTable from './useVideoSelectionTable';
import SelectAllShortcut from '../Shortcuts/SelectAllShortcut';
import SelectMultiShortcut from '../Shortcuts/SelectMultiShortcut';
import SelectRangeShortcut from '../Shortcuts/SelectRangeShortcut';
import NavigateShortcut from '../Shortcuts/NavigateShortcut';

interface IProps {
  table: ReturnType<typeof useVideoSelectionTable>;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  persistentProgressRef: RefObject<number>;
  dialogOpen: boolean;
}

type VideoColumn = Column<typeof stockFeatures, RendererVideo, unknown>;

/**
 * Columns with a minSize matching their size hold buttons, so stay at exactly
 * that size.
 */
const isRigidColumn = (column: VideoColumn) => {
  const { size, minSize } = column.columnDef;
  return size !== undefined && minSize === size;
};

/**
 * Get the CSS width of each column. Rigid columns take their size in pixels,
 * and the rest share the remaining width in proportion to their sizes. The
 * browser takes the rigid columns out of the percentages, so the table never
 * overflows horizontally.
 */
const getColumnWidths = (columns: VideoColumn[]) => {
  const total = columns
    .filter((column) => !isRigidColumn(column))
    .reduce((sum, column) => sum + column.getSize(), 0);

  return columns.map((column) => {
    const size = column.getSize();
    return isRigidColumn(column) ? size : `${(100 * size) / total}%`;
  });
};

/**
 * Table component for displaying available videos. Includes category appropriate
 * columns for a quick overview, the ability to sort by column.
 */
const VideoSelectionTable = (props: IProps) => {
  const { appState, setAppState, persistentProgressRef, table, dialogOpen } =
    props;

  const {
    videoFilterTags,
    dateRangeFilter,
    storageFilter,
    preferredViewpoint,
    language,
  } = appState;

  const { pageIndex, pageSize } = table.state.pagination;
  const selectedRowRef = React.useRef<HTMLTableRowElement>(null);
  const hasScrolledToSelection = React.useRef(false);

  /**
   * Mark the row as selected and update the video player to play the first
   * viewpoint.
   */
  const onRowClick = useCallback(
    (
      event: React.MouseEvent<HTMLTableRowElement> | KeyboardEvent,
      row: Row<typeof stockFeatures, RendererVideo>,
    ) => {
      const allRows = table.getSortedRowModel().rows;
      const selectedRows = table.getSelectedRowModel().rows;
      const isSelected = selectedRows.some((r) => r.id === row.id);
      const targetIndex = allRows.findIndex((r) => r.id === row.id);

      if (event.shiftKey) {
        const baseIndex = selectedRows[0]
          ? allRows.findIndex((r) => r.id === selectedRows[0].id)
          : 0;

        const start = Math.min(baseIndex, targetIndex);
        const end = Math.max(baseIndex, targetIndex) + 1;

        allRows.slice(start, end).forEach((r) => {
          if (!r.getIsSelected()) {
            r.toggleSelected(true);
          }
        });

        return;
      }

      const isClickedRowOnlySelected =
        selectedRows.length === 1 && row.getIsSelected();

      if (event.ctrlKey && !isClickedRowOnlySelected) {
        // Add a single row to the Selection.
        row.getToggleSelectedHandler()(event);
        return;
      }

      const video = row.original;
      const povs = [video, ...video.multiPov].sort(povDiskFirstNameSort);

      let toSelect: RendererVideo | undefined;

      if (preferredViewpoint) {
        toSelect = povs.find((pov) => pov.player?._name === preferredViewpoint);
      }

      if (!toSelect) {
        toSelect = povs[0];
      }

      if (!row.getIsSelected()) {
        persistentProgressRef.current = 0;
      }

      // It's a regular click, so unselect any other selected rows.
      selectedRows.forEach((r) => {
        if (r.id !== row.id) {
          r.getToggleSelectedHandler()(event);
        }
      });

      // Make sure the clicked row is selected after we're done.
      if (!isSelected) {
        row.getToggleSelectedHandler()(event);
      }

      setAppState((prevState) => ({
        ...prevState,
        selectedVideos: toSelect ? [toSelect] : [],
        multiPlayerMode: false,
        playing: false,
      }));
    },
    [persistentProgressRef, setAppState, table, preferredViewpoint],
  );

  /**
   * Allow control and shift to select multi or ranges of
   * selections, respectively. Also allow arrow key up and down
   * for navigation and selection.
   */
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }

      if (event.key === 'a' && event.ctrlKey) {
        const sortedRows = table.getSortedRowModel().rows;

        sortedRows.forEach((row) => {
          if (!row.getIsSelected()) {
            row.getToggleSelectedHandler()(event);
          }
        });

        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const sortedRows = table.getSortedRowModel().rows;
        const selectedRows = table.getSelectedRowModel().rows;

        if (selectedRows.length === 0) return;

        const currentRow =
          event.key === 'ArrowDown'
            ? selectedRows[selectedRows.length - 1]
            : selectedRows[0];

        const currentIndex = sortedRows.findIndex(
          (r) => r.id === currentRow.id,
        );
        const nextIndex =
          event.key === 'ArrowDown' ? currentIndex + 1 : currentIndex - 1;
        const nextRow = sortedRows[nextIndex];

        if (nextRow) {
          onRowClick(event, nextRow);
        }

        event.preventDefault();
        event.stopPropagation();
      }
    };

    const handleMouseDown = (event: MouseEvent) => {
      if (event.shiftKey || event.ctrlKey) event.preventDefault();
    };

    if (!dialogOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.addEventListener('mousedown', handleMouseDown);
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [
    table,
    onRowClick,
    videoFilterTags,
    dateRangeFilter,
    storageFilter,
    dialogOpen,
  ]);

  // If we've navigated here programatically (i.e. via the clip source button),
  // then we may already have a selected video that is not the first row. Just
  // call this whenever we mount. It's harmless if the first row is selected.
  useEffect(() => {
    if (hasScrolledToSelection.current) {
      return undefined;
    }

    const selectedIndex = table.getSelectedRowModel().rows[0]?.index ?? 0;
    const selectedPageIndex = Math.floor(selectedIndex / pageSize);

    if (selectedPageIndex !== pageIndex) {
      table.setPageIndex(selectedPageIndex);
      return undefined;
    }

    hasScrolledToSelection.current = true;
    const animationFrame = window.requestAnimationFrame(() => {
      const row = selectedRowRef.current;

      if (!row) {
        return;
      }

      // Scroll only the table's own viewport. scrollIntoView would also
      // scroll every scrollable ancestor, including the document, which
      // shoves the whole app sideways when the window is narrow enough
      // for the content to overflow it horizontally.
      const viewport = row.closest<HTMLElement>(
        '[data-radix-scroll-area-viewport]',
      );

      if (!viewport) {
        return;
      }

      const rowRect = row.getBoundingClientRect();
      const viewportRect = viewport.getBoundingClientRect();
      const offset =
        rowRect.top -
        viewportRect.top -
        (viewport.clientHeight - rowRect.height) / 2;

      viewport.scrollBy({ top: offset, behavior: 'smooth' });
    });

    return () => window.cancelAnimationFrame(animationFrame);
  }, [pageIndex, pageSize, table]);

  /**
   * Render an individual header.
   */
  const renderIndividualHeader = (
    header: Header<typeof stockFeatures, RendererVideo, unknown>,
  ) => {
    let tooltip;

    if (header.column.getCanSort()) {
      if (header.column.getNextSortingOrder() === 'asc') {
        tooltip = getLocalePhrase(language, Phrase.ClickToSortAsc);
      } else if (header.column.getNextSortingOrder() === 'desc') {
        tooltip = getLocalePhrase(language, Phrase.ClickToSortDec);
      } else {
        tooltip = getLocalePhrase(language, Phrase.ClickToClearSort);
      }
    }

    if (header.id === 'Select') {
      tooltip = getLocalePhrase(language, Phrase.ClickToSelectAll);
    }

    return (
      <th key={header.id} colSpan={header.colSpan}>
        <div
          className="flex flex-row p-2 items-center cursor-pointer select-none"
          onClick={header.column.getToggleSortingHandler()}
          title={tooltip}
        >
          {flexRender(header.column.columnDef.header, header.getContext())}
          {{
            asc: <ArrowUp className="shrink-0" />,
            desc: <ArrowDown className="shrink-0" />,
          }[header.column.getIsSorted() as string] ?? null}
        </div>
      </th>
    );
  };

  /**
   * Render the column widths. The table layout is fixed so these apply to
   * every row.
   */
  const renderColGroup = () => {
    const columns = table.getVisibleLeafColumns();
    const widths = getColumnWidths(columns);

    return (
      <colgroup>
        {columns.map((column, i) => (
          <col key={column.id} style={{ width: widths[i] }} />
        ))}
      </colgroup>
    );
  };

  /**
   * Render the header of the selection table.
   */
  const renderTableHeader = () => {
    const groups = table.getHeaderGroups();
    const { headers } = groups[0];

    return (
      <thead className="border-video-border border-b border-t mx-2">
        <tr>{headers.map(renderIndividualHeader)}</tr>
      </thead>
    );
  };

  /**
   * Render a cell in the base row.
   */
  const renderBaseCell = (
    cell: Cell<typeof stockFeatures, RendererVideo, unknown>,
  ) => {
    let className = isRigidColumn(cell.column) ? 'px-2' : 'px-2 truncate';

    // The lock and tag buttons sit together, so have no padding between them.
    if (cell.column.id === 'Lock') className = 'pl-2 pr-0';
    if (cell.column.id === 'Tag') className = 'pl-0 pr-2';

    return (
      <td className={className} key={cell.id}>
        {flexRender(cell.column.columnDef.cell, cell.getContext())}
      </td>
    );
  };

  /**
   * Render the base row.
   */
  const renderBaseRow = (
    row: Row<typeof stockFeatures, RendererVideo>,
    selected: boolean,
    sortedIndex: number,
  ) => {
    const cells = row.getVisibleCells();
    let className = 'cursor-pointer  ';

    if (selected) {
      className += 'bg-secondary/100 ';
    } else if (sortedIndex % 2 === 0) {
      className += 'bg-secondary/15 hover:bg-secondary/80 ';
    } else {
      className += 'hover:bg-secondary/80 ';
    }

    return (
      <tr
        key={row.id}
        ref={selected ? selectedRowRef : undefined}
        className={className}
        onClick={(event) => onRowClick(event, row)}
      >
        {cells.map(renderBaseCell)}
      </tr>
    );
  };

  /**
   * Render an individual row of the table.
   */
  const renderRow = (
    row: Row<typeof stockFeatures, RendererVideo>,
    sortedIndex: number,
  ) => {
    const selected =
      row.getIsSelected() ||
      (!table.getIsSomeRowsSelected() && row.index === 0);

    return (
      <Fragment key={row.id}>
        {renderBaseRow(row, selected, sortedIndex)}
      </Fragment>
    );
  };

  const renderTableBody = () => {
    const { rows } = table.getRowModel();
    return <tbody>{rows.map((row, i) => renderRow(row, i))}</tbody>;
  };

  /**
   * For performance reasons we render videos in pages of 100. The component
   * returns buttons to navigate the pages in the list.
   */
  const renderPagnationButtons = () => {
    const current = table.state.pagination.pageIndex + 1;
    const total = table.getPageCount().toLocaleString();
    const indicator = `${current} of ${total}`;

    return (
      <div className="grid w-full grid-cols-3 items-center border-t border-video-border pt-2">
        <div className="flex gap-2">
          <SelectRangeShortcut language={language} />
          <SelectMultiShortcut language={language} />
        </div>

        <div className="flex justify-center items-center gap-2">
          <Button
            className="p-1"
            onClick={() => table.firstPage()}
            disabled={!table.getCanPreviousPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronsLeft size={16} />
          </Button>

          <Button
            className="p-1"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronLeft size={16} />
          </Button>

          <span className="flex items-center gap-1 text-foreground text-sm">
            {indicator}
          </span>

          <Button
            className="p-1"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronRight size={16} />
          </Button>

          <Button
            className="p-1"
            onClick={() => table.lastPage()}
            disabled={!table.getCanNextPage()}
            size="xs"
            variant="secondary"
          >
            <ChevronsRight size={16} />
          </Button>
        </div>

        <div className="justify-end flex gap-2 items-center text-foreground-lighter text-sm">
          <NavigateShortcut language={language} />
          <SelectAllShortcut language={language} />
        </div>
      </div>
    );
  };

  return (
    <div className="w-full h-full overflow-hidden px-2">
      <ScrollArea withScrollIndicators={false} className="h-full w-full">
        <div className="pb-2 px-4">
          <table className="table-fixed w-full">
            {renderColGroup()}
            {renderTableHeader()}
            {renderTableBody()}
          </table>
          {renderPagnationButtons()}
        </div>
      </ScrollArea>
    </div>
  );
};

export default VideoSelectionTable;
