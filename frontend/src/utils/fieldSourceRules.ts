import type { FieldSource } from '../types/field';

/** Legacy and Regular fields retain manual upload; only explicit IoT fields hide it. */
export const isManualFieldDataUploadEnabled = (source?: FieldSource | null): boolean =>
  source !== 'AUTOMATIC_IOT';
