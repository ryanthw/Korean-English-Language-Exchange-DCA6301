import express from 'express';
import {
  checkToday,
  deleteEntry,
  getEntry,
  getToday,
  listEntries,
  saveToday,
} from '../controller/journalController.js';

// Writing Journal API, mounted at /api/journal (api.md → "New endpoints — Writing Journal").
// app.js already applies requireAuth to /api and the origin (CSRF) check to every write.
const router = express.Router();

router.get('/today', getToday);
router.put('/today', saveToday);
router.post('/today/check', checkToday);
router.get('/entries', listEntries);
router.get('/entries/:id', getEntry);
router.delete('/entries/:id', deleteEntry);

export default router;
