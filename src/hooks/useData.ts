// 自定义 Hooks - 数据获取
import { useCallback, useEffect, useState } from 'react';
import * as api from '../api';
import type { DashboardData } from '../api/snapshot';
import { useSnapshot } from './SnapshotProvider';

export interface QueryResult<T> {
  data: T;
  loading: boolean;
  error: Error | null;
  empty: boolean;
  retry: () => void;
}

function isEmptyData(data: unknown): boolean {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data === 'string') return data.trim().length === 0;
  if (typeof data === 'object') {
    const values = Object.values(data as Record<string, unknown>);
    if (values.length === 0) return true;
    const structural = values.filter(
      (value) =>
        Array.isArray(value) ||
        typeof value === 'string' ||
        (value != null && typeof value === 'object'),
    );
    if (structural.length === 0 || structural.length !== values.length) return false;
    return structural.every((value) => isEmptyData(value));
  }
  return false;
}

export function combineQueries(
  queries: Array<Pick<QueryResult<unknown>, 'loading' | 'error' | 'empty' | 'retry'>>,
) {
  const error = queries.find((query) => query.error)?.error ?? null;
  const loading = queries.some((query) => query.loading);
  return {
    loading,
    error,
    empty: !loading && error == null && queries.every((query) => query.empty),
    retry: () => {
      queries.forEach((query) => query.retry());
    },
  };
}

// 通用数据加载 Hook
function useApiData<K extends keyof DashboardData>(
  key: K,
  fetcher: () => Promise<{ data: DashboardData[K] }>,
  initialValue: DashboardData[K],
  isEmpty: (data: DashboardData[K]) => boolean = isEmptyData,
): QueryResult<DashboardData[K]> {
  const source = useSnapshot();
  const [data, setData] = useState<DashboardData[K]>(initialValue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    if (source) return;
    let mounted = true;

    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetcher();
        if (!mounted) return;
        setData(response.data);
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err : new Error('数据加载失败'));
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchData();

    return () => {
      mounted = false;
    };
  }, [attempt, fetcher, source]);

  if (source) {
    const value = source.data[key];
    return { data: value, loading: false, error: null, empty: isEmpty(value), retry };
  }

  return {
    data,
    loading,
    error,
    empty: !loading && error == null && isEmpty(data),
    retry,
  };
}

// ============ 左侧面板 Hooks ============

export function useServiceCategories() {
  return useApiData('serviceCategories', api.getServiceCategories, [] as string[]);
}

export function useAgeDistribution() {
  return useApiData('ageDistributionData', api.getAgeDistribution, [] as api.AgeDistributionItem[]);
}

export function useWeeklyFlow() {
  return useApiData('weeklyFlowData', api.getWeeklyFlow, [] as api.WeeklyFlowItem[]);
}

export function useVisitStatistics() {
  return useApiData('visitStatistics', api.getVisitStatistics, {
    lastMonth: { infant: 0, adult: 0 },
    thisMonth: { youth: 0, elderly: 0 },
  } as api.VisitStatistics);
}

// ============ 右侧面板 Hooks ============

export function useAnnouncement() {
  return useApiData('announcement', api.getAnnouncement, '');
}

export function useServiceRecords() {
  return useApiData('serviceRecords', api.getServiceRecords, [] as api.ServiceRecord[]);
}

export function useWindowUsage() {
  return useApiData('windowUsageData', api.getWindowUsage, [] as api.WindowUsageItem[]);
}

export function useStaffData() {
  return useApiData('staffData', api.getStaffData, [] as api.StaffDataItem[]);
}

export function useDailyServiceStats() {
  return useApiData('dailyServiceStats', api.getDailyServiceStats, {
    totalAppointments: 0,
    pending: 0,
    completed: 0,
    processing: 0,
    praised: 0,
  } as api.DailyServiceStats);
}

// ============ 中间面板 Hooks ============

export function useEquipmentStats() {
  return useApiData('equipmentStats', api.getEquipmentStats, [] as api.EquipmentStatsItem[]);
}

export function useMapFlowData() {
  return useApiData('mapFlowData', api.getMapFlowData, {
    lines: [],
    cities: [],
  } as api.MapFlowData);
}

export function useProvinceVisits() {
  return useApiData('provinceVisitData', api.getProvinceVisits, [] as api.ProvinceVisitItem[]);
}

export function useEducationStats() {
  return useApiData('educationStats', api.getEducationStats, { bachelor: 0 } as api.EducationStats);
}

export function useAppointmentSlots() {
  return useApiData('appointmentSlots', api.getAppointmentSlots, [] as { time: string; count: number }[]);
}

// ============ v2 调度模式 Hooks ============

export function useQueueData() {
  return useApiData('queueData', api.getQueueData, [] as api.QueueItem[]);
}

export function useWindowMatrix() {
  return useApiData('windowMatrix', api.getWindowMatrix, [] as api.WindowMatrixItem[]);
}

export function useEfficiencyStats() {
  return useApiData('efficiencyStats', api.getEfficiencyStats, {
    onTimeRate: 0,
    immediateRate: 0,
    avgProcessMinutes: 0,
    todayAccepted: 0,
  } as api.EfficiencyStats);
}

export function useOverdueItems() {
  return useApiData('overdueItems', api.getOverdueItems, [] as api.OverdueRecord[]);
}

export function useSatisfactionStats() {
  return useApiData('satisfactionStats', api.getSatisfactionStats, {
    todayRate: 0,
    weekRate: 0,
    counts: { great: 0, good: 0, ok: 0, bad: 0 },
    badReviews: [],
  } as api.SatisfactionStats);
}

export function useStaffPerformance() {
  return useApiData('staffPerformance', api.getStaffPerformance, [] as api.StaffPerformanceItem[]);
}

export function useSiteData() {
  return useApiData('siteData', api.getSiteData, [] as api.SiteItem[]);
}

export function useResidenceDistribution() {
  return useApiData('residenceDistribution', api.getResidenceDistribution, [] as api.ResidenceItem[]);
}

export function useDiversionStats() {
  return useApiData('diversionStats', api.getDiversionStats, {
    onlineRate: 0,
    onlineRateTrend: 0,
    noShowRate: 0,
    selfServiceShare: 0,
  } as api.DiversionStats);
}

export function useDeviceStats() {
  return useApiData('deviceStats', api.getDeviceStats, { devices: [], workOrders: [] } as api.DeviceStats);
}

export function useSiteDetails() {
  return useApiData('siteDetails', api.getSiteDetails, {} as api.SiteDetails);
}

export function useWindowDetails() {
  return useApiData('windowDetails', api.getWindowDetails, [] as api.WindowDetailItem[]);
}

export function useServiceItemRanking() {
  return useApiData('serviceItemRanking', api.getServiceItemRanking, [] as api.ServiceItemRankingItem[]);
}

export function usePerformanceTrend() {
  return useApiData('performanceTrend', api.getPerformanceTrend, [] as api.PerformanceTrendItem[]);
}
