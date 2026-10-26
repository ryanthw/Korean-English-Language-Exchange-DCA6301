import express from "express";
import multer from "multer"; // Add this import
import path from "path"; // Add this import
import { fileURLToPath } from 'url'; // Add this for ES modules
import APIController from "../controller/APIController.js";
import interestController from "../controller/interestController.js";
import userInterestController from "../controller/userInterestController.js";
import availabilityController from "../controller/availabilityController.js";
import transcriptController from "../controller/transcriptController.js";
import chatController from "../controller/chatController.js";
import messageController from "../controller/messageController.js";
import dashboardService from "../Service/dashboardService.js";
import * as assistantController from "../controller/assistantController.js";
import * as aiAssistantController from "../controller/aiAssistantController.js";
import { translate } from "../controller/translateController.js";
import recordingController from "../controller/recordingController.js"; // Add this
import { getMeetingsForUser } from "../controller/meetingController.js";
import fs from "fs";
import gameRoutes from './gameRoutes.js';
import gameLogicRoutes from './gameLogicRoutes.js';
import teamRoutes from './teamRoutes.js';
import questRoutes from './questRoutes.js';
import badgeRoutes from './badgeRoutes.js';
import challengeRoutes from './challengeRoutes.js';
import uploadRoutes from './uploadRoutes.js';
import userController from '../controller/userController.js';
import { submitFeedback } from '../controller/feedbackController.js';
import postcardController from '../controller/postcardController.js';
import callInviteRoutes from './callInviteRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import { devOnly, self, selfAny } from '../middleware/auth.js';

// ES module equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let router = express.Router();

const uploadPath = path.join(__dirname, '../uploads/recordings');

if (!fs.existsSync(uploadPath)) {
  fs.mkdirSync(uploadPath, { recursive: true });
}
// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    // The session user, not a client-supplied id (task 001b).
    const userId = req.user?.id || 'unknown';
    const uniqueName = `recording-${userId}-${timestamp}.webm`;
    cb(null, uniqueName);
  }
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'audio/webm' || file.mimetype === 'video/webm') {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only webm audio files are allowed.'));
    }
  }
});

const memoryStorage = multer.memoryStorage();

// --- 2. Configure Multer Instance ---
const memoryUpload = multer({ 
  storage: memoryStorage, // <-- Key Change
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('audio/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only audio/video files are allowed for recording.'));
    }
  }
});

const initAPIRoute = (app) => { 
    router.get("/meetings/:userId", self('params.userId'), getMeetingsForUser);
    /** Same behavior as POST /Register (web.js); use this path when the host only proxies /api (e.g. Plesk). */
    router.post('/feedback', submitFeedback);
    router.post('/register', userController.handleRegister);
    /** Same as POST /CreateProfile and PUT /UpdateProfile (web.js). */
    router.post('/create-profile', self('body.id'), userController.handleProfileCreation);
    router.put('/update-profile', self('body.id'), userController.handleProfileUpdate);
    router.delete('/delete-user/:id', self('params.id'), APIController.deleteUser);
    router.get('/discover-users', self('query.requesterId'), APIController.getDiscoverUsers);
    router.get('/user-preferences', APIController.getUserPreferences);
    router.post('/addFriend', APIController.addFriend);
    router.get('/getUserProfile/:userId', APIController.getUserProfile);
    router.get('/profile-customization-options', APIController.getProfileCustomizationOptions);
    router.post('/update-rating', APIController.updateRating);
    //router.post('/update-proficiency', APIController.updateProficiency);
    router.post('/add-comment', APIController.addComment);
    router.get('/getUserProficiencyAndRating/:userId', APIController.getUserProficiencyAndRating);
    router.post('/addToFriendsList', self('body.userId'), APIController.addToFriendsList);
    router.get('/getFriendsList', self('query.id'), APIController.getFriendsList);

    router.post('/addTrueFriend', self('body.userId1'), APIController.addTrueFriend);
    router.delete('/removeTrueFriend', selfAny('body.userId1', 'body.userId2'), APIController.removeTrueFriend);
    router.get('/friends/:userId', self('params.userId'), APIController.getTrueFriendsList);
    router.get('/friends-leaderboard/:userId', self('params.userId'), APIController.getFriendsLeaderboard);
    router.get('/friendRequests/:userId', self('params.userId'), APIController.getFriendRequests);
    router.put('/friendRequests/:requestId/accept', self('body.userId'), APIController.acceptFriendRequest);
    router.put('/friendRequests/:requestId/reject', self('body.userId'), APIController.rejectFriendRequest);

    router.post('/createMeeting', self('body.user1_id'), APIController.createMeeting);
    router.post('/zoom/create-meeting', APIController.createZoomMeetingLink);
    router.post('/agora/token', APIController.createAgoraRtcToken);
    router.delete('/deleteMeeting', selfAny('body.user1_id', 'body.user2_id'), APIController.deleteMeeting);
    router.put('/moveMeeting', self('body.userId'), APIController.moveMeeting);

    router.get('/interests', interestController.listInterests);
    router.post('/interests', devOnly, interestController.createInterest);

    router.get('/users/:userId/interests', userInterestController.getUserInterests);
    router.post('/users/:userId/interests', self('params.userId'), userInterestController.addUserInterest);
    router.delete('/users/:userId/interests/:interestId', self('params.userId'), userInterestController.removeUserInterest);
    router.put('/users/:userId/interests', self('params.userId'), userInterestController.replaceUserInterests);

    router.get('/users/:userId/availability', availabilityController.getAvailability);
    router.post('/users/:userId/availability', self('params.userId'), availabilityController.addAvailability);
    router.delete('/users/:userId/availability/:id', self('params.userId'), availabilityController.removeAvailability);
    router.put('/users/:userId/availability', self('params.userId'), availabilityController.replaceAvailability);
    
    router.post('/generateTranscript', transcriptController.generateTranscript);
    router.get('/getTranscripts/:userId', self('params.userId'), transcriptController.getTranscripts);
  
    router.put('/chats/:chatId/privacy', self('body.userId'), chatController.updatePrivacy);
    router.put('/createChat/:senderId/:receiverId', self('params.senderId'), chatController.createChat);

    /**
     * Chat & messages under /api/v1 (same handlers as legacy /Chats, /Chat, /Message on web.js).
     * Use these when the host only proxies /api/v1 to Node (e.g. Plesk).
     */
    router.get('/chats/:userId', self('params.userId'), chatController.findChats);
    router.get('/conversation/:senderId/:receiverId', self('params.senderId'), chatController.findChat);
    router.post('/messages', self('body.senderId'), messageController.addMessage);
    router.get('/messages/:chatId', messageController.findMessages);

    // Postcards
    router.post('/postcards', self('body.senderId'), postcardController.sendPostcard);
    router.get('/postcards/received/:userId', self('params.userId'), postcardController.getReceived);
    router.get('/postcards/sent/:userId', self('params.userId'), postcardController.getSent);
    router.put('/postcards/:postcardId/read', self('body.userId'), postcardController.markRead);
    router.delete('/postcards/:postcardId', self('body.userId'), postcardController.deletePostcard);
    router.get('/postcards/limit/:senderId/:receiverId', self('params.senderId'), postcardController.getLimitStatus);
    router.get('/postcards/recent-media/:userId', self('params.userId'), postcardController.getRecentMedia);

    /** Dashboard summary (v5; replaces the removed legacy POST /Dashboard). */
    router.get('/dashboard/:userId', self('params.userId'), async (req, res) => {
      try {
        const id = Number(req.params.userId);
        if (!Number.isFinite(id) || id <= 0) {
          return res.status(400).json({ errorCode: 1, message: 'Invalid user id' });
        }
        const userData = await dashboardService.handleUserDashBoard(id);
        return res.status(200).json({
          errorCode: userData.errCode,
          message: userData.errMessage,
          user: userData.user ? userData.user : {},
        });
      } catch (e) {
        return res.status(500).json({
          errorCode: 1,
          message: e?.message || 'Server error',
        });
      }
    });

    /** Quick map of API surfaces for deployment checks (home / ops). */
    router.get('/meta', (_req, res) => {
      res.json({
        app: 'language-matchmaker',
        apiVersion: 1,
        endpoints: {
          health: '/api/health',
          dbHealth: '/api/db-health',
          discoverUsers: 'GET /api/v1/discover-users?requesterId=',
          dashboard: 'GET /api/v1/dashboard/:userId',
          chats: 'GET /api/v1/chats/:userId',
          conversation: 'GET /api/v1/conversation/:senderId/:receiverId',
          messages: 'GET /api/v1/messages/:chatId',
          postMessage: 'POST /api/v1/messages (body: chatId, senderId, text)',
          createChat: 'PUT /api/v1/createChat/:senderId/:receiverId',
          games: '/api/games',
          teams: '/api/teams',
          aiAssistant: 'POST /api/v1/ai-assistant/chat',
        },
      });
    });

    router.post('/assistant/parse/:chatId', self('body.userId'), assistantController.parseConversation);
    router.post('/ai-assistant/parse/:chatId', self('body.userId'), assistantController.parseConversation);

    // AI routes (chat, history, parse — unified under /ai-assistant)
    router.post('/translate', translate);
    router.post('/ai-assistant/chat', memoryUpload.single('audioFile'), self('body.userId'), aiAssistantController.chatWithAssistant);
    router.post('/ai-assistant/save', self('body.userId'), aiAssistantController.saveConversation);
    router.post('/ai-assistant/load', self('body.userId'), aiAssistantController.loadConversationFromDB);
    router.post('/ai-assistant/clear', self('body.userId'), aiAssistantController.clearConversation);
    router.get('/ai-assistant/conversation/:userId', self('params.userId'), aiAssistantController.getConversation);
    router.get('/ai-assistant/history/:userId', self('params.userId'), aiAssistantController.getAllAIChats);

    // Recording route - ADD THIS
    router.post('/upload-recording', upload.single('audio'), recordingController.uploadRecording);

    app.use('/api/games', gameRoutes);
    app.use('/api/games', gameLogicRoutes);
    app.use('/api/teams', teamRoutes);
    app.use('/api/quests', questRoutes);
    app.use('/api/badges', badgeRoutes);
    app.use('/api/challenges', challengeRoutes);
    app.use('/api/upload', uploadRoutes);
    app.use('/api/dashboard', dashboardRoutes);

    app.use('/api/v1/call-invite', callInviteRoutes);
    return app.use('/api/v1/', router)

}

export default initAPIRoute;
