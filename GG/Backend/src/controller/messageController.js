import messageService from'../Service/messageService.js';
import { assertParticipant } from '../Service/privacyService.js';

// Express 4 doesn't catch errors from async handlers, so an uncaught one ends the process.
// Logs err.message only: Sequelize errors carry the SQL, which can include the message text.
const serverError = (res, handler, err) => {
    console.error(`[chat] ${handler} failed:`, err?.message || err);
    return res.status(500).json({ message: 'Internal server error' });
}

// Only the chat's two participants may read or post (403/404 from assertParticipant).
const checkParticipant = async (req, res, chatId) => {
    try {
        await assertParticipant(chatId, req.user.id);
        return true;
    } catch (e) {
        if (e.status) res.status(e.status).json({ message: e.message });
        else serverError(res, 'checkParticipant', e);
        return false;
    }
}

let addMessage = async (req, res) => {
    try {
        let chatId = req.body.chatId;
        let senderId = req.body.senderId;
        let text = req.body.text;
        if (!(await checkParticipant(req, res, chatId))) return;
        let message = await messageService.handleMessageModel(chatId, senderId, text)
        return res.status(200).json({
            message: message.errMessage,
            messageData: message.data? message.data : {}
        })
    } catch (err) {
        return serverError(res, 'addMessage', err);
    }
}

let findMessage = async (req, res) => {
    try {
        let userId = req.params.chatId
        let messageData = await messageService.handleFindMessage(userId)
        return res.status(200).json({
            message: messageData.errMessage,
            chatsData: messageData.data? messageData.data : {}
        })
    } catch (err) {
        return serverError(res, 'findMessage', err);
    }
}

let findMessages = async (req, res) => {
    try {
        let userId = req.params.chatId
        if (!(await checkParticipant(req, res, userId))) return;
        let messageData = await messageService.handleFindMessages(userId)
        return res.status(200).json({
            message: messageData.errMessage,
            chatsData: messageData.data? messageData.data : {}
        })
    } catch (err) {
        return serverError(res, 'findMessages', err);
    }
}

const messageController = {
    addMessage: addMessage,
    findMessage: findMessage,
    findMessages: findMessages
};
export default messageController;
