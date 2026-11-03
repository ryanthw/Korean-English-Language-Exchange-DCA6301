import db from '../models/index.js';
import { Op } from "sequelize";

let handleChatModel = async (senderId, receiverId) => {
    let message = {};
    console.log("Check chatService");

    let chatModel = await db.ChatModel.create({
        senderId: senderId,
        receiverId: receiverId
    });
    message.errMessage = 'Chat Successfully Created!';
    message.data = chatModel;
    return message;
}


let handleFindChats = async (userId) => {
    let messageData = {};

    let chatModels = await db.ChatModel.findAll({
            where: {[Op.or]: [{senderId : userId}, {receiverId : userId}]
            }
    });
    messageData.errMessage = 'Chats found!';
    messageData.data = chatModels;
    return messageData;
}

let handleFindChat = async (senderId, receiverId) => {
    let messageData = {};

    let chatModels = await db.ChatModel.findAll({
            where: {
                [Op.and]: [
                  { senderId: senderId },
                  { receiverId: receiverId }
                ]
            }
    });
    console.log(chatModels)
    messageData.errMessage = 'Find chats of a specific sender & receiver';
    messageData.data = chatModels;
    return messageData;
}




const chatService = {handleChatModel : handleChatModel,
 handleFindChats : handleFindChats,
 handleFindChat : handleFindChat};
 export default chatService;
