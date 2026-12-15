import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useFarm } from '../context/FarmContext';
import { useAuth } from '../context/AuthContext';
import { fieldService } from '../services/fieldService';
import type { CropType, SoilType } from '../types/field';
import { iotService } from '../services/iotService';

export const AddFieldPage: React.FC = () => {
  const { activeFarm } = useFarm();
  const { user } = useAuth();
  const navigate = useNavigate();
  const canCreateIoTField = user?.activeRoles?.includes('FARM_OWNER') ?? false;

  const [name, setName] = useState('');
  const [creationMode, setCreationMode] = useState<'REGULAR' | 'AUTOMATIC_IOT'>('REGULAR');
  const [cropType, setCropType] = useState<CropType>('RICE');
  const [soilType, setSoilType] = useState<SoilType>('CLAY');
  const [areaHectares, setAreaHectares] = useState<number>(2.5);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const CROP_PRESETS: { value: CropType; label: string }[] = [
    { value: 'RICE', label: 'Rice (BRRI Dhan 28)' },
    { value: 'WHEAT', label: 'Wheat (Sonalika)' },
    { value: 'MAIZE', label: 'Corn / Maize (Zea Mays)' },
    { value: 'JUTE', label: 'Jute (Corchorus)' },
    { value: 'POTATO', label: 'Potato (Diamant)' },
    { value: 'TEA', label: 'Tea (Camellia Sinensis)' },
    { value: 'VEGETABLES', label: 'Vegetable Polyhouse' },
    { value: 'OTHER', label: 'Other / Mixed Crop' },
  ];

  const SOIL_PRESETS: { value: SoilType; label: string }[] = [
    { value: 'CLAY', label: 'Clay / Alluvial Clay Loam' },
    { value: 'SANDY', label: 'Sandy Loam' },
    { value: 'SILTY', label: 'Silty Clay' },
    { value: 'LOAMY', label: 'Loamy / Floodplain' },
    { value: 'PEATY', label: 'Peaty / Organic' },
    { value: 'CHALKY', label: 'Chalky / Acid Sulfate' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFarm) {
      setError('Please select an active farm first.');
      return;
    }
    if (!name.trim()) {
      setError('Field zone name is required.');
      return;
    }
    if (areaHectares <= 0) {
      setError('Field area must be greater than 0 hectares.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const payload = {
        name: name.trim(),
        localFieldId: `F-${Date.now()}`,
        cropType,
        soilType,
        areaHectares,
        notes: notes.trim() || undefined,
      };
      if (creationMode === 'AUTOMATIC_IOT') {
        const created = await iotService.createField(activeFarm.farmId, payload);
        if (!created.data?.field || !created.data.provisioning) throw new Error('IoT field was created but provisioning details were not returned. Contact support to rotate the device.');
        navigate(`/dashboard/fields/${encodeURIComponent(created.data.field.fieldId)}`, { state: { iotProvisioning: created.data.provisioning } });
      } else {
        await fieldService.createField(activeFarm.farmId, payload);
        navigate('/dashboard/fields');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create field zone');
    } finally {
      setLoading(false);
    }
  };

  if (!activeFarm) {
    return (
      <div className="p-8 text-center bg-surface-container-lowest rounded-2xl border border-outline-variant/30">
        <h2 className="text-base font-bold text-on-surface">No Farm Selected</h2>
        <p className="text-xs text-on-surface-variant mt-1 mb-4">Please select a farm before adding a field zone.</p>
        <Link to="/dashboard/farms" className="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold">
          Go to My Farms
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[800px] mx-auto space-y-6">
      {/* Breadcrumb Header */}
      <div className="flex items-center justify-between">
        <Link
          to="/dashboard/fields"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>Back to Fields</span>
        </Link>
        <span className="px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold">
          {activeFarm.name}
        </span>
      </div>

      {/* Main Form Card */}
      <div className="bg-surface-container-lowest rounded-2xl p-6 sm:p-10 shadow-sm border border-outline-variant/30 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-primary via-secondary to-tertiary-fixed-dim" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-7" role="group" aria-label="Field creation type">
          <button type="button" onClick={() => setCreationMode('REGULAR')} aria-pressed={creationMode === 'REGULAR'}
            className={`rounded-xl border p-4 text-left transition-colors ${creationMode === 'REGULAR' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-outline-variant/40 hover:bg-surface-container-low'}`}>
            <span className="font-bold text-sm text-on-surface">Regular Field</span>
            <span className="block mt-1 text-xs text-on-surface-variant">Create a field and manually upload agricultural data.</span>
          </button>
          {canCreateIoTField && <button type="button" onClick={() => setCreationMode('AUTOMATIC_IOT')} aria-pressed={creationMode === 'AUTOMATIC_IOT'}
            className={`rounded-xl border p-4 text-left transition-colors ${creationMode === 'AUTOMATIC_IOT' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-outline-variant/40 hover:bg-surface-container-low'}`}>
            <span className="font-bold text-sm text-on-surface">Automatic IoT Field</span>
            <span className="block mt-1 text-xs text-on-surface-variant">Connect an ESP32 for automatic sensor readings, history and field monitoring.</span>
          </button>}
        </div>

        <div className="flex items-center gap-2 mb-2">
          <span className="px-2.5 py-0.5 rounded-full bg-surface-container-low text-primary text-xs font-semibold flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px]">add_location_alt</span>
            {creationMode === 'AUTOMATIC_IOT' ? 'ESP32 Sensor Field' : 'Zone Partitioning'}
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight">
          {creationMode === 'AUTOMATIC_IOT' ? 'Add Automatic IoT Field' : 'Add Agricultural Field Zone'}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1 mb-8 leading-relaxed">
          Configure a field under <strong className="text-on-surface">{activeFarm.name}</strong>. {creationMode === 'AUTOMATIC_IOT' ? 'The next step provisions a unique ESP32 credential for this field.' : 'Add field details and continue using manual agricultural data uploads.'}
        </p>

        {error && (
          <div className="mb-6 p-3.5 rounded-xl bg-error-container text-error text-xs font-medium border border-error/20 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {/* Field Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface" htmlFor="field-name">
              Field / Zone Identifier *
            </label>
            <input
              id="field-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Zone Alpha - North Ridge"
              required
              className="w-full h-11 px-4 rounded-lg bg-surface-container-low text-on-surface placeholder:text-outline text-sm focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary outline-none transition-colors border border-transparent"
            />
          </div>

          {/* Crop Type & Soil Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-on-surface" htmlFor="crop-type">
                Crop Variety / Species *
              </label>
              <select
                id="crop-type"
                value={cropType}
                onChange={(e) => setCropType(e.target.value as CropType)}
                className="w-full h-11 px-3 rounded-lg bg-surface-container-low text-on-surface text-sm focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary outline-none transition-colors border border-transparent cursor-pointer"
              >
                {CROP_PRESETS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-on-surface" htmlFor="soil-type">
                Soil Classification *
              </label>
              <select
                id="soil-type"
                value={soilType}
                onChange={(e) => setSoilType(e.target.value as SoilType)}
                className="w-full h-11 px-3 rounded-lg bg-surface-container-low text-on-surface text-sm focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary outline-none transition-colors border border-transparent cursor-pointer"
              >
                {SOIL_PRESETS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Area in Hectares */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface" htmlFor="field-area">
              Zone Area (Hectares) *
            </label>
            <input
              id="field-area"
              type="number"
              step="0.1"
              min="0.1"
              value={areaHectares}
              onChange={(e) => setAreaHectares(parseFloat(e.target.value) || 0)}
              required
              className="w-full h-11 px-4 rounded-lg bg-surface-container-low text-on-surface text-sm focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary outline-none transition-colors border border-transparent"
            />
          </div>

          {/* Boundaries & Notes */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface" htmlFor="field-desc">
              Zone Boundaries & Agronomic Notes
            </label>
            <textarea
              id="field-desc"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Irrigation sector details, topography, center pivot coverage, or soil treatment history..."
              className="w-full p-3 rounded-lg bg-surface-container-low text-on-surface placeholder:text-outline text-sm focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary outline-none transition-colors border border-transparent"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant/30">
            <Link
              to="/dashboard/fields"
              className="h-11 px-5 rounded-xl border border-outline-variant/40 hover:bg-surface-container-low text-on-surface font-semibold text-xs transition-colors flex items-center justify-center no-underline"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="h-11 px-6 rounded-xl bg-primary hover:bg-secondary text-on-primary font-bold text-xs shadow-md transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-60 active:scale-[0.98]"
            >
              {loading ? (
                <>
                  <span className="material-symbols-outlined text-[18px] animate-spin">refresh</span>
                  <span>Creating Field Zone...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[18px]">check_circle</span>
                  <span>{creationMode === 'AUTOMATIC_IOT' ? 'Create IoT Field' : 'Create Field Zone'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
