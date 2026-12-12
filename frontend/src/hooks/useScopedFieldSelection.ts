import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useFarm } from '../context/FarmContext';
import { fieldService } from '../services/fieldService';
import { assignmentService } from '../services/assignmentService';
import { getApiErrorMessage } from '../utils/apiError';
import type { Field } from '../types/field';
import type { FieldAssignment } from '../types/assignment';

export interface ScopedFieldOption {
  farmId: string;
  fieldId: string;
  name: string;
  cropType?: string;
  permissions: string[];
}

export interface ActivityCountBadge {
  count: number;
  hasMore: boolean;
}

const activityCountCache = new Map<string, ActivityCountBadge>();
const activityCountListeners = new Set<() => void>();

export function setFieldActivityCount(farmId: string, fieldId: string, badge: ActivityCountBadge): void {
  const pairKey = `${farmId}::${fieldId}`;
  const fieldKey = `field::${fieldId}`;
  const prev = activityCountCache.get(pairKey);
  if (prev && prev.count === badge.count && prev.hasMore === badge.hasMore) return;
  activityCountCache.set(pairKey, badge);
  activityCountCache.set(fieldKey, badge);
  activityCountListeners.forEach((listener) => listener());
}

export function getFieldActivityCount(farmId?: string | null, fieldId?: string | null): ActivityCountBadge | null {
  if (!fieldId) return null;
  if (farmId) {
    return activityCountCache.get(`${farmId}::${fieldId}`) || null;
  }
  return activityCountCache.get(`field::${fieldId}`) || null;
}

export function useFieldActivityCount(farmId?: string | null, fieldId?: string | null): ActivityCountBadge | null {
  const [, setTick] = useState(0);

  useEffect(() => {
    const onChange = () => setTick((t) => t + 1);
    activityCountListeners.add(onChange);
    return () => {
      activityCountListeners.delete(onChange);
    };
  }, []);

  return getFieldActivityCount(farmId, fieldId);
}

export function useScopedFieldSelection() {
  const { userRole } = useAuth();
  const { activeFarm } = useFarm();
  const [searchParams, setSearchParams] = useSearchParams();
  const isOwner = userRole === 'owner';

  const [fields, setFields] = useState<ScopedFieldOption[]>([]);
  const [loadingFields, setLoadingFields] = useState(true);
  const [fieldsError, setFieldsError] = useState<string | null>(null);

  const urlFieldId = searchParams.get('fieldId') || '';

  const loadFields = useCallback(async () => {
    setLoadingFields(true);
    setFieldsError(null);
    try {
      if (isOwner) {
        if (!activeFarm?.farmId) {
          setFields([]);
          return;
        }
        const resp = await fieldService.fetchFields(activeFarm.farmId);
        const list: Field[] = resp.data || [];
        setFields(
          list.map((f) => ({
            farmId: f.farmId || activeFarm.farmId,
            fieldId: f.fieldId,
            name: f.name,
            cropType: f.cropType,
            permissions: ['READ', 'WRITE_LOGS', 'MANAGE'],
          }))
        );
      } else {
        const resp = await assignmentService.fetchMyActiveAssignments();
        const assignments: FieldAssignment[] = resp.data?.items || [];
        const options = await Promise.all(
          assignments.map(async (asgn) => {
            try {
              const fieldResp = await assignmentService.fetchMyAssignedField(asgn.fieldId);
              const f = fieldResp.data;
              return {
                farmId: f?.farmId || asgn.farmId,
                fieldId: asgn.fieldId,
                name: f?.name || asgn.fieldId,
                cropType: f?.cropType,
                permissions: asgn.permissions || ['READ'],
              };
            } catch {
              return {
                farmId: asgn.farmId,
                fieldId: asgn.fieldId,
                name: asgn.fieldId,
                permissions: asgn.permissions || ['READ'],
              };
            }
          })
        );
        setFields(options);
      }
    } catch (err: unknown) {
      setFieldsError(getApiErrorMessage(err, 'Failed to load accessible fields.'));
      setFields([]);
    } finally {
      setLoadingFields(false);
    }
  }, [activeFarm?.farmId, isOwner]);

  useEffect(() => {
    loadFields();
  }, [loadFields]);

  const selectedField =
    fields.find((f) => f.fieldId === urlFieldId) || (fields.length > 0 ? fields[0] : null);

  const selectField = useCallback(
    (nextFieldId: string) => {
      const next = new URLSearchParams(searchParams);
      if (nextFieldId) {
        next.set('fieldId', nextFieldId);
      } else {
        next.delete('fieldId');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  return {
    isOwner,
    activeFarm,
    fields,
    selectedField,
    loadingFields,
    fieldsError,
    reloadFields: loadFields,
    selectField,
  };
}
