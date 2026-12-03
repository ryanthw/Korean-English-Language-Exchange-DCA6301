import chatService from '../Service/chatService.js';
import { assertParticipant } from '../Service/privacyService.js';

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


// assertParticipant throws 404 (no chat) or 403 (not a participant) with a status; anything else is a 500.
const participantError = (res, handler, err) => {
  if (err?.status === 404 || err?.status === 403) {
    return res.status(err.status).json({ message: err.message });
  }
  return serverError(res, handler, err);
};

// Identity comes from the session (D6KELE-75, D1). A userId in the body is optional; the route's
// self('body.userId') guard still rejects another user's id.
let updatePrivacy = async (req, res) => {
  try {
    const chatId = Number(req.params.chatId);
    const { aiAccessAllowed } = req.body ?? {};

    if (Number.isNaN(chatId)) {
      return res.status(400).json({ message: 'Invalid chatId' });
    }
    // A consent flag: only a real boolean, so the string "false" can't turn AI access on (D2).
    if (typeof aiAccessAllowed !== 'boolean') {
      return res.status(400).json({ message: 'aiAccessAllowed must be true or false' });
    }

    const chat = await assertParticipant(chatId, req.user.id);
    chat.aiAccessAllowed = aiAccessAllowed;
    await chat.save();

    return res.status(200).json({
      message: 'Privacy preferences updated',
      data: { chatId: chat.id, aiAccessAllowed: chat.aiAccessAllowed }
    });
  } catch (e) {
    return participantError(res, 'updatePrivacy', e);
  }
};

// One chat by id, for its participants only (D3). No route uses it yet.
let getChatById = async (req, res) => {
  try {
    const chatId = Number(req.params.chatId);
    if (Number.isNaN(chatId)) {
      return res.status(400).json({ message: 'Invalid chatId' });
    }
    // No session (it has no route yet) is treated as a non-participant: 403.
    const chat = await assertParticipant(chatId, req.user?.id);
    return res.status(200).json({ message: 'OK', data: chat });
  } catch (e) {
    return participantError(res, 'getChatById', e);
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
