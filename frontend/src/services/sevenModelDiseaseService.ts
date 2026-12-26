import axios from 'axios';

export interface SevenModelTopPrediction {
  class: string;
  confidence: number;
}

export interface SevenModelVote {
  model_id: string;
  crop?: string | null;
  disease?: string | null;
  confidence: number;
  weight: number;
  rejected: boolean;
  diagnostic_only: boolean;
  latency_ms: number;
  error?: string | null;
}

export interface SevenModelPrediction {
  crop: string | null;
  crop_confidence: number;
  disease: string | null;
  confidence: number;
  top3: SevenModelTopPrediction[];
  rejected: boolean;
  gate_unknown_prob: number;
  threshold: number;
  agreement_level: 'high' | 'medium' | 'low' | string;
  ensemble_used: boolean;
  experimental_warning?: string | null;
  model_votes: SevenModelVote[];
  diagnostic_votes: SevenModelVote[];
  latency_ms: number;
  message: string;
  disclaimer: string;
}

export interface SevenModelHealth {
  status: string;
  loaded_models: string[];
  disabled_models: string[];
  failed_models: string[];
  supported_crops: string[];
  ensemble_mode: string;
  startup_ready: boolean;
}

const DISEASE_API_BASE_URL =
  import.meta.env.VITE_DISEASE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:8001' : '');

export const isSevenModelEnabled = (): boolean =>
  Boolean(import.meta.env.VITE_ENABLE_SEVEN_MODEL_UI === 'true' && DISEASE_API_BASE_URL);

export const sevenModelDiseaseService = {
  async health(): Promise<SevenModelHealth> {
    if (!DISEASE_API_BASE_URL) {
      throw new Error('VITE_DISEASE_API_BASE_URL is not configured.');
    }
    const { data } = await axios.get<SevenModelHealth>(`${DISEASE_API_BASE_URL}/health`, { timeout: 10000 });
    return data;
  },

  async predict(file: File, selectedCrop?: string): Promise<SevenModelPrediction> {
    if (!DISEASE_API_BASE_URL) {
      throw new Error('VITE_DISEASE_API_BASE_URL is not configured.');
    }
    const form = new FormData();
    form.append('file', file);
    if (selectedCrop && selectedCrop !== 'AUTO') {
      form.append('selected_crop', selectedCrop);
    }
    const { data } = await axios.post<SevenModelPrediction>(`${DISEASE_API_BASE_URL}/predict`, form, {
      timeout: 30000,
    });
    return data;
  },
};
