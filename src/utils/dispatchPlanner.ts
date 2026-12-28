import {
  estimateWaitMinutes,
  queueLevel,
  QUEUE_THRESHOLDS,
  type AlertLevel,
  type QueueItem,
  type WindowItem,
} from './alertEngine.ts';

export const WINDOW_OVERTIME_MINUTES = 20;

export type WindowStatusFilter = 'all' | 'idle' | 'overtime' | 'closed';

export interface WindowMatrixEntry extends WindowItem {
  item?: string;
  elapsed?: number;
}

export interface WindowAccessEntry {
  id: string;
  authorizedBusinesses: string[];
  staff?: string;
}

export interface HallLoadSummary {
  total: number;
  open: number;
  busy: number;
  idle: number;
  paused: number;
  away: number;
  closed: number;
  overtime: number;
  utilizationRate: number;
}

export interface CandidateWindow {
  id: string;
  business: string;
  status: WindowItem['status'];
  staff?: string;
  crossBusiness: boolean;
}

export interface OvertimeWindowInfo {
  id: string;
  business: string;
  elapsed: number;
  item?: string;
  staff?: string;
}

export interface QueueCapacityPlan {
  business: string;
  waiting: number;
  openWindows: number;
  avgMinutes: number;
  currentWait: number;
  level: AlertLevel | null;
  idleCandidates: CandidateWindow[];
  recallCandidates: CandidateWindow[];
  overtimeWindows: OvertimeWindowInfo[];
  accessIncomplete: boolean;
  waitWithOneMore: number | null;
  savedMinutesWithOneMore: number | null;
  extraWindowsForYellowWait: number | null;
  extraWindowsForNormalWait: number | null;
  waitingExceedsRedCount: boolean;
  waitingExceedsYellowCount: boolean;
}

export function isWindowOvertime(w: Pick<WindowMatrixEntry, 'status' | 'elapsed'>): boolean {
  return (
    w.status === 'busy' &&
    typeof w.elapsed === 'number' &&
    Number.isFinite(w.elapsed) &&
    w.elapsed > WINDOW_OVERTIME_MINUTES
  );
}

export function matchesWindowFilter(w: WindowMatrixEntry, filter: WindowStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'idle') return w.status === 'idle';
  if (filter === 'overtime') return isWindowOvertime(w);
  return w.status === 'paused' || w.status === 'away';
}

export function filterWindowsByStatus<T extends WindowMatrixEntry>(windows: T[], filter: WindowStatusFilter): T[] {
  return windows.filter(w => matchesWindowFilter(w, filter));
}

export function summarizeHallLoad(windows: WindowMatrixEntry[]): HallLoadSummary {
  let busy = 0;
  let idle = 0;
  let paused = 0;
  let away = 0;
  let overtime = 0;

  for (const w of windows) {
    if (w.status === 'busy') {
      busy += 1;
      if (isWindowOvertime(w)) overtime += 1;
    } else if (w.status === 'idle') {
      idle += 1;
    } else if (w.status === 'paused') {
      paused += 1;
    } else if (w.status === 'away') {
      away += 1;
    }
  }

  const open = busy + idle;
  const closed = paused + away;
  const utilizationRate = open > 0 ? Math.round((busy / open) * 1000) / 10 : 0;

  return {
    total: windows.length,
    open,
    busy,
    idle,
    paused,
    away,
    closed,
    overtime,
    utilizationRate,
  };
}

// 计算将预计等待时长（四舍五入口径）压至目标阈值内所需的最少增开窗口数。
// 使用安全闭式估算加有界微调，防止极大工作量下浮点精度失真导致死循环或返回 Infinity/NaN。
export function extraWindowsForMaxWait(
  waiting: number,
  avgMinutes: number,
  openWindows: number,
  maxMinutes: number,
): number | null {
  if (
    !Number.isFinite(waiting) ||
    !Number.isFinite(avgMinutes) ||
    !Number.isFinite(openWindows) ||
    !Number.isFinite(maxMinutes) ||
    waiting < 0 ||
    avgMinutes <= 0 ||
    openWindows < 0 ||
    maxMinutes < 0
  ) {
    return null;
  }
  if (waiting === 0) return 0;

  const workload = waiting * avgMinutes;
  if (!Number.isFinite(workload)) return null;

  const divisor = maxMinutes + 0.5;
  const rawTarget = workload / divisor;
  if (!Number.isFinite(rawTarget) || rawTarget >= Number.MAX_SAFE_INTEGER) return null;

  let target = Math.max(1, Math.floor(rawTarget) + 1);
  if (!Number.isSafeInteger(target)) return null;

  // 处理浮点边界：最多微调 4 步，确保绝不死循环
  for (let i = 0; i < 4 && target > 1; i += 1) {
    if (Math.round(workload / (target - 1)) <= maxMinutes) {
      target -= 1;
    } else {
      break;
    }
  }
  for (let i = 0; i < 4 && Math.round(workload / target) > maxMinutes; i += 1) {
    const next = target + 1;
    if (next === target || !Number.isSafeInteger(next)) return null;
    target = next;
  }

  if (!Number.isSafeInteger(target) || Math.round(workload / target) > maxMinutes) {
    return null;
  }

  const safeOpen = Math.floor(openWindows);
  return Math.max(0, target - safeOpen);
}

function compareCandidates(a: CandidateWindow, b: CandidateWindow): number {
  if (a.crossBusiness !== b.crossBusiness) return a.crossBusiness ? 1 : -1;
  return a.id.localeCompare(b.id, 'zh-CN');
}

export function listOvertimeWindows(
  windows: WindowMatrixEntry[],
  access?: WindowAccessEntry[],
): OvertimeWindowInfo[] {
  const detailsById = new Map((access ?? []).map(item => [item.id, item]));
  return windows
    .filter(isWindowOvertime)
    .map(w => ({
      id: w.id,
      business: w.business,
      elapsed: w.elapsed!,
      item: w.item,
      staff: detailsById.get(w.id)?.staff,
    }))
    .sort((a, b) => b.elapsed - a.elapsed || a.id.localeCompare(b.id, 'zh-CN'));
}

export function analyzeQueueCapacity(
  queue: QueueItem,
  windows: WindowMatrixEntry[],
  access?: WindowAccessEntry[],
): QueueCapacityPlan {
  const validInputs =
    Number.isFinite(queue.waiting) &&
    queue.waiting >= 0 &&
    Number.isFinite(queue.avgMinutes) &&
    queue.avgMinutes > 0 &&
    Number.isFinite(queue.openWindows) &&
    queue.openWindows >= 0;

  const currentWait = validInputs ? estimateWaitMinutes(queue) : Number.NaN;
  const level = validInputs ? queueLevel(queue) : null;

  let waitWithOneMore: number | null = null;
  if (validInputs) {
    if (queue.waiting === 0) {
      waitWithOneMore = 0;
    } else {
      const nextOpen = queue.openWindows + 1;
      if (Number.isFinite(nextOpen) && nextOpen > queue.openWindows) {
        const estimated = estimateWaitMinutes({ ...queue, openWindows: nextOpen });
        waitWithOneMore = Number.isFinite(estimated) ? estimated : null;
      }
    }
  }

  const savedMinutesWithOneMore =
    waitWithOneMore !== null && Number.isFinite(currentWait)
      ? Math.max(0, currentWait - waitWithOneMore)
      : null;

  const grants = access ? new Map(access.map(item => [item.id, item])) : null;
  const idleCandidates: CandidateWindow[] = [];
  const recallCandidates: CandidateWindow[] = [];
  let accessIncomplete = grants === null;

  for (const w of windows) {
    if (w.status !== 'idle' && w.status !== 'paused' && w.status !== 'away') continue;
    if (!grants) continue;
    const entry = grants.get(w.id);
    if (!entry) {
      accessIncomplete = true;
      continue;
    }
    if (!entry.authorizedBusinesses.includes(queue.type)) continue;
    const candidate: CandidateWindow = {
      id: w.id,
      business: w.business,
      status: w.status,
      staff: entry.staff,
      crossBusiness: w.business !== queue.type,
    };
    if (w.status === 'idle') idleCandidates.push(candidate);
    else recallCandidates.push(candidate);
  }

  idleCandidates.sort(compareCandidates);
  recallCandidates.sort(compareCandidates);

  const overtimeWindows = listOvertimeWindows(
    windows.filter(w => w.business === queue.type),
    access,
  );

  return {
    business: queue.type,
    waiting: queue.waiting,
    openWindows: queue.openWindows,
    avgMinutes: queue.avgMinutes,
    currentWait,
    level,
    idleCandidates,
    recallCandidates,
    overtimeWindows,
    accessIncomplete,
    waitWithOneMore,
    savedMinutesWithOneMore,
    extraWindowsForYellowWait: extraWindowsForMaxWait(
      queue.waiting,
      queue.avgMinutes,
      queue.openWindows,
      QUEUE_THRESHOLDS.redMinutes,
    ),
    extraWindowsForNormalWait: extraWindowsForMaxWait(
      queue.waiting,
      queue.avgMinutes,
      queue.openWindows,
      QUEUE_THRESHOLDS.yellowMinutes,
    ),
    waitingExceedsRedCount: validInputs && queue.waiting > QUEUE_THRESHOLDS.redWaiting,
    waitingExceedsYellowCount: validInputs && queue.waiting > QUEUE_THRESHOLDS.yellowWaiting,
  };
}
