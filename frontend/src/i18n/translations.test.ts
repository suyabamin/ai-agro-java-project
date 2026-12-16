import { describe, it, expect } from 'vitest';
import { translations, toBnNumber, interpolate } from './translations';

describe('i18n Translations Dictionary & Helpers', () => {
  it('contains English and Bengali translations', () => {
    expect(translations.en).toBeDefined();
    expect(translations.bn).toBeDefined();
    expect(Object.keys(translations.en).length).toBeGreaterThan(50);
  });

  it('guarantees every English key has a corresponding non-empty Bengali translation', () => {
    const enKeys = Object.keys(translations.en);
    const bnKeys = new Set(Object.keys(translations.bn));

    const missingInBn: string[] = [];
    for (const key of enKeys) {
      if (!bnKeys.has(key) || !translations.bn[key]?.trim()) {
        missingInBn.push(key);
      }
    }

    expect(missingInBn).toEqual([]);
  });

  it('interpolates single and multiple parameters correctly', () => {
    const tpl = 'Welcome {name}, you have {count} parcels';
    const result = interpolate(tpl, { name: 'Rahim', count: 5 });
    expect(result).toBe('Welcome Rahim, you have 5 parcels');
  });

  it('leaves placeholders intact if param is omitted', () => {
    const tpl = 'Hello {name}';
    const result = interpolate(tpl, {});
    expect(result).toBe('Hello {name}');
  });

  it('accurately converts Western Arabic digits to Bengali digits', () => {
    expect(toBnNumber('1234567890', 'bn')).toBe('১২৩৪৫৬৭৮৯০');
    expect(toBnNumber('Area: 148.5 ha', 'bn')).toBe('Area: ১৪৮.৫ ha');
    expect(toBnNumber(42, 'bn')).toBe('৪২');
    expect(toBnNumber(42, 'en')).toBe('42');
  });
});
