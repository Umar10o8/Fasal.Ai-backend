export function notFound(req, res, next) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  })
}

export function errorHandler(err, req, res, next) {
  console.error(err)

  if (err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      message: 'That record already exists',
    })
  }

  const status = err.statusCode || 500
  // An unexpected error's text can name tables and queries: keep it in the log, not in production answers.
  const hidden = status >= 500 && process.env.NODE_ENV === 'production'
  res.status(status).json({
    success: false,
    message: hidden ? 'Internal server error' : err.message || 'Internal server error',
  })
}
