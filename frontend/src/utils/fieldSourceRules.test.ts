import { describe, expect, it } from 'vitest';
import { isManualFieldDataUploadEnabled } from './fieldSourceRules';

describe('field source upload behavior', () => {
  it('retains manual data upload for regular and legacy fields', () => {
    expect(isManualFieldDataUploadEnabled('REGULAR')).toBe(true);
    expect(isManualFieldDataUploadEnabled(undefined)).toBe(true);
    expect(isManualFieldDataUploadEnabled(null)).toBe(true);
  });

  it('hides manual agricultural field data only for Automatic IoT fields', () => {
    expect(isManualFieldDataUploadEnabled('AUTOMATIC_IOT')).toBe(false);
  });
});
