import { describe, expect, it } from 'vitest';
import {
  computeDateRangeEpochs,
  extractBilingualAdvisoryView,
  formatDetectionConfidence,
  formatDiseaseTitle,
  formatFileSize,
  resolveDetectionCrop,
} from './fieldHistoryHelpers';

describe('fieldHistoryHelpers', () => {
  it('formats 0-100 confidence and falls back to 0-1 confidenceScore safely', () => {
    expect(formatDetectionConfidence({ confidence: 85 })).toBe('85.0%');
    expect(formatDetectionConfidence({ confidence: 96.2 })).toBe('96.2%');
    expect(formatDetectionConfidence({ confidence: 0 })).toBe('0.0%');
    expect(formatDetectionConfidence({ confidenceScore: 0.937 })).toBe('93.7%');
    expect(formatDetectionConfidence({ confidence: null, confidenceScore: null })).toBe('—');
    expect(formatDetectionConfidence(null)).toBe('—');
  });

  it('formats disease titles and resolves crop labels accurately', () => {
    expect(formatDiseaseTitle('Tomato_Early_Blight')).toBe('Tomato Early Blight');
    expect(formatDiseaseTitle(null)).toBe('—');
    expect(resolveDetectionCrop({ cropType: 'RICE', diseaseName: 'Rice_Blast' }, 'WHEAT')).toBe('RICE');
    expect(resolveDetectionCrop({ diseaseName: 'Tomato_Late_Blight' }, 'POTATO')).toBe('Tomato');
    expect(resolveDetectionCrop({ status: 'FAILED' }, 'POTATO')).toBe('POTATO');
  });

  it('computes preset and custom date range epochs accurately', () => {
    const now = Date.UTC(2026, 11, 1, 12, 0, 0);
    expect(computeDateRangeEpochs('ALL', undefined, undefined, now)).toEqual({});
    const d30 = computeDateRangeEpochs('30D', undefined, undefined, now);
    expect(d30.toEpochMs).toBe(now);
    expect(d30.fromEpochMs).toBe(now - 30 * 24 * 60 * 60 * 1000);

    const custom = computeDateRangeEpochs('CUSTOM', '2026-11-01', '2026-11-30', now);
    expect(custom.fromEpochMs).toBeLessThan(custom.toEpochMs!);
  });

  it('formats byte sizes across B, KB, MB and handles nullish safely', () => {
    expect(formatFileSize(null)).toBe('—');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.00 MB');
  });

  it('extracts preserved English and Bangla advisory sections without fabricating missing fields', () => {
    const view = extractBilingualAdvisoryView({
      status: 'COMPLETED',
      diseaseName: 'Leaf_Blight',
      confidence: 96.2,
      researchStatus: 'COMPLETED',
      researchReport: {
        sources: [{ title: 'BARI Guide', domain: 'bari.gov.bd' }],
        researchPapers: [{ paperId: 'p-1', title: 'Leaf Blight Study' }],
        bengaliReport: {
          overviewBn: 'পাতায় ছত্রাকজনিত দাগ দেখা দিয়েছে।',
          immediateActionBn: 'আক্রান্ত পাতা ছাঁটাই করুন এবং পানি নিষ্কাশন নিশ্চিত করুন।',
          managementBn: 'অনুমোদিত ছত্রাকনাশক ব্যবহার করুন।',
          preventionBn: 'জমিতে পানি জমতে দেবেন না।',
          referencesBn: 'বারি (BARI) গবেষণা তথ্য।',
          cautionBn: 'প্রয়োজনে কৃষি কর্মকর্তার পরামর্শ নিন।',
        },
        advisory: {
          disclaimerEn: 'Decision support only.',
          actionableSteps: [
            {
              priority: 'IMMEDIATE',
              titleEn: 'Drain standing water',
              detailEn: 'Apply recommended fungicide and ensure proper drainage.',
              titleBn: 'পানি নিষ্কাশন করুন',
              detailBn: 'জমিতে পানি জমতে দেবেন না।',
            },
            {
              priority: 'PREVENTIVE',
              titleEn: 'Sanitation',
              detailEn: 'Remove heavily infected lower foliage.',
              titleBn: 'পরিচ্ছন্নতা',
              detailBn: 'আক্রান্ত পাতা সরিয়ে ফেলুন।',
            },
          ],
        },
      },
    });

    expect(view.hasResearch).toBe(true);
    expect(view.researchStatus).toBe('COMPLETED');
    expect(view.english.recommendedActions[0]).toContain('Drain standing water');
    expect(view.english.treatmentPrevention[0]).toContain('Sanitation');
    expect(view.english.researchSummary).toContain('1 scientific paper(s), 1 agricultural reference(s)');
    expect(view.bangla.explanation).toBe('পাতায় ছত্রাকজনিত দাগ দেখা দিয়েছে।');
    expect(view.bangla.recommendedActions.some((s) => s.includes('আক্রান্ত পাতা ছাঁটাই'))).toBe(true);
    expect(view.bangla.treatmentPrevention.some((s) => s.includes('ছত্রাকনাশক'))).toBe(true);
    expect(view.bangla.researchSummary).toContain('বারি');
  });

  it('reports unavailable research honestly when research failed or was not requested', () => {
    const failedView = extractBilingualAdvisoryView({
      status: 'COMPLETED',
      diseaseName: 'Potato_Late_Blight',
      confidence: 88,
      researchStatus: 'FAILED',
    });
    expect(failedView.hasResearch).toBe(false);
    expect(failedView.researchStatus).toBe('FAILED');
    expect(failedView.bangla.explanation).toBeNull();
    expect(failedView.english.recommendedActions).toEqual([]);
  });
});
