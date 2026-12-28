import { useEffect, useMemo, useState } from 'react';
import { combineQueries, useQueueData, useWindowMatrix, useDeviceStats, useOverdueItems, useWindowDetails } from './useData';
import { estimateWaitMinutes, evaluateAlerts } from '../utils/alertEngine';
import { hasSnapshotSource } from './SnapshotProvider';

const ACKNOWLEDGED_KEY = 'gov-dashboard:acknowledged-alerts:v1';

function readAcknowledged(): Set<string> {
  try {
    const entries: unknown = JSON.parse(sessionStorage.getItem(ACKNOWLEDGED_KEY) ?? '[]');
    return new Set(Array.isArray(entries) ? entries.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

// 快照中断时面板会卸载。知悉记录随页面保留，外部数据不写入演示会话。
export function useAcknowledgements() {
  const [acknowledged, setAcknowledged] = useState(() => hasSnapshotSource ? new Set<string>() : readAcknowledged());

  useEffect(() => {
    if (hasSnapshotSource) return;
    try {
      sessionStorage.setItem(ACKNOWLEDGED_KEY, JSON.stringify([...acknowledged]));
    } catch {
      // 禁用会话存储时，仅在页面打开期间保留标记。
    }
  }, [acknowledged]);

  function markAcknowledged(key: string, value: boolean) {
    setAcknowledged(prev => {
      const next = new Set(prev);
      if (value) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  return { acknowledged, setAcknowledged, markAcknowledged };
}

// 顶栏、队列和处置列表使用同一批数据。授权详情获取失败时仍应显示预警。
export function useAlerts({ acknowledged, setAcknowledged, markAcknowledged }: ReturnType<typeof useAcknowledgements>) {
  const queueQuery = useQueueData();
  const windowQuery = useWindowMatrix();
  const windowDetailsQuery = useWindowDetails();
  const deviceQuery = useDeviceStats();
  const overdueQuery = useOverdueItems();
  const queues = useMemo(() => [...queueQuery.data].sort((a, b) =>
    estimateWaitMinutes(b) - estimateWaitMinutes(a) || b.waiting - a.waiting
  ), [queueQuery.data]);
  const access = windowDetailsQuery.loading || windowDetailsQuery.error ? undefined : windowDetailsQuery.data;
  const alerts = useMemo(() => evaluateAlerts(
    queues, windowQuery.data, deviceQuery.data.devices, overdueQuery.data, access, deviceQuery.data.workOrders,
  ), [queues, windowQuery.data, deviceQuery.data, overdueQuery.data, access]);
  const state = combineQueries([queueQuery, windowQuery, deviceQuery, overdueQuery]);
  useEffect(() => {
    if (state.loading || state.error) return;
    const active = new Set(alerts.map(a => a.key));
    setAcknowledged(previous => {
      const retained = [...previous].filter(key => active.has(key));
      return retained.length === previous.size ? previous : new Set(retained);
    });
  }, [alerts, state.loading, state.error, setAcknowledged]);
  const pending = alerts.filter(a => !acknowledged.has(a.key));
  const reviewed = alerts.filter(a => acknowledged.has(a.key));

  return {
    queues, pending, reviewed, markAcknowledged, access,
    queueQuery, windowQuery, windowDetailsQuery, deviceQuery, overdueQuery,
    ...state,
  };
}

export type AlertState = ReturnType<typeof useAlerts>;
