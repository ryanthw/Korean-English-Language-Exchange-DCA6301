import { createBrowserRouter } from 'react-router';
import { RootLayout } from './components/RootLayout';
import { RequireAuthLayout } from './components/RequireAuthLayout';
import { Layout } from './components/Layout';
import { CreateProfile } from './components/CreateProfile';
import { Discover } from './components/Discover';
import { MyPartners } from './components/MyPartners';
import { Games } from './components/Games';
import { Chat } from './components/Chat';
import { Schedule } from './components/Schedule';
import { PostcardHub } from './components/PostcardHub';
import { HomeDashboard } from './components/dashboard/HomeDashboard';
import { ViewProfile } from './components/ViewProfile';
import { EditProfile } from './components/EditProfile';
import { GamesProfile } from './components/GamesProfile';
import { AgoraCall } from './components/AgoraCall';
import { Login } from './components/Login';
import { Register } from './components/Register';
import { IndexRedirect } from './components/IndexRedirect';
// TEMPORARY (task 037): dev-only, see the route below. Tree-shaken out of production builds.
import { VoiceSandbox } from './components/tutor/voice/VoiceSandbox';
import { TutorHome } from './components/tutor/TutorHome';
import { TutorChat } from './components/tutor/TutorChat';
import { TutorSummary } from './components/tutor/TutorSummary';
import { TutorVocabulary } from './components/tutor/TutorVocabulary';

export const router = createBrowserRouter([
  {
    path: '/',
    Component: RootLayout,
    children: [
      { index: true, Component: IndexRedirect },
      { path: 'login', Component: Login },
      { path: 'register', Component: Register },
      // TEMPORARY (task 037 plan D4): dev-only voice sandbox, removed when the voice controls move
      // into D6KELE-15's chat page. Not in production builds (import.meta.env.DEV is false there).
      ...(import.meta.env.DEV ? [{ path: 'tutor/voice-sandbox', Component: VoiceSandbox }] : []),
      {
        Component: RequireAuthLayout,
        children: [
          {
            Component: Layout,
            children: [
              { path: 'home', Component: HomeDashboard },
              { path: 'create-profile', Component: CreateProfile },
              { path: 'view-profile', Component: ViewProfile },
              { path: 'edit-profile', Component: EditProfile },
              { path: 'discover', Component: Discover },
              { path: 'partners', Component: MyPartners },
              { path: 'games', Component: Games },
              { path: 'games/profile', Component: GamesProfile },
              { path: 'games/profile/:userId', Component: GamesProfile },
              { path: 'schedule', Component: Schedule },
              { path: 'call/:meetingId', Component: AgoraCall },
              { path: 'chat/:partnerId', Component: Chat },
              { path: 'postcards', Component: PostcardHub },
              { path: 'tutor', Component: TutorHome },
              { path: 'tutor/:sessionId', Component: TutorChat },
              { path: 'tutor/vocabulary', Component: TutorVocabulary },
              { path: 'tutor/:sessionId/summary', Component: TutorSummary },
            ],
          },
        ],
      },
    ],
  },
]);
