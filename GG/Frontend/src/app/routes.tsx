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
import { Terms } from './components/legal/Terms';
import { Privacy } from './components/legal/Privacy';
import { TutorHome } from './components/tutor/TutorHome';
import { TutorChat } from './components/tutor/TutorChat';
import { TutorSummary } from './components/tutor/TutorSummary';
import { TutorVocabulary } from './components/tutor/TutorVocabulary';
import { JournalPage } from './components/journal/JournalPage';
import { JournalHistory } from './components/journal/JournalHistory';
import { JournalEntryView } from './components/journal/JournalEntryView';
import { NotFound } from './components/errors/NotFound';
import { RouteError } from './components/errors/RouteError';

export const router = createBrowserRouter([
  {
    path: '/',
    Component: RootLayout,
    // Last resort for errors outside the signed-in pages (task 080, plan D2): full page.
    errorElement: <RouteError fullPage />,
    children: [
      { index: true, Component: IndexRedirect },
      { path: 'login', Component: Login },
      { path: 'register', Component: Register },
      // Public legal pages linked from signup (task 074).
      { path: 'terms', Component: Terms },
      { path: 'privacy', Component: Privacy },
      // Dev-only color token swatches (task 050). Vite replaces import.meta.env.DEV with false in
      // production builds, so this route and its chunk are left out.
      ...(import.meta.env.DEV
        ? [
            {
              path: 'dev/colors',
              lazy: () => import('./components/dev/ColorSwatches').then((m) => ({ Component: m.ColorSwatches })),
            },
          ]
        : []),
      {
        Component: RequireAuthLayout,
        children: [
          {
            Component: Layout,
            children: [
              {
                // A page that throws shows the error card inside the shell, so header and nav stay
                // (task 080, plan D2).
                errorElement: <RouteError />,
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
                  { path: 'journal', Component: JournalPage },
                  { path: 'journal/history', Component: JournalHistory },
                  { path: 'journal/:id', Component: JournalEntryView },
                  // Unknown URLs (task 080). Signed-out users never get here: RequireAuthLayout
                  // sends them to /login first (plan D1).
                  { path: '*', Component: NotFound },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
]);
