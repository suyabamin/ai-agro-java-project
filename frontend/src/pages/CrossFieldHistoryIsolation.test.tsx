import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DiseaseIntelligenceSummaryPanel } from '../components/monitoring/DiseaseDetectionCard';

describe('Cross-Field History Isolation & Strict Field-Level Scoping', () => {
  it('routes every field-specific monitoring fetcher exclusively through fieldId-scoped endpoints', () => {
    const monitoringSrc = fs.readFileSync(
      path.resolve(__dirname, '../services/monitoringService.ts'),
      'utf8'
    );

    expect(monitoringSrc).toContain(
      'const root = (farmId: string, fieldId: string) => `/farms/${encodeURIComponent(farmId)}/fields/${encodeURIComponent(fieldId)}/monitoring`'
    );
    expect(monitoringSrc).toContain(
      'const fieldRoot = (farmId: string, fieldId: string) => `/farms/${encodeURIComponent(farmId)}/fields/${encodeURIComponent(fieldId)}`'
    );
    expect(monitoringSrc).toContain('${fieldRoot(farmId, fieldId)}/uploads');
    expect(monitoringSrc).toContain('${fieldRoot(farmId, fieldId)}/disease-detections');
    expect(monitoringSrc).toContain('${root(farmId, fieldId)}/research');
    expect(monitoringSrc).toContain('${root(farmId, fieldId)}/agricultural-analyses');
    expect(monitoringSrc).toContain('${root(farmId, fieldId)}/irrigation-plans');
    expect(monitoringSrc).toContain('${root(farmId, fieldId)}/telemetry');
    expect(monitoringSrc).toContain('${root(farmId, fieldId)}/history');
  });

  it('prevents UploadCropImagePage and AIAnalysisDashboardPage from silently defaulting multi-field farms to fields[0] (Potato Field)', () => {
    const uploadImgSrc = fs.readFileSync(
      path.resolve(__dirname, 'UploadCropImagePage.tsx'),
      'utf8'
    );
    const aiDashSrc = fs.readFileSync(
      path.resolve(__dirname, 'AIAnalysisDashboardPage.tsx'),
      'utf8'
    );

    for (const src of [uploadImgSrc, aiDashSrc]) {
      expect(src).toContain("searchParams.get('fieldId')");
      expect(src).toContain('-- Select Target Field Zone --');
      expect(src).not.toMatch(/if\s*\(\s*(?:list|loaded)\.length\s*>\s*0\s*\)\s*setSelectedFieldId\(/);
    }
    expect(aiDashSrc).toContain('const seq = ++aiReqSeqRef.current;');
    expect(aiDashSrc).toContain('setAnalyses([]);');
  });

  it('keys and resets FieldHistoryDashboard, UnifiedFieldIntelligencePanel, and FieldHistoryTabs on fieldId switch', () => {
    const overviewSrc = fs.readFileSync(
      path.resolve(__dirname, 'FieldDashboardOverviewPage.tsx'),
      'utf8'
    );
    const historyDashSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/monitoring/FieldHistoryDashboard.tsx'),
      'utf8'
    );
    const intelPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/monitoring/UnifiedFieldIntelligencePanel.tsx'),
      'utf8'
    );
    const historyTabsSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/monitoring/FieldHistoryTabs.tsx'),
      'utf8'
    );
    const scopedSelectionSrc = fs.readFileSync(
      path.resolve(__dirname, '../hooks/useScopedFieldSelection.ts'),
      'utf8'
    );

    expect(overviewSrc).toContain('key={`history-dash-${selectedField.fieldId}`}');
    expect(overviewSrc).toContain('key={`intel-${selectedField.fieldId}`}');
    expect(overviewSrc).toContain('key={`tabs-${selectedField.fieldId}`}');

    expect(historyDashSrc).toContain('setUploads([]);');
    expect(historyDashSrc).toContain('setDetections([]);');
    expect(historyDashSrc).toContain('setUploadsNextCursor(null);');
    expect(historyDashSrc).toContain('setDetectionsNextCursor(null);');
    expect(historyDashSrc).toContain('setUploadsHasNext(false);');
    expect(historyDashSrc).toContain('setDetectionsHasNext(false);');
    expect(historyDashSrc).toContain('controller.abort()');

    expect(intelPanelSrc).toContain('setData(null);');
    expect(historyTabsSrc).toContain('const seq = ++reqSeqRef.current;');
    expect(historyTabsSrc).toContain('setItems([]);');

    expect(scopedSelectionSrc.replace(/\r\n/g, '\n')).toContain(
      'const selectedField = requestedFieldId\n    ? fields.find((f) => f.fieldId === requestedFieldId) || null\n    : null;'
    );
  });

  it('resets state and guards stale async/polling updates across all monitoring history pages', () => {
    const pages = [
      'EvaluationHistoryPage.tsx',
      'FieldDiagnosticsPage.tsx',
      'FieldActivityLogPage.tsx',
      'AnalysisHistoryPage.tsx',
      'FullHistoryPage.tsx',
      'TelemetryHistoryPage.tsx',
      'IrrigationHistoryPage.tsx',
    ];
    for (const file of pages) {
      const src = fs.readFileSync(path.resolve(__dirname, file), 'utf8');
      expect(src).toMatch(/req(?:uest)?SeqRef\.current/);
    }

    const farmerFieldSrc = fs.readFileSync(
      path.resolve(__dirname, 'FarmerFieldDetailsPage.tsx'),
      'utf8'
    );
    expect(farmerFieldSrc).toContain('const requestSequence = reqSeqRef.current;');
    expect(farmerFieldSrc).toContain('requestSequence !== reqSeqRef.current');
    expect(farmerFieldSrc).toContain('window.clearInterval(timer);');
  });

  it('keeps DiseaseIntelligenceSummaryPanel crop warning consistent with fieldCropType and record.cropType', () => {
    const potatoHtml = renderToStaticMarkup(
      <DiseaseIntelligenceSummaryPanel
        analysis={{
          analysisId: 'dis-potato-1',
          status: 'COMPLETED',
          cropType: 'POTATO',
          diseaseName: 'Potato_Common_Scab',
          confidence: 92.5,
          isHealthy: false,
        }}
        fieldCropType="POTATO"
      />
    );
    expect(potatoHtml).toContain('Potato Common Scab');
    expect(potatoHtml).not.toContain('role="alert"');

    const riceMismatchHtml = renderToStaticMarkup(
      <DiseaseIntelligenceSummaryPanel
        analysis={{
          analysisId: 'dis-rice-1',
          status: 'COMPLETED',
          diseaseName: 'Potato_Common_Scab',
          confidence: 92.5,
          isHealthy: false,
        }}
        fieldCropType="RICE"
      />
    );
    expect(riceMismatchHtml).toContain('role="alert"');
    expect(riceMismatchHtml).toContain('&quot;RICE&quot;');
    expect(riceMismatchHtml).toContain('&quot;Potato&quot;');
  });

  it('prefers canonical farmId prefix from composite fieldId in DiseaseDetectionDetailsPage', () => {
    const detailsSrc = fs.readFileSync(
      path.resolve(__dirname, 'DiseaseDetectionDetailsPage.tsx'),
      'utf8'
    );
    expect(detailsSrc).toContain("const canonicalFarmPrefix = resolvedFieldId.includes('--')");
    expect(detailsSrc).toContain('canonicalFarmPrefix || activeFarm?.farmId');
  });
});
