import { GoogleGenerativeAI } from "@google/generative-ai";
import { isAiAccessAllowed } from "../Service/privacyService.js";
import aiAssistantService from "../Service/aiAssistantService.js";
import { recordAiOtherCall } from "../Service/tutorLimits.js";
import { callPartnerMatching, callSummarizePracticeSession, callScheduleMeeting, callPronunciationHelp } from "../mcp/client.js";
import dotenv from "dotenv";
dotenv.config();

const GEMINI_KEY = process.env.GEMINI_API_KEY;
let warnedMissingGeminiKey = false;

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
const genAI = new GoogleGenerativeAI(GEMINI_KEY || "placeholder");
const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });

/** Google returns 403 if the key was exposed publicly and revoked. */
function isGeminiKeyBlockedError(err) {
  const msg = String(err?.message || err || "");
  return /403|Forbidden|leaked|API key was reported/i.test(msg);
}

/** Free tier / rate limits: 429 and quota-related errors from the Generative Language API. */
function isGeminiQuotaError(err) {
  const msg = String(err?.message || err || "");
  return /429|Too Many Requests|quota|free_tier|ResourceExhausted|exceeded your current quota/i.test(msg);
}

// User-facing error text. Operator details (keys, quota links, raw errors) go to the server log
// only, never into a response (D6KELE-126, task 089).
export const GENERIC_ERROR = "Something went wrong. Please try again.";
export const UNAVAILABLE_ERROR = "The AI assistant isn't available right now. Please try again later.";
export const BUSY_ERROR = "The AI assistant is busy right now. Please try again in a little while.";

/** Status and body for a failed chat turn. The codes are the ones this endpoint already used. */
export function chatErrorResponse(err) {
  if (isGeminiKeyBlockedError(err)) {
    console.error("[AI Assistant] Gemini rejected the API key (invalid, revoked, or reported as leaked). Create a new key at https://aistudio.google.com/apikey , set GEMINI_API_KEY on the server and restart the backend.");
    return { status: 503, body: { code: "GEMINI_KEY_REVOKED", error: UNAVAILABLE_ERROR } };
  }
  if (isGeminiQuotaError(err)) {
    console.warn("[AI Assistant] Gemini quota or rate limit exceeded. See https://ai.google.dev/gemini-api/docs/rate-limits");
    return { status: 503, body: { code: "GEMINI_QUOTA", error: BUSY_ERROR } };
  }
  return { status: 500, body: { error: GENERIC_ERROR } };
}

const conversationStore = new Map();

/**
 * Convert a local file buffer (like one from a multipart form) into a GenerativePart object.
 * @param {Buffer} buffer The file buffer (e.g., req.files.audioFile.data).
 * @param {string} mimeType The file's MIME type (e.g., req.files.audioFile.mimetype).
 * @returns {Part} A Part object for the Gemini API.
 */
function fileToGenerativePart(buffer, mimeType) {
  return {
    inlineData: {
      data: buffer.toString("base64"),
      mimeType,
    },
  };
}

/**
 * Format mcp tool results into user-friendly text
 */
function formatToolResponse(toolName, result) {
  if (result.error) {
    console.log(`ERROR: encountered an error while using ${toolName}: ${result.error}`);
    return "Sorry! I encountered an error and couldn't complete your request. Please try again or contact an administrator.";
  }

  if (toolName === "partnerMatching") {
    if (!result.matches || result.matches.length === 0) {
      return "I couldn't find any compatible practice partners at the moment. Try adjusting your search criteria or check back later!";
    }

    let response = `I found ${result.matches.length} compatible practice partner${result.matches.length > 1 ? "s" : ""} for you:\n\n`;
    
    result.matches.forEach((match, index) => {
      response += `${index + 1}. **${match.firstName} ${match.lastName}**\n`;
      response += `   - Age: ${match.age || "Not specified"}\n`;
      response += `   - Gender: ${match.gender || "Not specified"}\n`;
      if (match.profession) {
        response += `   - Profession: ${match.profession}\n`;
      }
      response += `   - Native Language: ${match.nativeLanguage}\n`;
      response += `   - Learning: ${match.targetLanguage} (${match.targetLanguageProficiency || "Not specified"})\n`;
      if (match.sharedInterests && match.sharedInterests.length > 0) {
        response += `   - Shared Interests: ${match.sharedInterests.join(", ")}\n`;
      }
      if (match.mbti) {
        response += `   - MBTI: ${match.mbti}\n`;
      }
      if (match.zodiac) {
        response += `   - Zodiac: ${match.zodiac}\n`;
      }
      response += `   - Compatibility Score: ${match.compatibilityScore}%\n\n`;
    });

    return response;
  }

  if (toolName === "summarizePracticeSession") {
    // TODO: temporary placeholder for now
    return `Practice session summary: ${JSON.stringify(result, null, 2)}`;
  }

  if (toolName === "scheduleMeeting") {
    if (result.error) {
      return `I couldn't schedule the meeting: ${result.error}${result.details ? `. ${result.details}` : ''}`;
    }

    if (result.success) {
      const { meeting, targetUser } = result;
      return `Great! I've successfully scheduled a meeting with ${targetUser.firstName} ${targetUser.lastName}.\n\n` +
             `Meeting Details:\n` +
             `- Day: ${meeting.day_of_week}\n` +
             `- Time: ${meeting.start_time} - ${meeting.end_time}\n\n` +
             `The meeting has been added to your schedule and will appear on your Scheduler page.`;
    }

    return `Meeting scheduling result: ${JSON.stringify(result, null, 2)}`;
  }

  if (toolName == "pronunciationHelp") {
    const { success, numericalRating, qualitativeResponse } = result;
    if (!success) {
      return "I'm sorry, something went wrong.";
    }
    let output = "Output the following to the user, word for word:\n\n";
    if (numericalRating != null) {
      output += `Your pronunciation is rated at a ${numericalRating} out of 10\n\n`;
    }

    output += qualitativeResponse;
    return output;
  }

  return `Result from ${toolName}: ${JSON.stringify(result, null, 2)}`;
}

/**
 * Extract criteria from user message using Gemini
 */
async function extractCriteria(userMessage) {
  const criteriaPrompt = `
    Analyze this user message and extract any specific criteria they mention for finding practice partners.
    Look for mentions of zodiac signs or MBTI types.
    Respond with ONLY valid JSON:
    {"zodiac": "sign" or null, "mbti": "type" or null}
    
    User message: "${userMessage}"
  `;

  try {
    const response = await model.generateContent(criteriaPrompt);
    const text = response.response.text().trim();
    // Remove markdown code blocks
    const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return {
      zodiac: parsed.zodiac || null,
      mbti: parsed.mbti || null,
    };
  } catch (error) {
    console.error("Error extracting user search criteria:", error);
    return { zodiac: null, mbti: null };
  }
}

/**
 * Single Gemini call for schedule / summarize / partnerMatch intents (reduces free-tier usage vs 3 separate calls).
 * @returns {{ schedule: boolean, summarize: boolean, partnerMatch: boolean, targetName: string|null, zodiac: string|null, mbti: string|null }}
 */
async function classifyTextIntents(userMessage) {
  const classifyPrompt = `You classify ONE user message for a language-exchange app assistant. Reply with ONLY valid JSON (no markdown, no explanation).

Fields:
- schedule: true only if they want to schedule/book/arrange/set up a meeting or practice session with a SPECIFIC person they name (friend). False for finding new random partners or general questions.
- summarize: true only if they explicitly want a summary of a past practice session or conversation with another user.
- partnerMatch: true only if they want to find/discover NEW practice or language-exchange partners (browse/search). False if scheduling with a named person or general tutoring questions.
- targetName: if schedule is true, the person's name (first or full), else null.
- zodiac, mbti: if partnerMatch and they mention zodiac/MBTI, extract; else null.

If ambiguous, prefer false for all booleans. Priority: schedule with a named person over summarize over partnerMatch.

Schema:
{"schedule":false,"summarize":false,"partnerMatch":false,"targetName":null,"zodiac":null,"mbti":null}

User message:
${JSON.stringify(userMessage)}
`;

  const defaults = {
    schedule: false,
    summarize: false,
    partnerMatch: false,
    targetName: null,
    zodiac: null,
    mbti: null,
  };

  try {
    const response = await model.generateContent(classifyPrompt);
    let text = response.response.text().trim();
    text = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return defaults;
    const parsed = JSON.parse(match[0]);
    return {
      schedule: Boolean(parsed.schedule),
      summarize: Boolean(parsed.summarize),
      partnerMatch: Boolean(parsed.partnerMatch),
      targetName: typeof parsed.targetName === "string" && parsed.targetName.trim() ? parsed.targetName.trim() : null,
      zodiac: typeof parsed.zodiac === "string" && parsed.zodiac.trim() ? parsed.zodiac.trim() : null,
      mbti: typeof parsed.mbti === "string" && parsed.mbti.trim() ? parsed.mbti.trim() : null,
    };
  } catch (error) {
    console.error("Error classifying text intents:", error);
    return defaults;
  }
}

async function shouldCheckPronunciation(audioFile) {
  try {
    if (audioFile == null) {
      return false;
    }
    const audioPart = fileToGenerativePart(audioFile.buffer, audioFile.mimetype); 
    const checkPrompt = `
      Does the user want help with pronunciation?

      Answer "yes" if they:
      - Ask directly for pronunciation help
      - Ask for feedback on their speaking
      
      Answer "no" if they:
      - Ask a question but do not request feedback on their speaking (we will simply answer the question instead)

      Respond with ONLY "yes" or "no".
`;
    const parts = [{ text: checkPrompt }].concat(audioPart);
    const contents = [
      {
        role: "user",
        parts: parts
      }
    ];

    // console.log(JSON.stringify(contents));

    const response = await model.generateContent({
      contents: contents
    });
    const text = response.response.text().trim().toLowerCase();
    return text.includes("yes");


  } catch (error) {
    console.error("Error checking pronunciation intent: ", error);
    return false;
  }
}

/**
 * Extract target user name from user message
 */
async function extractTargetUserName(userMessage) {
  const extractPrompt = `
    Extract the name of the person that the user wants to schedule a meeting with.
    
    Look for:
    - Full names (e.g., "John Smith")
    - First names only (e.g., "John")
    - Names mentioned after phrases like "with", "meeting with", "schedule with", etc.
    
    Return ONLY the name(s) found, or "null" if no name is found.
    If both first and last name are mentioned, return both (e.g., "John Smith").
    If only first name is mentioned, return just the first name (e.g., "John").
    Do not include any explanation, quotes, or additional text - just the name or "null".
    
    Examples:
    - "schedule a meeting with Bobby Jones" → "Bobby Jones"
    - "I want to meet with John" → "John"
    - "book a session with Sarah" → "Sarah"
    
    User message: "${userMessage}"
  `;

  try {
    const response = await model.generateContent(extractPrompt);
    const text = response.response.text().trim();
    // Remove markdown code blocks, quotes, and extra whitespace
    const cleaned = text
      .replace(/```json\n?/g, "")
      .replace(/```\n?/g, "")
      .replace(/^["']|["']$/g, '')
      .trim();
    
    if (cleaned.toLowerCase() === "null" || cleaned.length === 0) {
      return null;
    }
    
    return cleaned;
  } catch (error) {
    console.error("Error extracting target user name:", error);
    return null;
  }
}

/**
 * Converts the application's conversation history objects into the
 * structured array format required by the Google Generative AI SDK.
 * @param {Array<Object>} messages - Array of message objects {role: string, content: string}
 * @returns {Array<Object>} Formatted history for the Gemini API.
 */
function formatHistory(messages) {
    return messages.map(msg => ({
        role: msg.role === "user" ? "user" : "model",
        parts: [{ text: msg.content }],
    }));
}

export async function chatWithAssistant(req, res) {
  try {
    if (!GEMINI_KEY || GEMINI_KEY === "your_gemini_api_key_here") {
      if (!warnedMissingGeminiKey) {
        console.warn(
          "[AI Assistant] GEMINI_API_KEY is missing or placeholder. Chat Assistant endpoints will return 503 until configured (see .env.example; get a key at https://aistudio.google.com/apikey)."
        );
        warnedMissingGeminiKey = true;
      }
      return res.status(503).json({ code: "AI_UNAVAILABLE", error: UNAVAILABLE_ERROR });
    }
    const { message, userId, chatId } = req.body;
    console.log(req.body);
    const audioFile = req.file;
    if ((!message && !audioFile) || !userId) {
      return res.status(400).json({ error: "Missing message/audio or userId" });
    }

    // Ensure userId is a number
    const numericUserId = typeof userId === 'string' ? parseInt(userId, 10) : userId;
    if (isNaN(numericUserId)) {
      return res.status(400).json({ 
        error: "Invalid userId", 
        details: `userId must be a number, got: ${userId} (type: ${typeof userId})` 
      });
    }

    let userMessage = message || "[Audio Message]"; // Use placeholder if only audio is sent
    
    console.log(`[AI Assistant] User ${numericUserId} sent message: "${userMessage}"`);

    // Initialize conversation store for user if not exists
    let conversation = conversationStore.get(numericUserId);
    if (!conversation) {
      conversation = {
        messages: [],
        state: null,
        pendingData: {},
      };
      conversationStore.set(numericUserId, conversation);
    }
    
    // Store user's text or placeholder message in history
    conversation.messages.push({ role: "user", content: userMessage });

    let reply;
    let toolUsed = null;
    let toolResult = null;
    
    let wantsScheduleMeeting = false;
    let wantsSummarize = false;
    let wantsPartnerMatching = false;
    let intentTargetName = null;
    let intentZodiac = null;
    let intentMbti = null;
    if (message != null) {
      const ic = await classifyTextIntents(userMessage);
      wantsScheduleMeeting = ic.schedule;
      wantsSummarize = ic.summarize;
      wantsPartnerMatching = ic.partnerMatch;
      intentTargetName = ic.targetName;
      intentZodiac = ic.zodiac;
      intentMbti = ic.mbti;
    }
    const wantsPronunciation = await shouldCheckPronunciation(audioFile);

    // Priority order: scheduleMeeting > summarize > partnerMatching
    // This ensures scheduling takes precedence when a specific user is mentioned
    const toolCalled = wantsScheduleMeeting || wantsSummarize || wantsPartnerMatching || wantsPronunciation;
    if (toolCalled) {
        if (wantsScheduleMeeting) {
            const targetUserName = intentTargetName || (await extractTargetUserName(userMessage));
            if (targetUserName) {
                toolUsed = "scheduleMeeting";
                console.log(`[AI Assistant] Calling scheduleMeeting for user ${numericUserId} with target: ${targetUserName}`);
                toolResult = await callScheduleMeeting(numericUserId, targetUserName);
                console.log(`[AI Assistant] scheduleMeeting result:`, toolResult);
                reply = formatToolResponse("scheduleMeeting", toolResult);
            } else {
                reply = "I'd be happy to schedule a meeting for you! Could you please tell me the name of the user you'd like to schedule a meeting with?";
            }
        } else if (wantsSummarize) {
            console.log(chatId);
            if (chatId) {
                try {

                  const allowed = await isAiAccessAllowed(chatId);

                  if (!allowed) {
                    reply = "Sorry! AI is not allowed in that conversation"; 
                  } else {

                    toolUsed = "summarizePracticeSession";
                    toolResult = await callSummarizePracticeSession(chatId, numericUserId);
                    const modelResponse = await model.generateContent(toolResult.prompt);
                    reply = modelResponse.response.text();
                  }
                } catch (error) {
                    console.error("Error summarizing practice session:", error);
                    reply = "I ran into an issue while trying to summarize that session. Please check the chat ID and permissions.";
                }
            } else {
                reply = "I'd be happy to summarize a practice session! Could you please provide the chat ID from that practice session?";
            }
        } else if (wantsPartnerMatching) {
            toolUsed = "partnerMatching";
            const criteria =
              intentZodiac || intentMbti
                ? { zodiac: intentZodiac, mbti: intentMbti }
                : await extractCriteria(userMessage);
            console.log(`[AI Assistant] Calling partnerMatching for user ${numericUserId} with criteria:`, criteria);
            toolResult = await callPartnerMatching(numericUserId, criteria);
            console.log(`[AI Assistant] partnerMatching result:`, toolResult);
            reply = formatToolResponse("partnerMatching", toolResult);
        } else if (wantsPronunciation) {
            toolUsed = "pronunciationHelp";
            console.log(`[AI Assistant] Calling pronunciationHelp for user ${numericUserId}`);
            toolResult = await callPronunciationHelp(
              fileToGenerativePart(
                audioFile.buffer,
                audioFile.mimetype
              ), 
              numericUserId);
            reply = formatToolResponse(toolUsed, toolResult);
        }
    } else {
      // Regular conversational response
      const systemInstruction = `You are a helpful AI assistant for a language exchange app, where students learning a foreign language are able to practice speaking with students who are native speakers, and both students are able to learn from each other. Help users find practice partners, answer questions about language learning, summarize their practice sessions, and assist with translation.

When giving longer responses, use markdown formatting for clarity: use **bold** for emphasis, and bullet points (- item) for lists. Keep responses concise but friendly.`;

      const historyForModel = formatHistory(
        conversation.messages.slice(0, -1).slice(-10) // up to the last 10 messages before current
      );

      // --- Construct the current user message (input) ---
      let userParts = [];
      
      if (audioFile) {
          const audioPart = fileToGenerativePart(audioFile.buffer, audioFile.mimetype); 
          userParts.push(audioPart);
      }
      
      userParts.push({ text: userMessage }); 

      const contents = [
          { 
              role: "user", 
              parts: [{ text: systemInstruction }] 
          },
          { 
              role: "model", 
              parts: [{ text: "Acknowledged." }]
          },
          ...historyForModel,
        { role: "user", parts: userParts }
      ];

      const aiResponse = await model.generateContent({
          contents: contents
      });

      reply = aiResponse.response.text();
    }
    
    conversation.messages.push({ role: "assistant", content: reply });

    // Counts toward the user's daily "other AI calls" (the limit is checked by requireAiAllowance).
    await recordAiOtherCall(req.user.id);

    return res.json({ reply });
  } catch (err) {
    console.error("chatWithAssistant error:", err);
    const { status, body } = chatErrorResponse(err);
    return res.status(status).json(body);
  }
}

/**
 * Save conversation to database (called after user confirms)
 */
export async function saveConversation(req, res) {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: "Missing userId" });
    }

    // Ensure userId is a number
    const numericUserId = typeof userId === 'string' ? parseInt(userId, 10) : userId;
    if (isNaN(numericUserId)) {
      return res.status(400).json({ error: "Invalid userId" });
    }

    const conversation = conversationStore.get(numericUserId);
    if (!conversation || !conversation.messages || conversation.messages.length === 0) {
      return res.status(404).json({ error: "No conversation found to save" });
    }

    // Check if this is a continuation of an existing conversation
    if (conversation.chatId) {
      // Update existing conversation
      await aiAssistantService.handleUpdateAIChat(conversation.chatId, {
        conversation: conversation,
      });
    } else {
      // Create new conversation
      await aiAssistantService.handleSaveAIChat(numericUserId, {
        conversation: conversation,
      });
    }

    // Clear the conversation from memory
    conversationStore.delete(numericUserId);

    return res.json({ message: "Conversation saved successfully" });
  } catch (err) {
    console.error("saveConversation error:", err);
    res.status(500).json({ error: GENERIC_ERROR });
  }
}

export async function clearConversation(req, res) {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: "Missing userId" });
    }

    // Ensure userId is a number
    const numericUserId = typeof userId === 'string' ? parseInt(userId, 10) : userId;
    if (isNaN(numericUserId)) {
      return res.status(400).json({ error: "Invalid userId" });
    }

    conversationStore.delete(numericUserId);

    return res.json({ message: "Conversation cleared" });
  } catch (err) {
    console.error("clearConversation error:", err);
    res.status(500).json({ error: GENERIC_ERROR });
  }
}

export async function getConversation(req, res) {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({ error: "Missing userId" });
    }

    // Ensure userId is a number
    const numericUserId = typeof userId === 'string' ? parseInt(userId, 10) : userId;
    if (isNaN(numericUserId)) {
      return res.status(400).json({ error: "Invalid userId" });
    }

    const conversation = conversationStore.get(numericUserId) || [];

    return res.json({ conversation });
  } catch (err) {
    console.error("getConversation error:", err);
    res.status(500).json({ error: GENERIC_ERROR });
  }
}

export async function loadConversationFromDB(req, res) {
  try {
    const { chatId, userId } = req.body;

    if (!chatId || !userId) {
      return res.status(400).json({ error: "Missing chatId or userId" });
    }

    // Ensure userId is a number
    const numericUserId = typeof userId === "string" ? parseInt(userId, 10) : userId;
    const numericChatId = typeof chatId === "string" ? parseInt(chatId, 10) : chatId;
    
    if (isNaN(numericUserId) || isNaN(numericChatId)) {
      return res.status(400).json({ error: "Invalid userId or chatId" });
    }

    // Fetch the conversation from database
    const result = await aiAssistantService.handleGetAIChatById(numericChatId);
    const chat = result.data;

    // Verify the conversation belongs to the user
    if (chat.userId !== numericUserId) {
      return res.status(403).json({ error: "Unauthorized access to conversation" });
    }

    // Parse the conversation
    let parsedConversation;
    try {
      parsedConversation = JSON.parse(chat.conversation);
    } catch (err) {
      parsedConversation = chat.conversation; // fallback
    }

    // Extract messages array from parsed conversation
    let messages = [];
    if (Array.isArray(parsedConversation)) {
      messages = parsedConversation;
    } else if (parsedConversation && typeof parsedConversation === "object") {
      if (parsedConversation.conversation) {
        const innerConv = parsedConversation.conversation;
        if (Array.isArray(innerConv)) {
          messages = innerConv;
        } else if (innerConv.messages && Array.isArray(innerConv.messages)) {
          messages = innerConv.messages;
        }
      } else if (parsedConversation.messages && Array.isArray(parsedConversation.messages)) {
        messages = parsedConversation.messages;
      }
    }

    // Load into conversationStore
    const conversation = {
      messages: messages,
      state: null,
      pendingData: {},
      chatId: numericChatId // Track that this is a continuation
    };
    conversationStore.set(numericUserId, conversation);

    return res.json({ 
      message: "Conversation loaded successfully",
      conversation: conversation
    });
  } catch (err) {
    // aiAssistantService throws { status: 404 } for an unknown chat id.
    if (err?.status === 404) return res.status(404).json({ error: "AI chat not found" });
    console.error("loadConversationFromDB error:", err);
    res.status(500).json({ error: GENERIC_ERROR });
  }
}

export async function getAllAIChats(req, res) {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({ error: "Missing userId" });
    }

    // Ensure userId is a number
    const numericUserId = typeof userId === "string" ? parseInt(userId, 10) : userId;
    if (isNaN(numericUserId)) {
      return res.status(400).json({ error: "Invalid userId" });
    }

    // Fetch previous AI conversations
    const result = await aiAssistantService.handleGetAIChats(numericUserId);

    // Parse JSON string conversations into objects
    const parsedChats = result.data.map((chat) => {
      let parsedConversation;
      try {
        parsedConversation = JSON.parse(chat.conversation);
      } catch (err) {
        parsedConversation = chat.conversation; // fallback
      }

      return {
        id: chat.id,
        userId: chat.userId,
        createdAt: chat.createdAt,
        updatedAt: chat.updatedAt,
        conversation: parsedConversation,
      };
    });

    return res.json({
      message: result.errMessage,
      chats: parsedChats,
    });
  } catch (err) {
    console.error("getAllAIChats error:", err);
    res.status(500).json({ error: GENERIC_ERROR });
  }
}
