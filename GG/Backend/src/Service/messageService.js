import db from '../models/index.js';
import { recordActivity } from './dailyActivityService.js';
import { recordEvent } from './activityFeedService.js';

// Activity feed (task 022): a 'message' event for the other chat participant. Skipped when the
// sender isn't one of the chat's two users. Never throws, so the message is always saved.
async function recordMessageEvent(messageModel) {
    try {
        const chat = await db.ChatModel.findByPk(messageModel.chatId, { attributes: ['senderId', 'receiverId'], raw: true });
        if (!chat) return;
        const sender = String(messageModel.senderId);
        const participants = [String(chat.senderId), String(chat.receiverId)];
        if (!participants.includes(sender)) return;
        const recipientId = participants.find((id) => id !== sender);
        await recordEvent({
            recipientId,
            actorId: messageModel.senderId,
            eventType: 'message',
            entityType: 'message',
            entityId: messageModel.id,
            previewText: messageModel.text,
        });
    } catch (err) {
        console.error('[activity] message event failed:', err?.message || err);
    }
}

let handleMessageModel = (chatId, senderId, text) => {
     return new Promise(async (resolve, reject) => {
            try{
                let message = {};
                let messageModel = await db.MessageModel.create({
                    chatId: chatId,
                    senderId: senderId,
                    text: text,
                    createdAt: new Date(),
                    updatedAt: new Date()
                });
                // Chat counts toward the sender's streak and trends (task 021). Non-fatal: never fails the send.
                await recordActivity(Number(senderId), { chatMessages: 1 });
                await recordMessageEvent(messageModel);
                message.errMessage = 'Successfully Added!';
                message.data = messageModel;
                resolve(message);
            }catch(e){
                reject(e)
            }
        })
}

let handleFindMessage = (chatId) => {
    return new Promise(async (resolve, reject) => {
        try{
            let messageData = {};
            let messageModel = await db.MessageModel.findOne({
                    where: {chatId: chatId}
            });
            messageData.errMessage = 'Find message from a sender';
            messageData.data = messageModel;
            resolve(messageData);
            }

        catch(e){
            reject(e)
        }
    })
}

let handleFindMessages = (chatId) => {
    return new Promise(async (resolve, reject) => {
        try{
            let messageData = {};
            let messageModel = await db.MessageModel.findAll({
                    where: {chatId: chatId}
            });
            messageData.errMessage = 'Find message from a sender';
            messageData.data = messageModel;
            resolve(messageData);
            }

        catch(e){
            reject(e)
        }
    })
}


const messageService = {handleMessageModel, handleFindMessage, handleFindMessages};
export default messageService;