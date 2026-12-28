import * as demo from './mock/data.ts';
import { countOpenWindows } from '../utils/alertEngine.ts';

export type DashboardData = typeof demo;
export interface Snapshot {
  generatedAt: number;
  data: DashboardData;
}

export const MAX_AGE_MS = 60_000;
const sections = Object.keys(demo) as (keyof DashboardData)[];

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// 旧接口沿用早期统计字段名。只补缺少的新字段，值和类型仍按当前契约校验。
function normalizeFields(data: Record<string, unknown>) {
  const result = { ...data };
  if (Array.isArray(data.serviceRecords)) {
    result.serviceRecords = data.serviceRecords.map(row =>
      record(row) && !('ticketNo' in row) ? { ...row, ticketNo: row.date } : row);
  }
  const stats = data.visitStatistics;
  if (record(stats) && record(stats.lastMonth) && record(stats.thisMonth)) {
    const { lastMonth, thisMonth } = stats;
    result.visitStatistics = {
      onlineRate: record(data.educationStats) ? data.educationStats.bachelor : undefined,
      ...stats,
      lastMonth: { online: lastMonth.infant, onSite: lastMonth.adult, ...lastMonth },
      thisMonth: { immediate: thisMonth.youth, committed: thisMonth.elderly, ...thisMonth },
    };
  }
  return result;
}

// 只使用样例的字段名与类型，不把示例值补入外部数据。
function check(value: unknown, sample: unknown, path: string): void {
  if (Array.isArray(sample)) {
    if (!Array.isArray(value)) throw new Error(path + ' 应为列表');
    value.forEach((item, i) => check(item, sample[0], path + '[' + i + ']'));
  } else if (record(sample)) {
    if (!record(value)) throw new Error(path + ' 应为对象');
    for (const [key, field] of Object.entries(sample)) {
      if ((key === 'elapsed' || key === 'item') && value[key] === undefined && 'business' in sample) continue;
      check(value[key], field, path + '.' + key);
    }
  } else if (typeof sample === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(path + ' 应为有效数字');
    // 同比、环比变化可为负，数量、用时和比率均不能为负。
    if (value < 0 && !/(trend|coord\[\d+\])$/i.test(path)) throw new Error(path + ' 不能为负数');
    if (value > 100 && /(Rate|Share|satisfaction|满意度|满意率|网办率)$/.test(path)) {
      throw new Error(path + ' 不能超过 100%');
    }
  } else if (typeof sample !== typeof value ||
    (typeof value === 'string' && /[<>]/.test(value))) {
    throw new Error(path + ' 格式不正确');
  }
}

function unique(items: string[], label: string) {
  if (items.some(i => !i.trim()) || new Set(items).size !== items.length) throw new Error(label + '缺失或重复');
}

export function parseSnapshot(input: unknown, now = Date.now()): Snapshot {
  if (!record(input) || !record(input.data) || typeof input.generatedAt !== 'number' ||
      !Number.isSafeInteger(input.generatedAt)) throw new Error('缺少快照数据或生成时间');
  if (now - input.generatedAt >= MAX_AGE_MS) throw new Error('数据已超过 60 秒未更新');
  if (input.generatedAt > now + 5000) throw new Error('快照时间晚于当前时间，请检查时钟');
  const data = normalizeFields(input.data);
  for (const key of sections) {
    if (key === 'siteDetails') {
      if (!record(data[key])) throw new Error('缺少网点详情');
      const sample = Object.values(demo.siteDetails)[0];
      for (const value of Object.values(data[key])) check(value, sample, key);
    } else {
      check(data[key], demo[key], key);
    }
  }
  const d = data as DashboardData;
  const { lastMonth, thisMonth } = d.visitStatistics;
  if (![lastMonth.online, lastMonth.onSite, thisMonth.immediate, thisMonth.committed].every(Number.isSafeInteger)) {
    throw new Error('办件量必须为整数');
  }
  if (!d.queueData.length || !d.windowMatrix.length || !d.deviceStats.devices.length) {
    throw new Error('队列、窗口或设备清单为空');
  }
  unique(d.windowMatrix.map(w => w.id), '窗口编号');
  unique(d.windowDetails.map(w => w.id), '窗口详情编号');
  unique(d.queueData.map(q => q.type), '业务名称');
  unique(d.deviceStats.devices.map(d => d.name), '设备名称');
  unique(d.overdueItems.map(o => o.id), '承诺件编号');
  unique(d.siteData.map(site => site.name), '网点名称');
  for (const w of d.windowMatrix) {
    if (!['busy', 'idle', 'paused', 'away'].includes(w.status) ||
        (w.elapsed !== undefined && (!Number.isFinite(w.elapsed) || w.elapsed < 0))) {
      throw new Error('窗口状态或办理时长无效');
    }
  }
  for (const q of d.queueData) {
    if (![q.waiting, q.openWindows].every(n => Number.isSafeInteger(n) && n >= 0) || q.avgMinutes <= 0) {
      throw new Error('队列人数、开放窗口数或办理时长无效');
    }
    if (q.openWindows !== countOpenWindows(d.windowMatrix, q.type)) {
      throw new Error(q.type + '的开放窗口数与窗口状态不一致');
    }
  }
  for (const s of d.siteData) {
    if (!['normal', 'busy', 'alert'].includes(s.status) || s.coord.length !== 2 ||
      Math.abs(s.coord[0]) > 180 || Math.abs(s.coord[1]) > 90 || s.waiting < 0 ||
      !Object.prototype.hasOwnProperty.call(d.siteDetails, s.name)) throw new Error('网点状态、坐标或详情无效');
  }
  if (d.deviceStats.devices.some(dev => !['online', 'offline', 'fault'].includes(dev.status) ||
      (dev.offlineMinutes !== undefined && (!Number.isFinite(dev.offlineMinutes) || dev.offlineMinutes < 0))) ||
      d.overdueItems.some(o => !['near', 'overdue'].includes(o.level))) throw new Error('设备或办件状态无效');
  return { generatedAt: input.generatedAt, data: d };
}

export async function fetchSnapshot(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, cache: 'no-store', mode: 'same-origin', redirect: 'error' });
  if (!response.ok) throw new Error('数据服务返回 HTTP ' + response.status);
  return parseSnapshot(await response.json());
}
