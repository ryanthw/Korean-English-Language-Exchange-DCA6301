import express from "express";
import homeController from '../controller/homeController.js';
import userController from '../controller/userController.js';
import messageController from '../controller/messageController.js';
import chatController from '../controller/chatController.js';
import { devOnly, requireAuth, self } from '../middleware/auth.js';
import { wrapAsyncRouter } from '../middleware/asyncErrors.js';
let router = wrapAsyncRouter(express.Router());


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
    // /Dashboard, /findFriends, /createFriends/:id1/:id2 and /api/addFriend were removed in task 001b:
    // unused by the SPA, and each let a logged-in user read or change another user's data.


    // GET /api/findMatch, /api/getProfile/:id and /api/v1/user-preferences were removed in task 044 (D6KELE-73):
    // no callers, and they returned other users' whole profile rows. Partner suggestions: matchingService.findMatches.
    // Creates 100 sample accounts: development only (task 082, D3).
    router.get('/populateData', requireAuth, devOnly, userController.handleDataPopulation)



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