import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from "dotenv"; dotenv.config();
import db from "../../models/index.js";

// Same default as .env.example and the LLM Gateway. gemini-2.5-flash-lite is closed to new Google
// projects (404), so it must not be hardcoded here (D6KELE-125, task 088). Moving this tool into
// llmGateway stays in D6KELE-122.
export const DEFAULT_PRONUNCIATION_MODEL = "gemini-3.5-flash-lite";

/** The model to use: GEMINI_MODEL, like the other v5 Gemini callers, read on every call. */
export function pronunciationModelName(env = process.env) {
  return String(env.GEMINI_MODEL ?? "").trim() || DEFAULT_PRONUNCIATION_MODEL;
}

function defaultModel() {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return genAI.getGenerativeModel({ model: pronunciationModelName() });
}

/** The model's score as a number from 1 to 10, or null when the answer isn't one ("7.5" → 7.5, "great" → null). */
export function parseRating(text) {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:\/\s*10)?\s*$/.exec(String(text ?? ""));
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 1 && value <= 10 ? value : null;
}

/** PronunciationRatings.rating is an INTEGER column, so the score is rounded before it's saved. */
export async function addRating(userId, rating) {
  try {
    await db.PronunciationRating.create({ userId, rating: Math.round(rating) });
    return true;
  } catch (error) {
    console.error(`[pronunciationHelp] could not save the rating: ${error?.message || error}`);
    return false;
  }
}

/**
 * The assistant's reply for a pronunciation result: the score line (only for a valid score) and the
 * feedback. Nothing meant for a model ends up in front of the user.
 */
export function formatPronunciationReply({ success, numericalRating, qualitativeResponse } = {}) {
  if (!success) return "I'm sorry, something went wrong.";
  const parts = [];
  if (typeof numericalRating === "number" && Number.isFinite(numericalRating)) {
    parts.push(`Your pronunciation is rated at a ${numericalRating} out of 10`);
  }
  const feedback = typeof qualitativeResponse === "string" ? qualitativeResponse.trim() : "";
  if (feedback) parts.push(feedback);
  return parts.length ? parts.join("\n\n") : "I'm sorry, something went wrong.";
}

const QUANT_PROMPT = `
      Given this audio recording, give the user a score from 1-10 (decimal is fine) based on their pronunciation. Grade the user ONLY on their pronunciation, not grammar or anything else.

    Return ONLY the number, such as 7.5 or 2.3.
`;

const QUAL_PROMPT = `
      Given this audio recording, give the user qualitative feedback on their pronunciation.
      Do not give the user a numerical grade. Give the user specific things that they can improve on in their chosen language.
`;

/**
 * @param {{ userId: number, audioPart: object }} args
 * @param {{ model?: { generateContent: Function }, saveRating?: typeof addRating }} [deps] tests inject fakes
 */
export async function pronunciationHelp(args, { model, saveRating = addRating } = {}) {
  try {
    const { userId, audioPart } = args;
    console.log(`[pronunciationHelp] called with userId: ${userId} and audio file`);

    if (!userId) {
      return {
        success: false,
        error: "userId is required",
      };
    }
    const gemini = model ?? defaultModel();

    const quantResponse = await gemini.generateContent({
      contents: [{ role: "user", parts: [{ text: QUANT_PROMPT }].concat(audioPart) }]
    });
    const numericalRating = parseRating(quantResponse.response.text());

    const qualResponse = await gemini.generateContent({
      contents: [{ role: "user", parts: [{ text: QUAL_PROMPT }].concat(audioPart) }]
    });
    const qualResponseText = qualResponse.response.text();

    // Only a real score is saved (the column is NOT NULL; NaN used to fail here unnoticed).
    const savedToDB = numericalRating === null ? false : await saveRating(userId, numericalRating);

    return {
      success: true,
      numericalRating,
      qualitativeResponse: qualResponseText,
      savedToDB,
    };
  } catch (error) {
    console.error(`[pronunciationHelp] failed: ${error?.message || error}`);
    return {
      success: false,
      error: "Pronunciation check failed",
    };
  }
}
