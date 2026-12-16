/**
 * Convert a number to Bengali (Bangla) numerals.
 * @param val - The number to convert
 * @param lang - The language code ('en' or 'bn')
 * @returns The number converted to Bengali numerals if lang is 'bn', otherwise the original value
 */
export const toBnNumber = (val: number | string, lang: 'en' | 'bn'): number | string => {
  if (lang !== 'bn') return val;

  const bnNumerals = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const num = typeof val === 'number' ? val : parseInt(val, 10);

  if (isNaN(num)) return val;

  return num.toString().replace(/\d/g, (digit) => bnNumerals[parseInt(digit, 10)]);
};

/**
 * Interpolate a template string with parameter values.
 * @param template - The template string with placeholders like ${key}
 * @param params - Object with key-value pairs for substitution
 * @returns The interpolated string
 */
export const interpolate = (template: string, params: Record<string, string | number>): string => {
  return template.replace(/\$\{(\w+)\}/g, (match, key) => {
    const value = params[key];
    if (value === undefined || value === null) return match;
    return String(value);
  });
};