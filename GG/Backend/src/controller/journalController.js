// Writing Journal endpoints (api.md → "New endpoints — Writing Journal"; tasks/062-journal-api.md).
// Identity comes from req.user.id (requireAuth for all of /api); any userId in a request is ignored.
// This file validates the input (zod) and maps errors to the api.md body; the service does the work.
import { z } from 'zod';
import { LlmError } from '../Service/llmGateway.js';
import * as journalService from '../Service/journalService.js';
import { JournalError, JOURNAL_PAGE_DEFAULT, JOURNAL_PAGE_MAX, MAX_JOURNAL_CHARS } from '../Service/journalService.js';

const contentField = z.string({ required_error: 'content is required', invalid_type_error: 'content must be a string' })
  .trim()
  .min(1, 'content is required')
  .max(MAX_JOURNAL_CHARS, `content can be at most ${MAX_JOURNAL_CHARS} characters`);

const isRealDate = (value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const saveSchema = z.object({ content: contentField });
export const checkSchema = z.object({ content: contentField.optional() });
export const listSchema = z.object({
  before: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'before must be YYYY-MM-DD').refine(isRealDate, 'before must be a real date').optional(),
  limit: z.string().regex(/^[1-9]\d*$/, 'limit must be a positive whole number').optional(),
});

export function parseBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  throw new JournalError(400, 'VALIDATION_ERROR', 'Invalid request.', {
    details: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  });
}

/** ?before&limit → { before, limit }. limit defaults to 20 and is capped at 50. */
export function parseListQuery(query) {
  const { before, limit } = parseBody(listSchema, query);
  return {
    before: before ?? null,
    limit: limit ? Math.min(Number(limit), JOURNAL_PAGE_MAX) : JOURNAL_PAGE_DEFAULT,
  };
}

/** Path id → positive integer, or null (the service answers 404). */
export const parseId = (value) => (/^[1-9]\d*$/.test(String(value)) ? Number(value) : null);

/** Maps service and gateway errors to the api.md error body; anything else is a 500. */
export function sendJournalError(res, err, label) {
  if (err instanceof JournalError) {
    if (err.extra?.retryAfterSeconds) res.set('Retry-After', String(err.extra.retryAfterSeconds));
    return res.status(err.status).json({ message: err.message, code: err.code, ...err.extra });
  }
  if (err instanceof LlmError) {
    const body = { message: err.message, code: err.code };
    if (err.code === 'RATE_LIMITED') {
      body.retryAfterSeconds = err.retryAfterSeconds;
      body.scope = err.scope;
      res.set('Retry-After', String(err.retryAfterSeconds));
    }
    return res.status(err.status).json(body);
  }
  console.error(`[journal] ${label} failed:`, err?.message || err);
  return res.status(500).json({ message: 'Internal server error' });
}

/** The route handlers over `service` (tests pass a fake). */
export function createJournalController(service = journalService) {
  const handle = (label, run) => async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store'); // private, per-user data
      return await run(req, res);
    } catch (err) {
      return sendJournalError(res, err, label);
    }
  };

  return {
    getToday: handle('get today', async (req, res) => res.status(200).json(await service.getToday(req.user.id))),

    saveToday: handle('save today', async (req, res) => {
      const { content } = parseBody(saveSchema, req.body);
      return res.status(200).json(await service.saveToday(req.user.id, content));
    }),

    checkToday: handle('check', async (req, res) => {
      const { content } = parseBody(checkSchema, req.body);
      return res.status(200).json(await service.checkToday(req.user.id, { content }));
    }),

    listEntries: handle('list entries', async (req, res) =>
      res.status(200).json(await service.listEntries(req.user.id, parseListQuery(req.query)))),

    getEntry: handle('get entry', async (req, res) =>
      res.status(200).json(await service.getEntry(req.user.id, parseId(req.params.id)))),

    deleteEntry: handle('delete entry', async (req, res) => {
      await service.deleteEntry(req.user.id, parseId(req.params.id));
      return res.status(204).end();
    }),
  };
}

export const { getToday, saveToday, checkToday, listEntries, getEntry, deleteEntry } = createJournalController();
