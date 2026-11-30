import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { isThemePreference } from '@/lib/theme';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { cn } from './ui/utils';

/** Light / Dark / System picker. Preference is saved per browser by next-themes (task 057). */
export function ThemeSwitcher({ className = '' }: { className?: string }) {
  const { t } = useLanguage();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Before mount the resolved theme is unknown; show a neutral icon to avoid a mismatch.
  const TriggerIcon = !mounted ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;
  const label = t('Theme', '테마');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn('p-2 rounded-lg hover:bg-muted transition-colors', className)}
          aria-label={label}
          title={label}
        >
          <TriggerIcon className="w-5 h-5 text-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={mounted && theme ? theme : 'system'}
          onValueChange={(value) => {
            if (isThemePreference(value)) setTheme(value);
          }}
        >
          <DropdownMenuRadioItem value="light">
            <Sun className="w-4 h-4" aria-hidden="true" />
            {t('Light', '라이트')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon className="w-4 h-4" aria-hidden="true" />
            {t('Dark', '다크')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor className="w-4 h-4" aria-hidden="true" />
            {t('System', '시스템')}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
