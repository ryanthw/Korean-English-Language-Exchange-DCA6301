import ChatModel from '../models/ChatModel.js';
import chatService from '../Service/chatService.js';

// Express 4 doesn't catch errors from async handlers, so an uncaught one ends the process.
// Logs err.message only: Sequelize errors carry the SQL.
const serverError = (res, handler, err) => {
  console.error(`[chat] ${handler} failed:`, err?.message || err);
  return res.status(500).json({ message: 'Internal server error' });
};

let createChat = async (req, res) => {
  try {
    let senderId = req.params.senderId;
    let receiverId = req.params.receiverId;
    console.log(senderId);
    console.log(receiverId);
    let message = await chatService.handleChatModel(senderId, receiverId);
    console.log(message);
    return res.status(200).json({
      message: message.errMessage,
      messageData: message.data ? message.data : {}
    });
  } catch (err) {
    return serverError(res, 'createChat', err);
  }
};

let findChats = async (req, res) => {
  try {
    let userId = req.params.userId;
    let messageData = await chatService.handleFindChats(userId);
    return res.status(200).json({
      message: messageData.errMessage,
      chatsData: messageData.data ? messageData.data : {}
    });
  } catch (err) {
    return serverError(res, 'findChats', err);
  }
};

let findChat = async (req, res) => {
  try {
    let senderId = req.params.senderId;
    let receiverId = req.params.receiverId;
    let messageData = await chatService.handleFindChat(senderId, receiverId);
    return res.status(200).json({
      message: messageData.errMessage,
      chatsData: messageData.data ? messageData.data : {}
    });
  } catch (err) {
    return serverError(res, 'findChat', err);
  }
};


let updatePrivacy = async (req, res) => {
  try {
    const chatId = Number(req.params.chatId);
    const { userId, aiAccessAllowed } = req.body;

    if (Number.isNaN(chatId)) {
      return res.status(400).json({ message: 'Invalid chatId' });
    }
    if (userId == null || typeof aiAccessAllowed === 'undefined') {
      return res.status(400).json({ message: 'userId and aiAccessAllowed are required' });
    }

    const chat = await ChatModel.findByPk(chatId);
    if (!chat) {
      return res.status(404).json({ message: 'Chat not found' });
    }

    // Only participants can change the setting
    const isParticipant = [String(chat.senderId), String(chat.receiverId)].includes(String(userId));
    if (!isParticipant) {
      return res.status(403).json({ message: 'Forbidden: not a participant of this chat' });
    }

    chat.aiAccessAllowed = !!aiAccessAllowed;
    await chat.save();

    return res.status(200).json({
      message: 'Privacy preferences updated',
      data: { chatId: chat.id, aiAccessAllowed: chat.aiAccessAllowed }
    });
  } catch (e) {
    return serverError(res, 'updatePrivacy', e);
  }
};

// toggle to fetch one chat by id
let getChatById = async (req, res) => {
  try {
    const chat = await ChatModel.findByPk(Number(req.params.chatId));
    if (!chat) return res.status(404).json({ message: 'Chat not found' });
    return res.status(200).json({ message: 'OK', data: chat });
  } catch (e) {
    return serverError(res, 'getChatById', e);
  }
};

const chatController = {
  createChat,
  findChats,
  findChat,
  updatePrivacy,
  getChatById
};

export default chatController;
