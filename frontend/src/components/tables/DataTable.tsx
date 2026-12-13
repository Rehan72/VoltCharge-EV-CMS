import React, { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState, Pagination, TableSkeleton } from '@/components/common/CommonBlocks';
import type { PaginationMeta } from '@/types';

export interface Column<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number | Date | null | undefined;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  meta?: PaginationMeta;
  onPageChange?: (page: number) => void;
  onRowClick?: (row: T) => void;
}

export function DataTable<T extends { _id?: string; id?: string }>({
  columns,
  data,
  loading,
  error,
  onRetry,
  emptyTitle,
  emptyDescription,
  meta,
  onPageChange,
  onRowClick,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({});

  const displayedColumns = columns.filter((column) => visibleColumns[column.key] !== false);
  const sortedRows = data.map((row, index) => ({ row, index }));

  if (sort) {
    const sortColumn = columns.find((column) => column.key === sort.key);
    if (sortColumn?.sortValue) {
      sortedRows.sort((left, right) => {
        const leftValue = sortColumn.sortValue?.(left.row);
        const rightValue = sortColumn.sortValue?.(right.row);

        if (leftValue == null || rightValue == null) {
          if (leftValue == null && rightValue == null) return left.index - right.index;
          return leftValue == null ? 1 : -1;
        }

        let comparison: number;
        if (leftValue instanceof Date && rightValue instanceof Date) {
          comparison = leftValue.getTime() - rightValue.getTime();
        } else if (typeof leftValue === 'number' && typeof rightValue === 'number') {
          comparison = leftValue - rightValue;
        } else {
          comparison = String(leftValue).localeCompare(String(rightValue), undefined, {
            numeric: true,
            sensitivity: 'base',
          });
        }

        return (sort.direction === 'asc' ? comparison : -comparison) || left.index - right.index;
      });
    }
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  return (
    <Card className="overflow-hidden">
      {loading ? (
        <TableSkeleton cols={columns.length} />
      ) : data.length === 0 ? (
        <div className="p-4">
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <tr>
                  {displayedColumns.map((col) => {
                    const activeSort = sort?.key === col.key;
                    const currentDirection = activeSort ? sort?.direction : undefined;
                    const nextDirection = currentDirection === 'asc' ? 'desc' : 'asc';

                    return (
                      <th
                        key={col.key}
                        aria-sort={
                          activeSort
                            ? currentDirection === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : undefined
                        }
                        className={`px-4 py-3 whitespace-nowrap ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        }`}
                      >
                        {col.sortValue ? (
                          <button
                            type="button"
                            aria-label={`Sort ${col.header} ${nextDirection} on the current loaded page`}
                            onClick={() => setSort({ key: col.key, direction: nextDirection })}
                            className="inline-flex items-center gap-1 text-inherit hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
                          >
                            {col.header}
                            <span aria-hidden="true">
                              {activeSort
                                ? currentDirection === 'asc'
                                  ? String.fromCharCode(8593)
                                  : String.fromCharCode(8595)
                                : String.fromCharCode(8597)}
                            </span>
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {sortedRows.map(({ row, index }) => (
                  <tr
                    key={row._id || row.id || index}
                    onClick={() => onRowClick?.(row)}
                    onKeyDown={(event) => {
                      if (
                        onRowClick &&
                        event.target === event.currentTarget &&
                        (event.key === 'Enter' || event.key === ' ')
                      ) {
                        event.preventDefault();
                        onRowClick(row);
                      }
                    }}
                    tabIndex={onRowClick ? 0 : undefined}
                    className={`transition-colors hover:bg-[var(--bg-elevated)]/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600 ${
                      onRowClick ? 'cursor-pointer' : ''
                    }`}
                  >
                    {displayedColumns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-4 py-3 text-[var(--text-primary)] ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        }`}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-2">
            <p className="sr-only" aria-live="polite">
              {sort
                ? `Sorted by ${columns.find((column) => column.key === sort.key)?.header} ${
                    sort.direction === 'asc' ? 'ascending' : 'descending'
                  } on the current loaded page.`
                : 'Table is showing the current loaded page.'}
            </p>
            <details className="relative text-xs">
              <summary className="cursor-pointer rounded px-2 py-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]">
                Columns
              </summary>
              <fieldset className="absolute bottom-full left-0 z-10 mb-1 max-h-64 min-w-48 overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 shadow-lg">
                <legend className="px-1 font-semibold text-[var(--text-primary)]">
                  Show columns
                </legend>
                {columns.map((column) => {
                  const isVisible = visibleColumns[column.key] !== false;
                  const onlyVisibleColumn = isVisible && displayedColumns.length === 1;

                  return (
                    <label
                      key={column.key}
                      className="flex cursor-pointer items-center gap-2 whitespace-nowrap py-1 text-[var(--text-primary)]"
                    >
                      <input
                        type="checkbox"
                        checked={isVisible}
                        disabled={onlyVisibleColumn}
                        onChange={(event) => {
                          const isChecked = event.currentTarget.checked;
                          setVisibleColumns((current) => ({ ...current, [column.key]: isChecked }));
                          if (!isChecked && sort?.key === column.key) setSort(null);
                        }}
                      />
                      {column.header}
                    </label>
                  );
                })}
              </fieldset>
            </details>
          </div>
          {onPageChange && <Pagination meta={meta} onPageChange={onPageChange} />}
        </>
      )}
    </Card>
  );
}
