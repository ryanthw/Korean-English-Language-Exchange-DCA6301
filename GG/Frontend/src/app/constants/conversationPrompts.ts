// Typed wrapper around the conversation starter bank (task 068, D6KELE-107).
// The data lives in conversationStarters.json so `npm run check:starters` can validate it with
// plain Node; the writing rules are in that file's header. Chat (ConversationPrompts.tsx) and the
// video call (task 069) read it through this module, which keeps the v5 export shape.
import starterBank from './conversationStarters.json';

export interface ConversationPrompt {
  id: string;
  english: string;
  korean: string;
  emoji: string;
}

export interface ConversationPromptCategory {
  id: string;
  labelEn: string;
  labelKo: string;
  emoji: string;
  prompts: ConversationPrompt[];
}

// Annotated so the JSON is checked against the interfaces at compile time.
const bank: { categories: ConversationPromptCategory[] } = starterBank;

export const CONVERSATION_PROMPT_CATEGORIES: ConversationPromptCategory[] = bank.categories;
