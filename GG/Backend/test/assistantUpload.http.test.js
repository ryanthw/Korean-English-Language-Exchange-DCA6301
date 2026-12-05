// AI Assistant voice clip upload limit (D6KELE-127, task 090). A small Express app with the real
// middleware in front of a stub handler; no MySQL, no Gemini.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import {
  ASSISTANT_AUDIO_MAX_BYTES,
  FILE_TOO_LARGE_ERROR,
  INVALID_FILE_TYPE_ERROR,
  INVALID_UPLOAD_ERROR,
  assistantAudioUpload,
} from '../src/middleware/assistantUpload.js';

let server;
let url;
before(async () => {
  const app = express();
  app.post('/chat', assistantAudioUpload(), (req, res) => {
    res.json({ size: req.file?.size ?? null, mimetype: req.file?.mimetype ?? null, message: req.body.message ?? null });
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${server.address().port}/chat`;
});
after(() => server.close());

const post = async (files, fields = { message: 'hi' }) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const [field, bytes, type] of files) form.append(field, new Blob([new Uint8Array(bytes)], { type }), 'clip.webm');
  const res = await fetch(url, { method: 'POST', body: form });
  return { status: res.status, body: await res.json() };
};

describe('assistant voice clip upload', () => {
  test('the limit is 10 MB (was 100 MB)', () => {
    assert.equal(ASSISTANT_AUDIO_MAX_BYTES, 10 * 1024 * 1024);
  });

  test('a clip within the limit reaches the handler with the text fields', async () => {
    const { status, body } = await post([['audioFile', 64 * 1024, 'audio/webm']]);
    assert.equal(status, 200);
    assert.deepEqual(body, { size: 64 * 1024, mimetype: 'audio/webm', message: 'hi' });
  });

  test('exactly at the limit is accepted', async () => {
    const { status, body } = await post([['audioFile', ASSISTANT_AUDIO_MAX_BYTES, 'audio/webm']]);
    assert.equal(status, 200);
    assert.equal(body.size, ASSISTANT_AUDIO_MAX_BYTES);
  });

  test('over the limit → 413 FILE_TOO_LARGE (was a generic 500)', async () => {
    const { status, body } = await post([['audioFile', ASSISTANT_AUDIO_MAX_BYTES + 1, 'audio/webm']]);
    assert.equal(status, 413);
    assert.deepEqual(body, { code: 'FILE_TOO_LARGE', error: FILE_TOO_LARGE_ERROR });
  });

  test('not audio → 400 INVALID_FILE_TYPE', async () => {
    const { status, body } = await post([['audioFile', 1024, 'image/png']]);
    assert.equal(status, 400);
    assert.deepEqual(body, { code: 'INVALID_FILE_TYPE', error: INVALID_FILE_TYPE_ERROR });
  });

  test('a second file or another field → 400 INVALID_UPLOAD', async () => {
    for (const files of [
      [['audioFile', 1024, 'audio/webm'], ['audioFile', 1024, 'audio/webm']],
      [['somethingElse', 1024, 'audio/webm']],
    ]) {
      const { status, body } = await post(files);
      assert.equal(status, 400);
      assert.deepEqual(body, { code: 'INVALID_UPLOAD', error: INVALID_UPLOAD_ERROR });
    }
  });

  test('a text-only message (no file) still works', async () => {
    const { status, body } = await post([], { message: 'hello' });
    assert.equal(status, 200);
    assert.equal(body.message, 'hello');
  });

  test('the assistant chat route uses this middleware, and no 100 MB in-memory upload is left', () => {
    const api = readFileSync(new URL('../src/route/api.js', import.meta.url), 'utf8');
    assert.match(api, /'\/ai-assistant\/chat', assistantAudioUpload\(\)/);
    assert.doesNotMatch(api, /memoryStorage/);
  });
});
