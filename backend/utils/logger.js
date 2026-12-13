const crypto = require('crypto');

const formatLog = (level, msg, meta = {}) => {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...meta,
  };
  return JSON.stringify(entry);
};

const logger = {
  info: (msg, meta) => console.log(formatLog('INFO', msg, meta)),
  warn: (msg, meta) => console.warn(formatLog('WARN', msg, meta)),
  error: (msg, meta) => console.error(formatLog('ERROR', msg, meta)),
};

// Geheime Kalender-Tokens in Request-Pfaden maskieren
const sanitizePath = (rawPath) =>
  String(rawPath || '').replace(/(\/calendar\/feed\/)[^/?#]+/i, '$1<REDACTED>');

// Express-Middleware: Korrelations-ID (X-Request-Id) & strukturiertes Request-Logging
const requestLogger = (req, res, next) => {
  const reqId = req.headers['x-request-id'] || crypto.randomUUID().slice(0, 8);
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level]('http_request', {
      requestId: reqId,
      method: req.method,
      path: sanitizePath(req.originalUrl),
      status: res.statusCode,
      durationMs,
      userId: req.user?.id || null,
    });
  });

  next();
};

module.exports = { logger, requestLogger, sanitizePath };
