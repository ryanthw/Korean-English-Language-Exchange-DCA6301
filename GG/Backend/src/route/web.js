import express from "express";
import homeController from '../controller/homeController.js';
import multer from 'multer';
import path from 'path';
import userController from '../controller/userController.js';
import dashBoardController from '../controller/dashBoardController.js';
import messageController from '../controller/messageController.js';
import chatController from '../controller/chatController.js';
import friendsController from '../controller/friendsController.js';
import matchingController from '../controller/matchingController.js';
import appRoot from 'app-root-path';
import { requireAuth, self } from '../middleware/auth.js';
let router = express.Router();


let initWebRoute = (app) => {
    router.get('/', homeController.getHomePage);

    // API
    router.post('/api/login', userController.handleLogin)
    router.post('/api/logout', userController.handleLogout)
    router.get('/api/auth/me', userController.handleAuthMe)
    router.get('/api/getUser/:userId', userController.handleGetUser)
    // Legacy non-/api routes: unused by the SPA, kept behind login (team decision 2026-10-11).
    // Guarded per route, not by path prefix, because Express matches case-insensitively
    // and a '/Register' or '/Chat' prefix would also catch the SPA pages /register and /chat/:id.
    router.post('/Register', requireAuth, userController.handleRegister)
    router.post('/Translator', requireAuth, userController.handleTranslator)
    router.post('/CreateProfile', requireAuth, self('body.id'), userController.handleProfileCreation)
    router.put('/UpdateProfile', requireAuth, self('body.id'), userController.handleProfileUpdate)
    router.post('/Dashboard', requireAuth, dashBoardController.handleDashBoard)
    router.post('/findFriends', requireAuth, friendsController.findFriends)
    router.post('/createFriends/:id1/:id2', requireAuth, self('params.id1'), friendsController.createFriends)
    router.post('/api/addFriend', friendsController.addFriend);


    router.get('/api/findMatch/:userId/:userNative/:userTarget', self('params.userId'), matchingController.handleMatchingFriends)
    router.get('/api/getProfile/:userId', userController.handleGetProfile)
    router.get('/populateData', requireAuth, userController.handleDataPopulation)



    //Chat routes
    router.post('/Chat', requireAuth, self('body.senderId'), chatController.createChat)
    router.get('/Chats/:userId', requireAuth, self('params.userId'), chatController.findChats)
    router.get('/Chat/:senderId/:receiverId', requireAuth, self('params.senderId'), chatController.findChat)
    //Message Routes
    router.post('/Message', requireAuth, self('body.senderId'), messageController.addMessage)
    router.get('/Message/:chatId', requireAuth, messageController.findMessages)
    return app.use('/', router);


//    route.get('/Message/chatId', getMessages)
}

export default initWebRoute;