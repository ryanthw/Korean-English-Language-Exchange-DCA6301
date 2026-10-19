import MessageModel from'../models/MessageModel.js';
import messageService from'../Service/messageService.js';
import { assertParticipant } from '../Service/privacyService.js';

// Only the chat's two participants may read or post (403/404 from assertParticipant).
const checkParticipant = async (req, res, chatId) => {
    try {
        await assertParticipant(chatId, req.user.id);
        return true;
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message || 'Internal error' });
        return false;
    }
}

let addMessage = async (req, res) => {
    let chatId = req.body.chatId;
    let senderId = req.body.senderId;
    let text = req.body.text;
    if (!(await checkParticipant(req, res, chatId))) return;
    let message = await messageService.handleMessageModel(chatId, senderId, text)
     return res.status(200).json({
             message: message.errMessage,
             messageData: message.data? message.data : {}
     })
}

let findMessage = async (req, res) => {
    let userId = req.params.chatId
    let messageData = await messageService.handleFindMessage(userId)
    return res.status(200).json({
        message: messageData.errMessage,
        chatsData: messageData.data? messageData.data : {}
    })
}

let findMessages = async (req, res) => {
    let userId = req.params.chatId
    if (!(await checkParticipant(req, res, userId))) return;
    let messageData = await messageService.handleFindMessages(userId)
    console.log(messageData)
    return res.status(200).json({
        message: messageData.errMessage,
        chatsData: messageData.data? messageData.data : {}
    })
}

const messageController = {
    addMessage: addMessage,
    findMessage: findMessage,
    findMessages: findMessages
};
export default messageController;