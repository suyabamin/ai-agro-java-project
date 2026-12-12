import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useFarm } from '../context/FarmContext';
import { fieldService } from '../services/fieldService';
import { assignmentService } from '../services/assignmentService';
import { getApiErrorMessage } from '../utils/apiError';
import type { Field } from '../types/field';
import type { FieldAssignment } from '../types/assignment';
import type { MonitoringModuleSlug } from '../components/monitoring/FieldMonitoringActionsBar';

export interface ScopedFieldOption {
  farmId: string;
  fieldId: string;
  name: string;
  cropType?: string;
  permissions: string[];
  rawField?: Field;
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

export function clearFieldActivityCountCache(): void {
  activityCountCache.clear();
  activityCountListeners.forEach((listener) => listener());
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

export function useScopedFieldSelection(moduleSlug?: MonitoringModuleSlug) {
  const { userRole } = useAuth();
  const { activeFarm } = useFarm();
  const { fieldId: routeFieldId } = useParams<{ fieldId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const isOwner = userRole === 'owner';

  const [fields, setFields] = useState<ScopedFieldOption[]>([]);
  const [loadingFields, setLoadingFields] = useState(true);
  const [fieldsError, setFieldsError] = useState<string | null>(null);

  const requestedFieldId = routeFieldId ? decodeURIComponent(routeFieldId) : searchParams.get('fieldId') || '';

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
            rawField: f,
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
                rawField: f || undefined,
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

  // Strict field isolation: never silently substitute another field when a specific fieldId is requested.
  const selectedField = requestedFieldId
    ? fields.find((f) => f.fieldId === requestedFieldId) || null
    : null;

  const accessDenied = Boolean(!loadingFields && !fieldsError && requestedFieldId && !selectedField);

  const selectField = useCallback(
    (nextFieldId: string) => {
      if (!nextFieldId) return;
      if (moduleSlug) {
        const prefix = isOwner ? '/dashboard' : '/farmer';
        navigate(`${prefix}/fields/${encodeURIComponent(nextFieldId)}/${moduleSlug}`);
        return;
      }
      const next = new URLSearchParams(searchParams);
      next.set('fieldId', nextFieldId);
      setSearchParams(next, { replace: true });
    },
    [isOwner, moduleSlug, navigate, searchParams, setSearchParams]
  );

  return {
    isOwner,
    activeFarm,
    requestedFieldId,
    fields,
    selectedField,
    loadingFields,
    fieldsError,
    accessDenied,
    reloadFields: loadFields,
    selectField,
  };
}
