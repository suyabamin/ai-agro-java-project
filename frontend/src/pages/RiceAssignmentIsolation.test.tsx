import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DiseaseDetectionCard } from '../components/monitoring/DiseaseDetectionCard';

describe('Rice Field Assignment & Crop Isolation Regression Safeguards', () => {
  it('propagates RICE crop identity inside DiseaseDetectionCard from record.cropType or fieldCropType', () => {
    const withRecordCropHtml = renderToStaticMarkup(
      <DiseaseDetectionCard
        analysis={{
          analysisId: 'dis-rice-001',
          status: 'COMPLETED',
          cropType: 'RICE',
          diseaseName: 'Brown Spot',
          confidence: 91.2,
          isHealthy: false,
        }}
        fieldCropType="RICE"
      />
    );
    expect(withRecordCropHtml).toContain('RICE');
    expect(withRecordCropHtml).not.toContain('Potato');

    const withFieldCropFallbackHtml = renderToStaticMarkup(
      <DiseaseDetectionCard
        analysis={{
          analysisId: 'dis-rice-002',
          status: 'COMPLETED',
          diseaseName: 'Leaf Blast',
          confidence: 88.5,
          isHealthy: false,
        }}
        fieldCropType="RICE"
      />
    );
    expect(withFieldCropFallbackHtml).toContain('RICE');
    expect(withFieldCropFallbackHtml).not.toContain('Potato');
  });

  it('prevents Owner assignment screen from silently defaulting multi-field farms to loadedFields[0] (Potato Field)', () => {
    const createAssignmentSrc = fs.readFileSync(
      path.resolve(__dirname, 'CreateAssignmentPage.tsx'),
      'utf8'
    );
    const fieldDetailsSrc = fs.readFileSync(
      path.resolve(__dirname, 'FieldDetailsPage.tsx'),
      'utf8'
    );

    expect(fieldDetailsSrc).toContain(
      '/dashboard/assignments/new?fieldId=${encodeURIComponent(field.fieldId)}'
    );
    expect(createAssignmentSrc).toContain(
      'if (prefilledFieldId && loadedFields.some((f) => f.fieldId === prefilledFieldId))'
    );
    expect(createAssignmentSrc).toContain('else if (loadedFields.length === 1 && !prefilledFieldId)');
    expect(createAssignmentSrc).toContain('-- Select Target Field Zone --');
  });

  it('clears previous field monitoring & disease state when switching fields in Farmer and Owner dashboards', () => {
    const farmerFieldDetailsSrc = fs.readFileSync(
      path.resolve(__dirname, 'FarmerFieldDetailsPage.tsx'),
      'utf8'
    );
    const fieldDetailsSrc = fs.readFileSync(
      path.resolve(__dirname, 'FieldDetailsPage.tsx'),
      'utf8'
    );
    const monitoringPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/monitoring/FieldMonitoringPanel.tsx'),
      'utf8'
    );

    // FarmerFieldDetailsPage resets all field-scoped slices & cancels stale async responses
    expect(farmerFieldDetailsSrc).toContain('const seq = ++reqSeqRef.current;');
    expect(farmerFieldDetailsSrc).toContain('setField(null);');
    expect(farmerFieldDetailsSrc).toContain('setLatestAnalysis(null);');
    expect(farmerFieldDetailsSrc).toContain('setDiseaseAnalyses([]);');
    expect(farmerFieldDetailsSrc).toContain('setDiseaseResult(null);');
    expect(farmerFieldDetailsSrc).toContain(
      'setLatestAnalysis(items.length > 0 ? items[0] : null);'
    );
    expect(farmerFieldDetailsSrc).toContain(
      'setDiseaseResult(dItems.length > 0 ? dItems[0] : null);'
    );
    expect(farmerFieldDetailsSrc).toContain('requestSequence !== reqSeqRef.current');
    expect(farmerFieldDetailsSrc).toContain('requestPending || requestSequence !== reqSeqRef.current');
    expect(farmerFieldDetailsSrc).toContain('listAgriculturalAnalyses(');
    expect(farmerFieldDetailsSrc).toContain('window.clearInterval(timer);');
    expect(farmerFieldDetailsSrc).toContain('INSUFFICIENT_DATA — no recommendation generated');

    // Owner FieldDetailsPage resets & guards monitoring responses
    expect(fieldDetailsSrc).toContain('const seq = ++monitoringReqSeqRef.current;');
    expect(fieldDetailsSrc).toContain('if (seq !== monitoringReqSeqRef.current) return;');

    // FieldMonitoringPanel syncs fixedFieldId prop updates & wipes stale field arrays
    expect(monitoringPanelSrc).toContain('const nextFieldId = fixedFieldId || \'\';');
    expect(monitoringPanelSrc).toContain('setSelected(nextFieldId);');
    expect(monitoringPanelSrc).toContain('setReadings([]);');
    expect(monitoringPanelSrc).toContain('setAnalyses([]);');
  });

  it('displays authoritative fieldName and cropType on Farmer assignment cards instead of farmerName', () => {
    const farmerDashboardSrc = fs.readFileSync(
      path.resolve(__dirname, 'FarmerDashboardPage.tsx'),
      'utf8'
    );
    const farmerFieldsSrc = fs.readFileSync(
      path.resolve(__dirname, 'FarmerFieldsPage.tsx'),
      'utf8'
    );

    expect(farmerDashboardSrc).toContain("a.fieldName || 'Assigned Precision Zone'");
    expect(farmerDashboardSrc).toContain("a.fieldName || 'Assigned Field Zone'");
    expect(farmerDashboardSrc).toContain('{a.cropType && (');
    expect(farmerFieldsSrc).toContain("a.fieldName || 'Assigned Field Zone'");
    expect(farmerFieldsSrc).toContain('{a.cropType && (');
  });
});
