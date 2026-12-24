'use strict';

const path = require('path');
const express = require('express');

const { db } = require('./db');
const { register, login, requireAuth } = require('./auth');
const { ApiError, badRequest, notFound } = require('./validate');
const rateLimit = require('./ratelimit');
const { requestContext, rememberMount, logUnhandled } = require('./requestlog');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.WALLET_HOST?.trim() || '127.0.0.1';
const VERSION = '1.0.0';

const app = express();
// Before the body parser: a request refused for bad JSON still gets an id, so
// even that 400 can be found in the log by the reference its caller was shown.
app.use(requestContext);
// `verify` records how many bytes the JSON body had, so a route with a tighter
// limit than the global parser (the AI draft route, 8 KiB) can refuse a large
// body without re-serialising it. The global limit itself is unchanged.
app.use(express.json({
  verify: (req, res, buf) => { req.rawBodyBytes = buf.length; },
}));

// --------------------------------------------------------------------- public

// No auth, and it must not touch user data (spec §5).
app.get('/api/health', (req, res) => {
  let dbState = 'ok';
  try {
    db.prepare('SELECT 1').get();
  } catch {
    dbState = 'error';
  }
  res.status(200).json({ status: 'ok', version: VERSION, db: dbState });
});

// Express 5 forwards a rejected promise to the error handler on its own, so
// there is no try/catch here and the single error renderer below still sees
// everything (spec §5).
app.post('/api/auth/register', async (req, res) => {
  const body = req.body || {};
  res.status(201).json({ token: await register(body.email, body.password) });
});

app.post('/api/auth/login', async (req, res) => {
  const body = req.body || {};
  const email = body.email;

  // Before bcrypt, deliberately — the cost of hashing is what BUG-004 was
  // about, so a limiter that ran after it would protect nothing (D-016).
  rateLimit.check(email, req.ip);

  try {
    const token = await login(email, body.password);
    rateLimit.clear(email, req.ip);
    res.status(200).json({ token });
  } catch (err) {
    // Only a rejected credential counts. A malformed request is somebody's
    // broken client, not a guess, and locking them out would be noise.
    if (err instanceof ApiError && err.status === 401) {
      rateLimit.recordFailure(email, req.ip);
    }
    throw err;
  }
});

// ------------------------------------------------------------------ protected

// rememberMount first on each: the request log names routes by their pattern,
// and an error leaving a router takes the mount path with it (requestlog.js).
app.use('/api/categories', rememberMount, requireAuth, require('./routes/categories'));
app.use('/api/transactions', rememberMount, requireAuth, require('./routes/transactions'));
app.use('/api/imports', rememberMount, requireAuth, require('./routes/imports'));
app.use('/api/schedules', rememberMount, requireAuth, require('./routes/schedules'));
app.use('/api/summary', rememberMount, requireAuth, require('./routes/summary'));
app.use('/api/settings', rememberMount, requireAuth, require('./routes/settings'));
app.use('/api/ai', rememberMount, requireAuth, require('./routes/ai'));
app.use('/api/goals', rememberMount, requireAuth, require('./routes/goals'));
app.use('/api/backup', rememberMount, requireAuth, require('./routes/backup'));

// The app itself. Declared after the API so that no static file can ever
// shadow an endpoint.
// Only the browser OCR entry points are public. Keep node_modules private.
const ocrAssets = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract.esm.min.js': 'tesseract.js/dist/tesseract.esm.min.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};
for (const variant of ['', '-simd', '-relaxedsimd']) {
  const name = 'tesseract-core' + variant + '-lstm.wasm.js';
  ocrAssets[name] = 'tesseract.js-core/' + name;
}
app.use('/ocr', (req, res, next) => {
  const file = req.path.slice(1);
  if (!['GET', 'HEAD'].includes(req.method) || !Object.hasOwn(ocrAssets, file)) return next();
  res.sendFile(path.join(__dirname, '..', 'node_modules', ocrAssets[file]));
});
app.use(express.static(path.join(__dirname, '..', 'public')));

// An unknown /api path is a 404 in the standard error shape, not Express's
// default HTML page — a client parsing JSON should never receive markup.
app.use('/api', (req, res, next) =>
  next(notFound(`No such endpoint: ${req.method} ${req.originalUrl}`))
);

// ---------------------------------------------------------------------- error

// The single place an error body is written. Everything upstream throws.
app.use((err, req, res, next) => {
  // A malformed JSON body is rejected by express.json() before any handler
  // runs. Left alone it would surface as a 500, and spec §5 says a 500 must
  // never be reachable through the UI.
  if (err && err.type === 'entity.parse.failed') {
    err = badRequest('Request body is not valid JSON');
  }
  // BUG-019: an oversized body used to fall through to the 500 below and be
  // logged whole as UNHANDLED. It is the client's request that is too large,
  // and mapping it here also keeps the body out of the log.
  if (err && err.type === 'entity.too.large') {
    err = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  if (err instanceof ApiError) {
    // A 429 that does not say when to come back is a 429 the client has to
    // guess about (spec §5, D-016).
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }

  // Anything reaching here is a bug in this app, so log it whole rather than
  // swallowing it — the response stays deliberately vague, and the request id
  // in its header is what connects the person who saw it to this line.
  logUnhandled(req, err);
  res.status(500).json({
    error: { code: 'INTERNAL', message: 'Unexpected server error' },
  });
});

app.listen(PORT, HOST, () => {
  const urlHost = HOST.includes(':') ? `[${HOST}]` : HOST;
  console.log(`wallet ${VERSION} listening on http://${urlHost}:${PORT}`);
});

module.exports = app;
