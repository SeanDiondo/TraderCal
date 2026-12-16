import 'dotenv/config';
import express, { type RequestHandler } from 'express';
import { GET as cryo } from './api/cryogenesis';
import cors from 'cors';
import bodyParser from 'body-parser';
import { POST as register } from './api/auth/register';
import { POST as login, GET as session, DELETE as logout } from './api/auth/login';
import { POST as contact } from './api/contact';
import { GET as news } from './api/news';
import { GET as listJournal, POST as createJournalEntry } from './api/journal';
import { PUT as updateJournalEntry, DELETE as deleteJournalEntry } from './api/journal/[id]';
import { GET as calendarCron } from './api/cron/calendar';
import { isManilaSyncTime, manilaDate } from './src/server/economicCalendar/provider';
import { syncDailyCalendar } from './api/news';

const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean),
);
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
}));
app.disable('x-powered-by');
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});
app.use(bodyParser.json());

function bridge(handler: (request: Request) => Promise<Response>): RequestHandler {
  return async (req, res, next) => {
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (['host', 'content-length', 'connection', 'transfer-encoding'].includes(name.toLowerCase())) continue;
        if (typeof value === 'string') headers.set(name, value);
        else if (Array.isArray(value)) headers.set(name, value.join(', '));
      }

      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const request = new Request(`http://localhost${req.originalUrl}`, {
        method: req.method,
        headers,
        ...(hasBody ? { body: JSON.stringify(req.body ?? {}) } : {}),
      });
      const response = await handler(request);
      response.headers.forEach((value, name) => res.setHeader(name, value));
      res.status(response.status).send(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      next(error);
    }
  };
}

app.post('/api/auth/register', bridge(register));
app.post('/api/auth/login', bridge(login));
app.get('/api/auth/login', bridge(session));
app.delete('/api/auth/login', bridge(logout));
app.post('/api/contact', bridge(contact));
app.get('/api/cryogenesis',bridge(cryo));
app.post('/api/cryogenesis',bridge(cryo));
app.post('/api/cryo-engine',bridge(cryo));
app.get('/api/news', bridge(news));
app.get('/api/cron/calendar', bridge(calendarCron));
app.get('/api/journal', bridge(listJournal));
app.post('/api/journal', bridge(createJournalEntry));
app.put('/api/journal/:id', (req, _res, next) => {
  bridge(request => updateJournalEntry(request, { params: { id: req.params.id } }))(req, _res, next);
});
app.delete('/api/journal/:id', (req, _res, next) => {
  bridge(request => deleteJournalEntry(request, { params: { id: req.params.id } }))(req, _res, next);
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

app.use(((err, _req, res, next) => {
  if (res.headersSent) return next(new Error("Response interrupted"));
  res.status(err.status === 400 ? 400 : 500).json({ success: false, message: 'Request failed' });
}) as express.ErrorRequestHandler);

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  let lastCheckedMinute = '';
  setInterval(() => {
    const now = new Date();
    const minuteKey = manilaDate(now);
    if (isManilaSyncTime(now) && minuteKey !== lastCheckedMinute) {
      lastCheckedMinute = minuteKey;
      void syncDailyCalendar().catch(() => console.error('Economic calendar daily sync failed'));
    }
  }, 30_000);
});
