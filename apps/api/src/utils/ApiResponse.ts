import type { Response } from 'express';

export class ApiResponse {
  static success(
    res: Response,
    data: unknown = null,
    message = 'Success',
    statusCode = 200,
    meta: unknown = undefined
  ) {
    const payload: Record<string, unknown> = { success: true, message, data };
    if (meta !== undefined) payload.meta = meta;
    return res.status(statusCode).json(payload);
  }

  static paginated(
    res: Response,
    items: unknown[],
    total: number,
    page: number,
    limit: number,
    message = 'Success'
  ) {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return res.status(200).json({
      success: true,
      message,
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  }
}
