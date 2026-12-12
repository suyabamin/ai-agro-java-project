import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../context/LanguageContext';
import { FieldHistoryDashboard } from './FieldHistoryDashboard';
import type { Field } from '../../types/field';

vi.mock('../../hooks/useAuthenticatedImage', () => ({
  useAuthenticatedImage: () => ({ url: 'blob:mock-leaf', loading: false, error: null }),
}));

const sampleFields: Field[] = [
  {
    fieldId: 'farm-1--north',
    localFieldId: 'north',
    farmId: 'farm-1',
    name: 'North Field',
    cropType: 'RICE',
    soilType: 'LOAM',
    areaHectares: 2.5,
    status: 'ACTIVE',
    irrigationType: 'DRIP',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    fieldId: 'farm-1--south',
    localFieldId: 'south',
    farmId: 'farm-1',
    name: 'South Field',
    cropType: 'POTATO',
    soilType: 'CLAY',
    areaHectares: 3.1,
    status: 'ACTIVE',
    irrigationType: 'CANAL',
    createdAt: '2026-11-02T00:00:00Z',
  },
];

describe('FieldHistoryDashboard SSR structural rendering & bilingual support', () => {
  it('renders 3 primary tabs, upload & detection tables, bilingual preview, and field switcher in English', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LanguageProvider>
          <FieldHistoryDashboard
            farmId="farm-1"
            farmName="North Farm"
            field={sampleFields[0]}
            availableFields={sampleFields}
            onSelectField={() => {}}
            detailBasePath="/farmer/fields/farm-1--north/disease-detections"
          />
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(html).toContain('Field Data');
    expect(html).toContain('Disease Detection');
    expect(html).toContain('Research &amp; Advice');
    expect(html).toContain('Upload History for This Field');
    expect(html).toContain('Disease Detection History for This Field');
    expect(html).toContain('Research &amp; Advice (Bilingual)');
    expect(html).toContain('North Field');
    expect(html).toContain('South Field');
    expect(html).toContain('Field Insights');
    expect(html).toContain('saved permanently for you and your farm owner');
  });

  it('supports switching initial tab directly to Disease Detection or Research & Advice', () => {
    const diseaseHtml = renderToStaticMarkup(
      <MemoryRouter>
        <LanguageProvider>
          <FieldHistoryDashboard
            farmId="farm-1"
            farmName="North Farm"
            field={sampleFields[0]}
            detailBasePath="/dashboard/fields/farm-1--north/disease-detections"
            initialTab="diseaseDetection"
          />
        </LanguageProvider>
      </MemoryRouter>
    );
    expect(diseaseHtml).toContain('Disease Detection History for This Field');
  });
});
