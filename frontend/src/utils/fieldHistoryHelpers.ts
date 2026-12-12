import type { MonitoringRecord } from '../services/monitoringService';

export type DateRangePreset = 'ALL' | '7D' | '30D' | '6M' | 'CUSTOM';

export interface BilingualAdvisoryView {
  hasResearch: boolean;
  researchStatus: string;
  english: {
    explanation: string | null;
    recommendedActions: string[];
    treatmentPrevention: string[];
    researchSummary: string | null;
    disclaimer: string | null;
  };
  bangla: {
    explanation: string | null;
    recommendedActions: string[];
    treatmentPrevention: string[];
    researchSummary: string | null;
    whenToConsult: string | null;
    caution: string | null;
  };
}

export function formatDetectionConfidence(
  record: MonitoringRecord | { confidence?: unknown; confidenceScore?: unknown } | null | undefined,
  decimals = 1
): string {
  if (!record) return '—';
  if (record.confidence !== null && record.confidence !== undefined && record.confidence !== '') {
    const num = Number(record.confidence);
    if (Number.isFinite(num)) {
      return `${num.toFixed(decimals)}%`;
    }
  }
  if (record.confidenceScore !== null && record.confidenceScore !== undefined && record.confidenceScore !== '') {
    const score = Number(record.confidenceScore);
    if (Number.isFinite(score)) {
      const pct = score <= 1 ? score * 100 : score;
      return `${pct.toFixed(decimals)}%`;
    }
  }
  return '—';
}

export function formatDiseaseTitle(raw: unknown): string {
  if (!raw || String(raw).trim() === '') return '—';
  return String(raw).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

export function resolveDetectionCrop(
  record: MonitoringRecord | null | undefined,
  fallbackCrop?: string | null
): string {
  if (record?.cropType && String(record.cropType).trim()) {
    return String(record.cropType).trim();
  }
  if (record?.cropName && String(record.cropName).trim()) {
    return String(record.cropName).trim();
  }
  const diseaseRaw = String(record?.diseaseName || record?.predictedClass || '');
  const underscore = diseaseRaw.indexOf('_');
  if (underscore > 0) {
    return diseaseRaw.slice(0, underscore);
  }
  return fallbackCrop && fallbackCrop.trim() ? fallbackCrop.trim() : '—';
}

export function computeDateRangeEpochs(
  preset: DateRangePreset,
  customFrom?: string,
  customTo?: string,
  nowMs: number = Date.now()
): { fromEpochMs?: number; toEpochMs?: number } {
  const dayMs = 24 * 60 * 60 * 1000;
  if (preset === '7D') {
    return { fromEpochMs: nowMs - 7 * dayMs, toEpochMs: nowMs };
  }
  if (preset === '30D') {
    return { fromEpochMs: nowMs - 30 * dayMs, toEpochMs: nowMs };
  }
  if (preset === '6M') {
    return { fromEpochMs: nowMs - 183 * dayMs, toEpochMs: nowMs };
  }
  if (preset === 'CUSTOM') {
    const fromEpochMs = customFrom ? Date.parse(`${customFrom}T00:00:00`) : undefined;
    const toEpochMs = customTo ? Date.parse(`${customTo}T23:59:59.999`) : undefined;
    return {
      fromEpochMs: fromEpochMs !== undefined && Number.isFinite(fromEpochMs) ? fromEpochMs : undefined,
      toEpochMs: toEpochMs !== undefined && Number.isFinite(toEpochMs) ? toEpochMs : undefined,
    };
  }
  return {};
}

export function formatFileSize(bytes: unknown): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v).trim()).filter(Boolean);
}

export function extractBilingualAdvisoryView(
  record: MonitoringRecord | null | undefined
): BilingualAdvisoryView {
  const researchStatus = String(record?.researchStatus || 'NOT_REQUESTED').toUpperCase();
  const report = (record?.researchReport as Record<string, unknown> | undefined) || undefined;
  const bengali = (report?.bengaliReport as Record<string, unknown> | undefined) || undefined;
  const advisory = (report?.advisory as Record<string, unknown> | undefined) || undefined;
  const enRec = (report?.englishRecommendations as Record<string, unknown> | undefined) || undefined;
  const bnRec = (report?.banglaRecommendations as Record<string, unknown> | undefined) || undefined;
  const sources = Array.isArray(report?.sources) ? (report.sources as Array<Record<string, unknown>>) : [];
  const papers = Array.isArray(report?.researchPapers)
    ? (report.researchPapers as Array<Record<string, unknown>>)
    : [];

  const steps = Array.isArray(advisory?.actionableSteps)
    ? (advisory.actionableSteps as Array<Record<string, unknown>>)
    : [];

  const enActions: string[] = [...asStringArray(enRec?.recommendedActions)];
  const enPrevention: string[] = [...asStringArray(enRec?.treatmentAndPrevention)];
  const bnActions: string[] = [];
  const bnPrevention: string[] = [];

  if (bnRec?.recommendedActions && typeof bnRec.recommendedActions === 'string') {
    bnActions.push(bnRec.recommendedActions);
  }
  if (bengali?.immediateActionBn && typeof bengali.immediateActionBn === 'string') {
    const txt = bengali.immediateActionBn.trim();
    if (txt && !bnActions.includes(txt)) bnActions.push(txt);
  }
  if (bengali?.managementBn && typeof bengali.managementBn === 'string') {
    bnPrevention.push(bengali.managementBn.trim());
  }
  if (bengali?.preventionBn && typeof bengali.preventionBn === 'string') {
    const pTxt = bengali.preventionBn.trim();
    if (pTxt && !bnPrevention.includes(pTxt)) bnPrevention.push(pTxt);
  }

  for (const step of steps) {
    const prio = String(step.priority || '');
    const titleEn = step.titleEn ? String(step.titleEn).trim() : '';
    const detailEn = step.detailEn ? String(step.detailEn).trim() : '';
    const enLine = [titleEn, detailEn].filter(Boolean).join(': ');
    if (enLine) {
      if (prio === 'PREVENTIVE' || prio === 'SHORT_TERM') {
        if (!enPrevention.includes(enLine)) enPrevention.push(enLine);
      } else if (!enActions.includes(enLine)) {
        enActions.push(enLine);
      }
    }

    const titleBn = step.titleBn ? String(step.titleBn).trim() : '';
    const detailBn = step.detailBn ? String(step.detailBn).trim() : '';
    const bnLine = [titleBn, detailBn].filter(Boolean).join(': ');
    if (bnLine) {
      if (prio === 'PREVENTIVE' || prio === 'SHORT_TERM') {
        if (!bnPrevention.includes(bnLine)) bnPrevention.push(bnLine);
      } else if (!bnActions.includes(bnLine)) {
        bnActions.push(bnLine);
      }
    }
  }

  const enExplanation =
    (enRec?.explanation ? String(enRec.explanation) : null) ||
    (advisory?.escalationReasonEn ? String(advisory.escalationReasonEn) : null) ||
    (record?.status === 'COMPLETED' && (record?.diseaseName || record?.predictedClass)
      ? `${formatDiseaseTitle(record.diseaseName || record.predictedClass)}${
          record.confidence !== undefined && record.confidence !== null
            ? ` (${formatDetectionConfidence(record)} model confidence)`
            : ''
        }.`
      : null);

  const bnExplanation =
    (bnRec?.explanation ? String(bnRec.explanation) : null) ||
    (bengali?.overviewBn ? String(bengali.overviewBn) : null) ||
    (bengali?.summaryBn ? String(bengali.summaryBn) : null);

  const enResearchSummary =
    papers.length > 0 || sources.length > 0
      ? `${papers.length} scientific paper(s), ${sources.length} agricultural reference(s)`
      : null;

  const bnResearchSummary =
    (bnRec?.researchSummary ? String(bnRec.researchSummary) : null) ||
    (bengali?.referencesBn ? String(bengali.referencesBn) : null);

  const hasResearch = Boolean(
    bengali ||
      advisory ||
      enRec ||
      bnRec ||
      sources.length > 0 ||
      papers.length > 0 ||
      researchStatus === 'COMPLETED' ||
      researchStatus === 'PARTIALLY_COMPLETED' ||
      researchStatus === 'SKIPPED_HEALTHY'
  );

  return {
    hasResearch,
    researchStatus,
    english: {
      explanation: enExplanation,
      recommendedActions: enActions,
      treatmentPrevention: enPrevention,
      researchSummary: enResearchSummary,
      disclaimer: advisory?.disclaimerEn ? String(advisory.disclaimerEn) : null,
    },
    bangla: {
      explanation: bnExplanation,
      recommendedActions: bnActions,
      treatmentPrevention: bnPrevention,
      researchSummary: bnResearchSummary,
      whenToConsult: bengali?.whenToConsultBn ? String(bengali.whenToConsultBn) : null,
      caution:
        (advisory?.disclaimerBn ? String(advisory.disclaimerBn) : null) ||
        (bengali?.cautionBn ? String(bengali.cautionBn) : null),
    },
  };
}
