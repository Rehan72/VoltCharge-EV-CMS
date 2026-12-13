export function parsePagination(query: Record<string, any>) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

export function parseSort(
  query: Record<string, any>,
  defaultSort: Record<string, 1 | -1> = { createdAt: -1 },
  allowedFields: string[] = []
) {
  const sortBy = query.sortBy as string | undefined;
  const sortOrder: 1 | -1 = query.sortOrder === 'asc' ? 1 : -1;
  if (sortBy && (allowedFields.length === 0 || allowedFields.includes(sortBy))) {
    return { [sortBy]: sortOrder };
  }
  return defaultSort;
}

export function buildSearchFilter(search: unknown, fields: string[] = []) {
  if (typeof search !== 'string' || !search.trim() || fields.length === 0) return null;
  const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  return {
    $or: fields.map((field) => ({ [field]: regex })),
  };
}
