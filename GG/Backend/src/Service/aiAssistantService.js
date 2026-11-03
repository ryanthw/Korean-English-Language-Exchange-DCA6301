import db from "../models/index.js";

/**
 * Save a new AI conversation for a user.
 */
let handleSaveAIChat = async (userId, conversation) => {
  const newChat = await db.AIChatModel.create({
    userId,
    conversation: JSON.stringify(conversation),
  });

  const message = {
    errMessage: "AI chat successfully saved!",
    data: newChat,
  };
  return message;
};

/**
 * Retrieve all AI conversations for a user.
 */
let handleGetAIChats = async (userId) => {
  const chats = await db.AIChatModel.findAll({
    where: { userId },
    order: [["createdAt", "DESC"]],
  });

  const message = {
    errMessage: "AI chats retrieved successfully!",
    data: chats,
  };
  return message;
};

/**
 * Retrieve a single AI conversation by ID.
 */
let handleGetAIChatById = async (chatId) => {
  const chat = await db.AIChatModel.findByPk(chatId);

  if (!chat) {
    throw { status: 404, message: "AI chat not found" };
  }

  const message = {
    errMessage: "AI chat retrieved successfully!",
    data: chat,
  };
  return message;
};

/**
 * Update an existing AI conversation.
 */
let handleUpdateAIChat = async (chatId, conversation) => {
  await db.AIChatModel.update(
    {
      conversation: JSON.stringify(conversation),
    },
    {
      where: { id: chatId },
    }
  );

  // Fetch the updated record
  const updatedChat = await db.AIChatModel.findByPk(chatId);

  const message = {
    errMessage: "AI chat successfully updated!",
    data: updatedChat,
  };
  return message;
};

const aiAssistantService = {
  handleSaveAIChat,
  handleGetAIChats,
  handleGetAIChatById,
  handleUpdateAIChat,
};

export default aiAssistantService;
