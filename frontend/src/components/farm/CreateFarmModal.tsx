import React, { useState } from 'react';
import { farmService } from '../../services/farmService';
import { useLanguage } from '../../context/LanguageContext';
import type { FarmVisibility } from '../../types/farm';

interface CreateFarmModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CreateFarmModal: React.FC<CreateFarmModalProps> = ({ isOpen, onClose }) => {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [district, setDistrict] = useState('');
  const [division, setDivision] = useState('Dhaka');
  const [detailedAddress, setDetailedAddress] = useState('');
  const [totalAreaHectares, setTotalAreaHectares] = useState<number>(5.0);
  const [visibility, setVisibility] = useState<FarmVisibility>('PRIVATE');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !district || totalAreaHectares <= 0) {
      setError(t('common.required'));
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await farmService.createFarm({
        name,
        description,
        district,
        division,
        detailedAddress,
        totalAreaHectares: parseFloat(totalAreaHectares.toString()),
        visibility,
      });
      onClose();
      // Reset form
      setName('');
      setDescription('');
      setDistrict('');
      setDetailedAddress('');
      setTotalAreaHectares(5.0);
      setVisibility('PRIVATE');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to register farm';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-surface-container-lowest rounded-xl w-full max-w-lg p-6 shadow-xl border border-outline-variant/50 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-5">
          <h3 className="text-base font-semibold text-on-surface m-0">{t('farm.registerTitle')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant flex items-center justify-center transition-colors cursor-pointer border-0 bg-transparent text-sm"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-error-container text-error text-xs font-medium border border-error/20 mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div>
            <label className="block text-xs font-medium text-on-surface mb-1">
              {t('farm.farmName')} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Green Valley Farm"
              required
              className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-xs border border-outline-variant/60 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all box-border"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-on-surface mb-1">
                {t('farm.division')} *
              </label>
              <select
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-xs border border-outline-variant/60 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all box-border cursor-pointer"
              >
                <option value="Dhaka">Dhaka</option>
                <option value="Chittagong">Chittagong</option>
                <option value="Rajshahi">Rajshahi</option>
                <option value="Khulna">Khulna</option>
                <option value="Barisal">Barisal</option>
                <option value="Sylhet">Sylhet</option>
                <option value="Rangpur">Rangpur</option>
                <option value="Mymensingh">Mymensingh</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-on-surface mb-1">
                {t('farm.district')} *
              </label>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="e.g. Gazipur"
                required
                className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-xs border border-outline-variant/60 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all box-border"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-on-surface mb-1">
                {t('farm.areaHectares')} *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={totalAreaHectares}
                onChange={(e) => setTotalAreaHectares(parseFloat(e.target.value) || 0)}
                required
                className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-xs border border-outline-variant/60 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all box-border tabular-nums font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-on-surface mb-1">
                {t('farm.visibility')} *
              </label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as FarmVisibility)}
                className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-xs border border-outline-variant/60 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all box-border cursor-pointer"
              >
                <option value="PRIVATE">{t('farm.private')}</option>
                <option value="PUBLIC">{t('farm.public')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-on-surface mb-1">
              {t('farm.address')}
            </label>
            <input
              type="text"
              value={detailedAddress}
              onChange={(e) => setDetailedAddress(e.target.value)}
              placeholder="Village, Upazila / Postal Code"
              className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-xs border border-outline-variant/60 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all box-border"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-on-surface mb-1">
              {t('farm.description')}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('farm.descriptionPlaceholder')}
              rows={3}
              className="w-full p-3 rounded-lg bg-surface-container-lowest text-on-surface text-xs border border-outline-variant/60 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all box-border"
            />
          </div>

          <div className="flex justify-end gap-2.5 mt-3 pt-3 border-t border-outline-variant/30">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-9 px-4 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/50 text-xs font-medium text-on-surface transition-colors cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-lg bg-primary hover:bg-secondary text-xs font-medium text-on-primary transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
            >
              {submitting ? t('farm.registering') : t('farm.registerButton')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
