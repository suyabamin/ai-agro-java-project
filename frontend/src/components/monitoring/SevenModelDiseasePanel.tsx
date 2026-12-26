import React, { useState } from 'react';
import {
  sevenModelDiseaseService,
  type SevenModelPrediction,
} from '../../services/sevenModelDiseaseService';

const CROP_OPTIONS = [
  { value: 'AUTO', label: 'স্বয়ংক্রিয় শনাক্তকরণ (ধান/টমেটো)' },
  { value: 'Rice', label: 'ধান (Rice)' },
  { value: 'Tomato', label: 'টমেটো (Tomato)' },
  { value: 'Jute', label: 'পাট (Jute — পরীক্ষামূলক)' },
  { value: 'Mango', label: 'আম (Mango — পরীক্ষামূলক)' },
  { value: 'Banana', label: 'কলা (Banana — পরীক্ষামূলক)' },
  { value: 'Beans', label: 'শিম (Beans — পরীক্ষামূলক)' },
  { value: 'Cabbage', label: 'বাঁধাকপি (Cabbage — পরীক্ষামূলক)' },
  { value: 'Cassava', label: 'কাসাভা (Cassava — পরীক্ষামূলক)' },
  { value: 'Cauliflower', label: 'ফুলকপি (Cauliflower — পরীক্ষামূলক)' },
  { value: 'Chilli', label: 'মরিচ (Chilli — পরীক্ষামূলক)' },
  { value: 'Eggplant', label: 'বেগুন (Eggplant — পরীক্ষামূলক)' },
  { value: 'Guava', label: 'পেয়ারা (Guava — পরীক্ষামূলক)' },
  { value: 'Jackfruit', label: 'কাঁঠাল (Jackfruit — পরীক্ষামূলক)' },
  { value: 'Maize', label: 'ভুট্টা (Maize — পরীক্ষামূলক)' },
  { value: 'Okra', label: 'ঢেঁড়স (Okra — পরীক্ষামূলক)' },
  { value: 'Papaya', label: 'পেঁপে (Papaya — পরীক্ষামূলক)' },
];

export const SevenModelDiseasePanel: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedCrop, setSelectedCrop] = useState('AUTO');
  const [result, setResult] = useState<SevenModelPrediction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextFile = e.target.files?.[0] || null;
    setFile(nextFile);
    // Always clear previous prediction when the image changes.
    setResult(null);
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(nextFile ? URL.createObjectURL(nextFile) : null);
  };

  const handleAnalyze = async () => {
    if (!file || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const pred = await sevenModelDiseaseService.predict(file, selectedCrop);
      setResult(pred);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'রোগ শনাক্তকরণে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#07254d]">মাল্টি-মডেল রোগ শনাক্তকরণ (V3.1 Primary)</h2>
          <p className="text-xs text-slate-600">ধান ও টমেটোর জন্য V3.1 প্রধান গেট; অন্যান্য ফসলের জন্য V2.6 পরীক্ষামূলক।</p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
          Opt-in Feature Flag
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-700 space-y-1">
          <span>ফসল নির্বাচন করুন</span>
          <select
            value={selectedCrop}
            onChange={(e) => {
              setSelectedCrop(e.target.value);
              setResult(null);
            }}
            className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-sm"
          >
            {CROP_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700 space-y-1">
          <span>পাতার ছবি আপলোড করুন (PNG/JPEG/WebP)</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="w-full text-xs"
          />
        </label>
      </div>

      {previewUrl && (
        <img src={previewUrl} alt="Uploaded leaf preview" className="max-h-56 rounded-2xl border object-contain" />
      )}

      <button
        type="button"
        disabled={!file || loading}
        onClick={handleAnalyze}
        className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
      >
        {loading ? 'বিশ্লেষণ চলছে...' : 'রোগ শনাক্ত করুন'}
      </button>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">{error}</div>
      )}

      {result && (
        <div className="rounded-2xl border p-4 space-y-3 bg-slate-50">
          {result.rejected ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-1">
              <p className="text-sm font-bold">ছবিটি গ্রহণ করা হয়নি (Unknown/Non-leaf Rejected)</p>
              <p className="text-xs">{result.message}</p>
            </div>
          ) : (
            <>
              {result.experimental_warning && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900">
                  {result.experimental_warning}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">ফসল: {result.crop} ({(result.crop_confidence * 100).toFixed(1)}%)</p>
                  <p className="text-base font-extrabold text-[#07254d]">{result.disease}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-emerald-700">{(result.confidence * 100).toFixed(1)}%</p>
                  <p className="text-[11px] text-slate-600">Agreement: {result.agreement_level}</p>
                </div>
              </div>
              {result.top3.length > 0 && (
                <div className="text-xs space-y-1">
                  <p className="font-bold text-slate-700">Top-3 Predictions:</p>
                  {result.top3.map((t) => (
                    <div key={t.class} className="flex justify-between bg-white px-3 py-1.5 rounded-lg border">
                      <span>{t.class}</span>
                      <span className="font-mono">{(t.confidence * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <details className="text-xs">
            <summary className="cursor-pointer font-bold text-slate-700">মডেলভিত্তিক ফলাফল (Model Votes)</summary>
            <ul className="mt-2 space-y-1">
              {result.model_votes.map((v) => (
                <li key={v.model_id} className="bg-white p-2 rounded border flex flex-wrap justify-between gap-2">
                  <span className="font-mono font-bold">{v.model_id}</span>
                  <span>{v.error ? `Error: ${v.error}` : v.rejected ? 'REJECTED' : `${v.disease || 'N/A'} (${(v.confidence * 100).toFixed(1)}%)`}</span>
                  <span className="text-slate-500">{v.latency_ms} ms</span>
                </li>
              ))}
            </ul>
          </details>

          <p className="text-[11px] text-slate-500 italic">{result.disclaimer}</p>
        </div>
      )}
    </section>
  );
};
