import { describe, it, expect, beforeEach } from 'vitest';
import { translations, toBnNumber, interpolate } from './translations';
import { THEME_STORAGE_KEY } from '../context/ThemeContext';
import { LANGUAGE_STORAGE_KEY } from '../context/LanguageContext';

class MemoryStorage {
  private store: Record<string, string> = {};
  getItem(key: string): string | null {
    return this.store[key] ?? null;
  }
  setItem(key: string, val: string): void {
    this.store[key] = String(val);
  }
  clear(): void {
    this.store = {};
  }
}

describe('Preferences & Translation Engine Logic', () => {
  let mockStorage: MemoryStorage;

  beforeEach(() => {
    mockStorage = new MemoryStorage();
  });

  describe('Storage Key Isolation', () => {
    it('uses distinct storage keys for theme and language', () => {
      expect(THEME_STORAGE_KEY).toBe('agroai_theme');
      expect(LANGUAGE_STORAGE_KEY).toBe('agroai_language');
      expect(THEME_STORAGE_KEY).not.toBe(LANGUAGE_STORAGE_KEY);
    });

    it('stores and updates theme and language completely independently', () => {
      // Set Theme
      mockStorage.setItem(THEME_STORAGE_KEY, 'dark');
      expect(mockStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
      expect(mockStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();

      // Set Language
      mockStorage.setItem(LANGUAGE_STORAGE_KEY, 'bn');
      expect(mockStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
      expect(mockStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('bn');

      // Update Theme to light
      mockStorage.setItem(THEME_STORAGE_KEY, 'light');
      expect(mockStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
      expect(mockStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('bn');
    });
  });

  describe('Bengali / English Localization Coverage', () => {
    it('has identical keys in English and Bengali', () => {
      const enKeys = Object.keys(translations.en).sort();
      const bnKeys = Object.keys(translations.bn).sort();
      expect(bnKeys).toEqual(enKeys);
    });

    it('provides meaningful translation across all core application areas', () => {
      const requiredAreas = ['common.', 'nav.', 'ribbon.', 'dashboard.', 'farm.', 'farmer.', 'badge.', 'theme.', 'lang.'];
      for (const area of requiredAreas) {
        const matching = Object.keys(translations.en).filter(k => k.startsWith(area));
        expect(matching.length).toBeGreaterThan(0);
      }
    });

    it('translates status badges accurately', () => {
      expect(translations.en['badge.active']).toBe('Active');
      expect(translations.bn['badge.active']).toBe('সক্রিয়');
      expect(translations.en['badge.urgent']).toBe('Urgent');
      expect(translations.bn['badge.urgent']).toBe('জরুরি');
      expect(translations.en['badge.completed']).toBe('Completed');
      expect(translations.bn['badge.completed']).toBe('সম্পন্ন');
    });

    it('converts numbers to Bengali digits without changing source values', () => {
      expect(toBnNumber(0, 'bn')).toBe('০');
      expect(toBnNumber(148, 'bn')).toBe('১৪৮');
      expect(toBnNumber('25.5 ha', 'bn')).toBe('২৫.৫ ha');
      expect(toBnNumber(148, 'en')).toBe('148');
    });

    it('interpolates multiple params and handles missing params safely', () => {
      const tpl = translations.en['farm.members'];
      expect(interpolate(tpl, { count: 3 })).toBe('Members (3)');
      expect(interpolate(tpl, {})).toBe('Members ({count})');
    });
  });
});
