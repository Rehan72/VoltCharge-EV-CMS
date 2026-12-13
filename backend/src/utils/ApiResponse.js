export class ApiResponse {
  static success(res, data = null, message = 'Success', statusCode = 200, meta = undefined) {
    const payload = {
      success: true,
      message,
      data,
    };
    if (meta !== undefined) {
      payload.meta = meta;
    }
    return res.status(statusCode).json(payload);
  }

  static paginated(res, items, total, page, limit, message = 'Success', extraMeta = {}) {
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
        ...extraMeta,
      },
    });
  }
}
