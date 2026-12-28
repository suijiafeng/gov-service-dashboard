import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { combineQueries, useQueueData, useWindowMatrix, useDeviceStats, useOverdueItems, useWindowDetails } from './useData';
import { estimateWaitMinutes, evaluateAlerts, type AlertItem } from '../utils/alertEngine';
import { formatTimeOnly, type DisposalLogEntry } from '../utils/shiftBriefing';
import { hasSnapshotSource } from './SnapshotProvider';

const ACKNOWLEDGED_KEY = 'gov-dashboard:acknowledged-alerts:v1';
const DISPOSAL_LOG_KEY = 'gov-dashboard:disposal-log:v1';
const URGED_KEY = 'gov-dashboard:urged-overdue:v1';
const MAX_DISPOSAL_LOG = 50;

function readStringSet(storageKey: string): Set<string> {
  try {
    const entries: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]');
    return new Set(Array.isArray(entries) ? entries.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

function isDisposalLogEntry(value: unknown): value is DisposalLogEntry {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.time === 'string' &&
    (item.action === 'ack' || item.action === 'restore' || item.action === 'urge') &&
    (item.source === '排队' || item.source === '设备' || item.source === '时效') &&
    typeof item.message === 'string'
  );
}

function readDisposalLog(): DisposalLogEntry[] {
  try {
    const entries: unknown = JSON.parse(sessionStorage.getItem(DISPOSAL_LOG_KEY) ?? '[]');
    return Array.isArray(entries) ? entries.filter(isDisposalLogEntry).slice(0, MAX_DISPOSAL_LOG) : [];
  } catch {
    return [];
  }
}

// 快照中断时面板会卸载。知悉、督办与值班操作记录随页面保留，外部数据不写入演示会话。
export function useAcknowledgements() {
  const [acknowledged, setAcknowledged] = useState(() => hasSnapshotSource ? new Set<string>() : readStringSet(ACKNOWLEDGED_KEY));
  const [urged, setUrged] = useState(() => hasSnapshotSource ? new Set<string>() : readStringSet(URGED_KEY));
  const [disposalLog, setDisposalLog] = useState<DisposalLogEntry[]>(() => hasSnapshotSource ? [] : readDisposalLog());
  const urgedRef = useRef(urged);
  urgedRef.current = urged;

  useEffect(() => {
    if (hasSnapshotSource) return;
    try {
      sessionStorage.setItem(ACKNOWLEDGED_KEY, JSON.stringify([...acknowledged]));
    } catch {
      // 禁用会话存储时，仅在页面打开期间保留标记。
    }
  }, [acknowledged]);

  useEffect(() => {
    if (hasSnapshotSource) return;
    try {
      sessionStorage.setItem(URGED_KEY, JSON.stringify([...urged]));
    } catch {
      // 禁用会话存储时，仅在页面打开期间保留督办状态。
    }
  }, [urged]);

  useEffect(() => {
    if (hasSnapshotSource) return;
    try {
      sessionStorage.setItem(DISPOSAL_LOG_KEY, JSON.stringify(disposalLog));
    } catch {
      // 禁用会话存储时，仅在页面打开期间保留记录。
    }
  }, [disposalLog]);

  const recordAction = useCallback((
    action: DisposalLogEntry['action'],
    source: DisposalLogEntry['source'],
    message: string,
  ) => {
    const now = new Date();
    const entry: DisposalLogEntry = {
      id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
      time: formatTimeOnly(now),
      action,
      source,
      message,
    };
    setDisposalLog(prev => [entry, ...prev].slice(0, MAX_DISPOSAL_LOG));
  }, []);

  const markAcknowledged = useCallback((
    key: string,
    value: boolean,
    meta?: Pick<AlertItem, 'source' | 'message'>,
  ) => {
    setAcknowledged(prev => {
      const next = new Set(prev);
      if (value) next.add(key);
      else next.delete(key);
      return next;
    });
    if (meta) {
      recordAction(value ? 'ack' : 'restore', meta.source, meta.message);
    }
  }, [recordAction]);

  const markUrged = useCallback((item: { id: string; item: string; window: string }) => {
    if (hasSnapshotSource || urgedRef.current.has(item.id)) return;
    const next = new Set(urgedRef.current);
    next.add(item.id);
    urgedRef.current = next;
    setUrged(next);
    recordAction('urge', '时效', `${item.item}（${item.window}）`);
  }, [recordAction]);

  return { acknowledged, setAcknowledged, markAcknowledged, urged, markUrged, disposalLog, recordAction };
}

// 顶栏、队列和处置列表使用同一批数据。授权详情获取失败时仍应显示预警。
export function useAlerts({
  acknowledged,
  setAcknowledged,
  markAcknowledged,
  urged,
  markUrged,
  disposalLog,
  recordAction,
}: ReturnType<typeof useAcknowledgements>) {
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
    queues, pending, reviewed, markAcknowledged, urged, markUrged, disposalLog, recordAction, access,
    queueQuery, windowQuery, windowDetailsQuery, deviceQuery, overdueQuery,
    ...state,
  };
}

export type AlertState = ReturnType<typeof useAlerts>;
