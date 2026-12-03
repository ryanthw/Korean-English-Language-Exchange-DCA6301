import { RouterProvider } from 'react-router';
import { ThemeProvider } from 'next-themes';
import { Toaster } from './components/ui/sonner';
import { THEME_STORAGE_KEY } from '@/lib/theme';
import { router } from './routes';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { TranslatorProvider } from './context/TranslatorContext';
import { AIAssistantProvider } from './context/AIAssistantContext';

export default function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey={THEME_STORAGE_KEY}>
      <AuthProvider>
        <LanguageProvider>
          <TranslatorProvider>
            <AIAssistantProvider>
              <RouterProvider router={router} />
              <Toaster richColors position="top-center" />
            </AIAssistantProvider>
          </TranslatorProvider>
        </LanguageProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}