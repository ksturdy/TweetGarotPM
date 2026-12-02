import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dashboardLayoutApi, DashboardSettings } from '../services/dashboardLayout';
import { DashboardLayout, ViewScope } from '../components/dashboard/types';
import { defaultLayout, executiveDefaultLayout } from '../components/dashboard/defaultLayout';
import { widgetRegistry } from '../components/dashboard/widgetRegistry';

const QUERY_KEY = ['dashboard-layout'];

const migrateColumns = (layout: DashboardLayout): DashboardLayout =>
  layout.map(item => {
    // Move activity widgets out of old 'right' column into the dedicated 'activity' column
    if ((item.id === 'recent_activity' || item.id === 'trade_shows') && item.column === 'right') {
      return { ...item, column: 'activity' as const };
    }
    return item;
  });

const reconcileWithRegistry = (layout: DashboardLayout, baseLayout: DashboardLayout): DashboardLayout => {
  const migrated = migrateColumns(layout);
  const known = migrated.filter(item => widgetRegistry[item.id]);
  const knownIds = new Set(known.map(item => item.id));

  const missing = baseLayout.filter(item => !knownIds.has(item.id));
  const lockedMissing = missing.filter(item => widgetRegistry[item.id]?.locked);
  const optionalMissing = missing
    .filter(item => !widgetRegistry[item.id]?.locked)
    .map(item => ({ ...item, visible: false }));

  return [...known, ...lockedMissing, ...optionalMissing];
};

export const isExecutiveRole = (role?: string) => role === 'executive' || role === 'director';

export function useDashboardLayout(role?: string) {
  const queryClient = useQueryClient();
  const baseLayout = isExecutiveRole(role) ? executiveDefaultLayout : defaultLayout;

  const { data: saved, isLoading } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => dashboardLayoutApi.get(),
  });

  const layout: DashboardLayout = saved?.layout
    ? reconcileWithRegistry(saved.layout, baseLayout)
    : baseLayout;

  const defaultViewScope: ViewScope | null = saved?.defaultViewScope ?? null;
  const isCustomized = !!saved?.layout;

  // True when an executive user hasn't yet received the new layout notification
  const showExecutiveNotification =
    !isLoading && isExecutiveRole(role) && saved !== undefined && !saved?.executiveLayoutNotified;

  const saveMutation = useMutation({
    mutationFn: ({ layout: nextLayout, defaultViewScope: nextScope, executiveLayoutNotified }: {
      layout: DashboardLayout;
      defaultViewScope: ViewScope | null;
      executiveLayoutNotified?: boolean;
    }) => dashboardLayoutApi.save(nextLayout, nextScope, executiveLayoutNotified),
    onSuccess: (next) => {
      queryClient.setQueryData(QUERY_KEY, next);
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => dashboardLayoutApi.reset(),
    onSuccess: () => {
      queryClient.setQueryData(QUERY_KEY, { layout: null, defaultViewScope: null, executiveLayoutNotified: false } as DashboardSettings);
    },
  });

  return {
    layout,
    defaultViewScope,
    isLoading,
    isCustomized,
    showExecutiveNotification,
    save: saveMutation.mutate,
    reset: resetMutation.mutate,
    isSaving: saveMutation.isPending,
  };
}
