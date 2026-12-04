import messageService from '../Service/messageService.js';
import { assertParticipant, assertAIAllowed } from '../Service/privacyService.js';

// POST /api/v1/assistant/parse/:chatId or /api/v1/ai-assistant/parse/:chatId  { userId }
export async function parseConversation(req, res) {
  try {
    const chatId = Number(req.params.chatId);
    const userId = Number(req.body.userId);

    await assertParticipant(chatId, userId);
    await assertAIAllowed(chatId);

    // Fetch messages and (in your real code) send to an LLM.
    await messageService.handleFindMessages(chatId);
    // ... call AI here ...
    return res.status(200).json({ message: 'OK', data: { /* aiResult */ } });
  } catch (e) {
    // privacyService's 403/404 messages are safe to show; anything else is a generic 500 (task 082).
    if (e?.status === 403 || e?.status === 404) {
      return res.status(e.status).json({ message: e.message });
    }
    console.error('[assistant] parseConversation failed:', e?.message || e);
    return res.status(500).json({ message: 'Internal server error' });
  }
}