// AI Assistant pronunciation help (D6KELE-125, task 088): model choice, score parsing, what is saved
// and what the user sees. No Gemini and no MySQL: the model and the rating saver are fakes.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  DEFAULT_PRONUNCIATION_MODEL,
  pronunciationModelName,
  parseRating,
  formatPronunciationReply,
  pronunciationHelp,
} = await import('../src/mcp/tools/pronunciation.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');

const audioPart = { inlineData: { data: 'AAAA', mimeType: 'audio/webm' } };

/** A fake legacy-SDK model that answers the score prompt, then the feedback prompt. */
const fakeModel = (scoreText, feedback = 'Try a softer ㄹ sound.') => {
  const calls = [];
  const answers = [scoreText, feedback];
  return {
    calls,
    generateContent: async (req) => {
      calls.push(req);
      const text = answers[calls.length - 1];
      return { response: { text: () => text } };
    },
  };
};
const fakeSaver = () => {
  const saved = [];
  const save = async (userId, rating) => {
    saved.push([userId, rating]);
    return true;
  };
  return { saved, save };
};

describe('pronunciation model', () => {
  it('uses GEMINI_MODEL like the other v5 callers, else the .env.example default', () => {
    assert.equal(pronunciationModelName({ GEMINI_MODEL: 'gemini-3.1-flash-lite' }), 'gemini-3.1-flash-lite');
    assert.equal(pronunciationModelName({}), DEFAULT_PRONUNCIATION_MODEL);
    assert.equal(pronunciationModelName({ GEMINI_MODEL: '  ' }), DEFAULT_PRONUNCIATION_MODEL);
    assert.equal(DEFAULT_PRONUNCIATION_MODEL, 'gemini-3.5-flash-lite');
  });

  it('no longer hardcodes gemini-2.5-flash-lite (closed to new Google projects)', () => {
    const source = readFileSync(new URL('../src/mcp/tools/pronunciation.js', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /model:\s*["']gemini-2\.5/);
  });
});

describe('parseRating', () => {
  it('accepts a number from 1 to 10', () => {
    assert.equal(parseRating('7.5'), 7.5);
    assert.equal(parseRating(' 10 \n'), 10);
    assert.equal(parseRating('8/10'), 8);
    assert.equal(parseRating('1'), 1);
  });

  it('returns null for anything else (parseFloat used to give NaN or a partial number)', () => {
    for (const text of ['great', '', null, undefined, 'NaN', '0', '11', '-3', '7.5 out of 10, nice', 'about 7']) {
      assert.equal(parseRating(text), null, JSON.stringify(text));
    }
  });
});

describe('formatPronunciationReply', () => {
  it('shows the score and the feedback, and no text meant for a model', () => {
    const reply = formatPronunciationReply({ success: true, numericalRating: 7.5, qualitativeResponse: 'Nice vowels.' });
    assert.equal(reply, 'Your pronunciation is rated at a 7.5 out of 10\n\nNice vowels.');
    assert.doesNotMatch(reply, /Output the following/);
  });

  it('leaves out the score line without a valid score', () => {
    for (const numericalRating of [null, undefined, NaN]) {
      assert.equal(formatPronunciationReply({ success: true, numericalRating, qualitativeResponse: 'Nice vowels.' }), 'Nice vowels.');
    }
  });

  it('a failed check gets the apology', () => {
    assert.equal(formatPronunciationReply({ success: false }), "I'm sorry, something went wrong.");
    assert.equal(formatPronunciationReply({ success: true, numericalRating: null, qualitativeResponse: '  ' }), "I'm sorry, something went wrong.");
  });
});

describe('pronunciationHelp', () => {
  it('a valid score is returned and saved; both prompts get the audio', async () => {
    const model = fakeModel('7.5');
    const { saved, save } = fakeSaver();
    const result = await pronunciationHelp({ userId: 42, audioPart }, { model, saveRating: save });
    assert.deepEqual(result, { success: true, numericalRating: 7.5, qualitativeResponse: 'Try a softer ㄹ sound.', savedToDB: true });
    assert.deepEqual(saved, [[42, 7.5]]);
    assert.equal(model.calls.length, 2);
    for (const call of model.calls) assert.deepEqual(call.contents[0].parts[1], audioPart);
  });

  it('a non-numeric score → no score, nothing saved, feedback still returned', async () => {
    const { saved, save } = fakeSaver();
    const result = await pronunciationHelp({ userId: 42, audioPart }, { model: fakeModel('Pretty good!'), saveRating: save });
    assert.equal(result.success, true);
    assert.equal(result.numericalRating, null);
    assert.equal(result.savedToDB, false);
    assert.deepEqual(saved, []);
  });

  it('a Gemini error → success false with a plain message (no raw error object)', async () => {
    const model = { generateContent: async () => { throw new Error('[GoogleGenerativeAI Error]: 404 model not found'); } };
    const original = console.error;
    console.error = () => {};
    try {
      const result = await pronunciationHelp({ userId: 42, audioPart }, { model, saveRating: fakeSaver().save });
      assert.deepEqual(result, { success: false, error: 'Pronunciation check failed' });
    } finally {
      console.error = original;
    }
  });
});

// Open DB pools would keep the test process alive.
after(async () => {
  await db.sequelize.close().catch(() => {});
  await Promise.resolve(pool?.end?.()).catch(() => {});
});
