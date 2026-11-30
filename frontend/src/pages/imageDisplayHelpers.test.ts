import { describe, it, expect } from 'vitest';
import { formatHistoryConfidence } from './AnalysisHistoryPage';
import { getFarmBannerEndpoint } from './FarmOverviewPage';
import { getPublicFarmBannerUrl } from './ExploreFarmsPage';

describe('AnalysisHistoryPage confidence formatting', () => {
  it('renders 0-100 confidence percentages without multiplying by 100', () => {
    expect(formatHistoryConfidence({ confidence: 85 })).toBe('85%');
    expect(formatHistoryConfidence({ confidence: 94.6 })).toBe('95%');
    expect(formatHistoryConfidence({ confidence: 0 })).toBe('0%');
  });

  it('falls back to 0-1 confidenceScore when confidence is absent and handles nullish safely', () => {
    expect(formatHistoryConfidence({ confidenceScore: 0.85 })).toBe('85%');
    expect(formatHistoryConfidence({ confidenceScore: 0 })).toBe('0%');
    expect(formatHistoryConfidence({ confidence: null, confidenceScore: null })).toBe('—');
    expect(formatHistoryConfidence(null)).toBe('—');
    expect(formatHistoryConfidence(undefined)).toBe('—');
  });
});

describe('FarmOverviewPage banner endpoint helper', () => {
  it('returns private banner endpoint only when hasBanner is true', () => {
    expect(getFarmBannerEndpoint({ farmId: 'farm-123', hasBanner: true })).toBe('/farms/farm-123/banner');
    expect(getFarmBannerEndpoint({ farmId: 'farm-123', hasBanner: false })).toBeNull();
    expect(getFarmBannerEndpoint({ farmId: 'farm-123' })).toBeNull();
    expect(getFarmBannerEndpoint(null)).toBeNull();
  });

  it('encodes farmId safely', () => {
    expect(getFarmBannerEndpoint({ farmId: 'farm/a b', hasBanner: true })).toBe('/farms/farm%2Fa%20b/banner');
  });
});

describe('ExploreFarmsPage public banner URL helper', () => {
  it('returns public banner URL only when hasBanner is true', () => {
    expect(
      getPublicFarmBannerUrl({ farmId: 'farm-pub-1', hasBanner: true }, 'https://api.agroai.test/api/v1')
    ).toBe('https://api.agroai.test/api/v1/public/farms/farm-pub-1/banner');

    expect(
      getPublicFarmBannerUrl({ farmId: 'farm-pub-1', hasBanner: false }, 'https://api.agroai.test/api/v1')
    ).toBeNull();

    expect(getPublicFarmBannerUrl(null, 'https://api.agroai.test/api/v1')).toBeNull();
  });

  it('normalizes trailing slash on base URL', () => {
    expect(
      getPublicFarmBannerUrl({ farmId: 'farm-1', hasBanner: true }, 'http://localhost:8080/api/v1/')
    ).toBe('http://localhost:8080/api/v1/public/farms/farm-1/banner');
  });
});
