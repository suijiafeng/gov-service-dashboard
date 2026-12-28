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

interface WindowAccess {
  id: string;
  authorizedBusinesses: string[];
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
  business?: string;
  deviceName?: string;
  overdueId?: string;
}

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

export function diversionPlan(business: string, windows: WindowItem[], access: WindowAccess[]) {
  const idle = windows.filter(w => w.status === 'idle');
  const grants = new Map(access.map(d => [d.id, d.authorizedBusinesses]));
  const authorized = idle.filter(w => grants.get(w.id)?.includes(business));
  const candidate = authorized.find(w => w.business === business) ?? authorized[0];
  if (candidate) return { windowId: candidate.id, advice: `可联系空闲的 ${candidate.id} 号窗口分流` };
  const advice = idle.some(w => !grants.has(w.id))
    ? '部分窗口的授权信息暂不可用，请先核实可受理业务'
    : '暂无可受理该业务的空闲窗口';
  return { windowId: undefined, advice };
}

export function diversionAdvice(business: string, windows: WindowItem[], access: WindowAccess[]) {
  return diversionPlan(business, windows, access).advice;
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
  access: WindowAccess[] = [],
  workOrders: DeviceOrder[] = [],
): AlertItem[] {
  const alerts: AlertItem[] = [];

  for (const q of queues) {
    const level = queueLevel(q);
    if (!level) continue;
    const wait = estimateWaitMinutes(q);
    const estimate = q.openWindows <= 0
      ? '暂无开放窗口'
      : Number.isFinite(wait)
        ? `预计等待 ${wait} 分钟`
        : '超出可估算范围';
    alerts.push({
      key: `queue-${q.type}-${level}${q.openWindows === 0 ? '-closed' : ''}`,
      level,
      source: '排队',
      business: q.type,
      message: `${q.type} · ${q.waiting} 人排队，${estimate}`,
      suggestion: level === 'red' ? diversionAdvice(q.type, windows, access) : undefined,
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
      deviceName: d.name,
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
      overdueId: o.id,
      message: `${o.item} · ${o.deadlineText}（${o.window}）`,
    });
  }

  // 红色优先
  return alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1));
}
