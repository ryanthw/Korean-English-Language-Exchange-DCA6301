import { GoogleGenerativeAI } from "@google/generative-ai";
import { recordAiOtherCall } from "../Service/tutorLimits.js";
import dotenv from "dotenv";
dotenv.config();

const GEMINI_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
const genAI = new GoogleGenerativeAI(GEMINI_KEY || "placeholder");
const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });

const LANG_LABEL = {
  en: "English",
  ko: "Korean",
};

function labelFor(code) {
  if (!code) return null;
  const key = String(code).trim().toLowerCase();
  return LANG_LABEL[key] || String(code);
}

// User-facing error text; operator details go to the server log only (D6KELE-126, task 089).
export const UNAVAILABLE_ERROR = "Translation isn't available right now. Please try again later.";
export const BUSY_ERROR = "Translation is busy right now. Please try again in a little while.";

/** Status and body for a failed translation. Same statuses as before; only the text changed. */
export function translateErrorResponse(err) {
  const msg = String(err?.message || err || "");
  console.error("translate error:", msg);
  if (/429|quota|exceeded/i.test(msg)) return { status: 429, body: { error: BUSY_ERROR } };
  if (/403|API key/i.test(msg)) {
    console.error("translate: Gemini rejected GEMINI_API_KEY (invalid or revoked).");
    return { status: 503, body: { error: UNAVAILABLE_ERROR } };
  }
  return { status: 500, body: { error: "Translation failed." } };
}

export async function translate(req, res) {
  try {
    const text = String(req.body?.text ?? "").trim();
    const from = labelFor(req.body?.from);
    const to = labelFor(req.body?.to);

    if (!text) return res.status(400).json({ error: "text is required" });
    if (!to) return res.status(400).json({ error: "to language is required" });

    if (!GEMINI_KEY) {
      console.error("translate: GEMINI_API_KEY is missing (see .env.example).");
      return res.status(503).json({ error: UNAVAILABLE_ERROR });
    }

    const prompt = [
      `Translate the text below ${from ? `from ${from} ` : ""}into ${to}.`,
      "Output ONLY the translation — no quotes, no explanations, no romanization, no notes.",
      "If the text is already in the target language, return it unchanged.",
      "",
      "Text:",
      text,
    ].join("\n");

    const result = await model.generateContent(prompt);
    const translated = (result?.response?.text?.() ?? "").trim();

    if (!translated) {
      return res.status(502).json({ error: "Translation returned empty result." });
    }

    await recordAiOtherCall(req.user.id);
    return res.status(200).json({ translatedText: translated });
  } catch (err) {
    const { status, body } = translateErrorResponse(err);
    return res.status(status).json(body);
  }
}
