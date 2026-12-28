// 告警规则引擎：根据队列 / 设备 / 承诺件状态计算预警，阈值可配置（各地考核口径不同）

export interface QueueItem {
  type: string;
  waiting: number;
  avgMinutes: number;
  openWindows: number;
}

export interface WindowItem {
  id: string;
  business: string;
  status: 'busy' | 'idle' | 'paused' | 'away';
}

export interface DeviceItem {
  name: string;
  type: string;
  status: 'online' | 'offline' | 'fault';
  offlineMinutes?: number;
}

export interface OverdueItem {
  id: string;
  item: string;
  window: string;
  deadlineText: string;
  level: 'overdue' | 'near';
}

export type AlertLevel = 'red' | 'yellow';

export interface AlertItem {
  key: string;
  level: AlertLevel;
  source: '排队' | '设备' | '时效';
  message: string;
  suggestion?: string;
}

// 阈值配置（对应《产品重构方案》第 7 节指标字典）
export const QUEUE_THRESHOLDS = {
  yellowWaiting: 20,
  redWaiting: 35,
  yellowMinutes: 30,
  redMinutes: 45,
};

export function countOpenWindows(windows: WindowItem[], business: string): number {
  return windows.filter(w => w.business === business && (w.status === 'busy' || w.status === 'idle')).length;
}

// 预计等待时长 = 队列长度 × 近期平均办理时长 ÷ 开放窗口数
export function estimateWaitMinutes(q: QueueItem): number {
  if (q.waiting === 0) return 0;
  if (q.openWindows <= 0) return Number.POSITIVE_INFINITY;
  return Math.round((q.waiting * q.avgMinutes) / q.openWindows);
}

export function queueLevel(q: QueueItem): AlertLevel | null {
  const wait = estimateWaitMinutes(q);
  if (q.waiting > QUEUE_THRESHOLDS.redWaiting || wait > QUEUE_THRESHOLDS.redMinutes) return 'red';
  if (q.waiting > QUEUE_THRESHOLDS.yellowWaiting || wait > QUEUE_THRESHOLDS.yellowMinutes) return 'yellow';
  return null;
}

type DeviceOrder = { id: string; device: string; status: string; time?: string };

export function currentDeviceOrder(orders: DeviceOrder[], device: string) {
  let current: DeviceOrder | undefined;
  for (const order of orders) {
    if (order.device !== device || ['已完成', '已关闭', '已取消', '已结单'].includes(order.status)) continue;
    if (!current || (order.time ?? '') > (current.time ?? '')) current = order;
  }
  return current;
}

export function evaluateAlerts(
  queues: QueueItem[],
  windows: WindowItem[],
  devices: DeviceItem[],
  overdue: OverdueItem[],
  workOrders: DeviceOrder[] = [],
): AlertItem[] {
  const alerts: AlertItem[] = [];

  const idleWindows = windows.filter(w => w.status === 'idle');

  for (const q of queues) {
    const level = queueLevel(q);
    if (!level) continue;
    const wait = estimateWaitMinutes(q);
    const estimate = Number.isFinite(wait) ? `预计等待 ${wait} 分钟` : '暂无开放窗口';
    let suggestion: string | undefined;
    if (level === 'red') {
      const candidate = idleWindows.find(w => w.business !== q.type);
      suggestion = candidate
        ? `建议将空闲的 ${candidate.id} 号窗（${candidate.business}）切换为「${q.type}」业务`
        : `暂无空闲窗口，建议启用备用窗口或引导市民自助/网办`;
    }
    alerts.push({
      key: `queue-${q.type}-${level}${q.openWindows === 0 ? '-closed' : ''}`,
      level,
      source: '排队',
      message: `「${q.type}」积压 ${q.waiting} 人，${estimate}`,
      suggestion,
    });
  }

  for (const d of devices) {
    if (d.status === 'online') continue;
    const order = currentDeviceOrder(workOrders, d.name);
    const level = d.status === 'fault' || (d.offlineMinutes ?? 0) > 30 ? 'red' : 'yellow';
    alerts.push({
      key: `device-${d.name}-${d.status}-${level}-${order?.id ?? ''}`,
      level,
      source: '设备',
      message: `${d.name} ${d.status === 'fault' ? '故障' : '离线'}${d.offlineMinutes ? ` ${d.offlineMinutes} 分钟` : ''}`,
      suggestion: order ? `运维工单${order.status}` : undefined,
    });
  }

  for (const o of overdue) {
    if (o.level !== 'overdue') continue;
    alerts.push({
      key: `overdue-${o.id}`,
      level: 'red',
      source: '时效',
      message: `承诺件「${o.item}」已超期（${o.window}）`,
      suggestion: '请立即督办责任窗口',
    });
  }

  // 红色优先
  return alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1));
}
