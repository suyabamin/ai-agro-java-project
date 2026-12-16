import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

interface LanguageToggleProps {
  className?: string;
  variant?: 'compact' | 'full';
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({
  className = '',
  variant = 'compact',
}) => {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      role="group"
      aria-label={t('lang.toggle')}
      className={`inline-flex items-center bg-surface-container p-0.5 rounded-lg border border-outline-variant/40 text-xs font-medium ${className}`}
    >
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        title="English"
        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer border-0 font-medium ${
          language === 'en'
            ? 'bg-primary text-on-primary shadow-xs font-semibold'
            : 'bg-transparent text-on-surface-variant hover:text-on-surface'
        }`}
      >
        {variant === 'full' ? 'English' : 'EN'}
      </button>

      <button
        type="button"
        onClick={() => setLanguage('bn')}
        aria-pressed={language === 'bn'}
        title="বাংলা"
        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer border-0 font-medium ${
          language === 'bn'
            ? 'bg-primary text-on-primary shadow-xs font-semibold'
            : 'bg-transparent text-on-surface-variant hover:text-on-surface'
        }`}
      >
        {variant === 'full' ? 'বাংলা' : 'বাংলা'}
      </button>
    </div>
  );
};
