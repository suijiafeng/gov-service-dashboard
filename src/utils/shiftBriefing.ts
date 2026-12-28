import {
  currentDeviceOrder,
  estimateWaitMinutes,
  QUEUE_THRESHOLDS,
  type AlertItem,
  type DeviceItem,
  type OverdueItem,
  type QueueItem,
} from './alertEngine.ts';
import {
  analyzeQueueCapacity,
  listOvertimeWindows,
  summarizeHallLoad,
  WINDOW_OVERTIME_MINUTES,
  type HallLoadSummary,
  type OvertimeWindowInfo,
  type QueueCapacityPlan,
  type WindowAccessEntry,
  type WindowMatrixEntry,
} from './dispatchPlanner.ts';

export interface DisposalLogEntry {
  id: string;
  time: string;
  action: 'ack' | 'restore' | 'urge';
  source: '排队' | '设备' | '时效';
  message: string;
}

export interface DeviceWorkOrder {
  id: string;
  device: string;
  status: string;
  time: string;
}

export interface OverdueBriefItem extends OverdueItem {
  currentStep?: string;
  stepOwner?: string;
  delayReason?: string;
}

export interface BadReviewBriefItem {
  time: string;
  window: string;
  item: string;
  reason: string;
}

export interface SiteBriefInput {
  name: string;
  status: 'normal' | 'busy' | 'alert';
  waiting: number;
}

export interface SiteDetailBriefInput {
  openWindows: number;
  totalWindows: number;
  dutyPhone: string;
}

export interface ShiftBriefingInput {
  generatedAt: number | null;
  now?: Date;
  queues: QueueItem[];
  windows: WindowMatrixEntry[];
  windowDetails?: WindowAccessEntry[];
  pendingAlerts: AlertItem[];
  reviewedAlerts: AlertItem[];
  overdueItems: OverdueBriefItem[];
  urgedIds?: ReadonlySet<string>;
  devices: DeviceItem[];
  workOrders: DeviceWorkOrder[];
  efficiency?: {
    onTimeRate: number;
    immediateRate: number;
    avgProcessMinutes: number;
    todayAccepted: number;
  };
  satisfaction?: {
    todayRate: number;
    weekRate: number;
    badReviews: BadReviewBriefItem[];
  };
  sites?: SiteBriefInput[];
  siteDetails?: Record<string, SiteDetailBriefInput>;
  disposalLog?: DisposalLogEntry[];
}

export interface AbnormalDeviceBrief {
  name: string;
  type: string;
  status: 'offline' | 'fault';
  offlineMinutes?: number;
  order?: DeviceWorkOrder;
}

export interface AbnormalSiteBrief {
  name: string;
  status: 'alert' | 'busy';
  waiting: number;
  openWindows?: number;
  totalWindows?: number;
  dutyPhone?: string;
}

export interface ShiftBriefing {
  meta: {
    title: string;
    generatedAtText: string;
    sourceLabel: string;
    isSnapshot: boolean;
    accessAvailable: boolean;
    sitesAvailable: boolean;
  };
  overview: {
    totalWaiting: number;
    longestQueue: { business: string; wait: number; openWindows: number } | null;
    hallLoad: HallLoadSummary;
    pendingAlertCount: number;
    redAlertCount: number;
    reviewedAlertCount: number;
    onlineDeviceCount: number;
    totalDeviceCount: number;
    deviceOnlineRate: number | null;
    overdueCount: number;
    nearDueCount: number;
    badReviewCount: number;
    abnormalSiteCount: number;
    efficiency?: ShiftBriefingInput['efficiency'];
    todaySatisfactionRate?: number;
  };
  congestedQueues: QueueCapacityPlan[];
  overtimeWindows: OvertimeWindowInfo[];
  pendingAlerts: AlertItem[];
  reviewedAlerts: AlertItem[];
  overdueItems: Array<OverdueBriefItem & { urged: boolean }>;
  abnormalDevices: AbnormalDeviceBrief[];
  badReviews: BadReviewBriefItem[];
  abnormalSites: AbnormalSiteBrief[];
  disposalLog: DisposalLogEntry[];
}

export interface BriefingFormatOptions {
  includeSites?: boolean;
  includeHistory?: boolean;
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

export function formatDateTime(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function formatTimeOnly(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function buildBriefingFilename(now: Date = new Date()): string {
  return `hangzhou-hall-brief-${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}.md`;
}

export function sanitizeSingleLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim();
}

export function escapeMdInline(text: string): string {
  return sanitizeSingleLine(text).replace(/([\\`*_{}[\]|])/g, '\\$1');
}

export function escapeMdTableCell(text: string): string {
  return escapeMdInline(text);
}

export function formatMdCodeSpan(text: string, inTable = false): string {
  let clean = sanitizeSingleLine(text);
  if (inTable) {
    clean = clean.replace(/\|/g, '\\|');
  }
  const matches = clean.match(/`+/g);
  const longestRun = matches ? Math.max(...matches.map(m => m.length)) : 0;
  const fence = '`'.repeat(longestRun + 1);
  const needsPadding = clean.startsWith('`') || clean.endsWith('`') || (clean.startsWith(' ') && clean.endsWith(' '));
  return needsPadding ? `${fence} ${clean} ${fence}` : `${fence}${clean}${fence}`;
}

function formatWindowStatusLabel(status: 'paused' | 'away'): string {
  return status === 'paused' ? '暂停' : '离席';
}

function formatWaitText(wait: number, openWindows: number): string {
  if (openWindows <= 0) return '暂无开放窗口';
  if (Number.isFinite(wait)) return `预计约 ${wait} 分钟`;
  return '等待时长超出可估算范围';
}

export function buildShiftBriefing(input: ShiftBriefingInput): ShiftBriefing {
  const now = input.now ?? new Date();
  const sortedQueues = [...input.queues].sort(
    (a, b) => estimateWaitMinutes(b) - estimateWaitMinutes(a) || b.waiting - a.waiting,
  );
  const hallLoad = summarizeHallLoad(input.windows);
  const totalWaiting = sortedQueues.reduce((sum, q) => sum + q.waiting, 0);
  const topWaiting = sortedQueues.find(q => q.waiting > 0);
  const longestQueue = topWaiting
    ? { business: topWaiting.type, wait: estimateWaitMinutes(topWaiting), openWindows: topWaiting.openWindows }
    : null;

  const congestedQueues = sortedQueues
    .map(q => analyzeQueueCapacity(q, input.windows, input.windowDetails))
    .filter(plan => plan.level !== null)
    .sort((a, b) => {
      if (a.level !== b.level) return a.level === 'red' ? -1 : 1;
      const waitDiff = b.currentWait - a.currentWait;
      if (Number.isFinite(waitDiff) && waitDiff !== 0) return waitDiff;
      if (!Number.isFinite(a.currentWait) && Number.isFinite(b.currentWait)) return -1;
      if (Number.isFinite(a.currentWait) && !Number.isFinite(b.currentWait)) return 1;
      return b.waiting - a.waiting;
    });

  const overtimeWindows = listOvertimeWindows(input.windows, input.windowDetails);
  const urgedSet = input.urgedIds ?? new Set<string>();
  const overdueItems = input.overdueItems.map(item => ({
    ...item,
    urged: urgedSet.has(item.id),
  }));

  const onlineDeviceCount = input.devices.filter(d => d.status === 'online').length;
  const totalDeviceCount = input.devices.length;
  const deviceOnlineRate =
    totalDeviceCount > 0 ? Math.round((onlineDeviceCount / totalDeviceCount) * 1000) / 10 : null;

  const abnormalDevices: AbnormalDeviceBrief[] = input.devices
    .filter((d): d is DeviceItem & { status: 'offline' | 'fault' } => d.status !== 'online')
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'fault' ? -1 : 1;
      return (b.offlineMinutes ?? 0) - (a.offlineMinutes ?? 0);
    })
    .map(d => {
      const order = currentDeviceOrder(input.workOrders, d.name) as DeviceWorkOrder | undefined;
      return {
        name: d.name,
        type: d.type,
        status: d.status,
        offlineMinutes: d.offlineMinutes,
        order,
      };
    });

  const badReviews = input.satisfaction?.badReviews ?? [];

  const abnormalSites: AbnormalSiteBrief[] = (input.sites ?? [])
    .filter((s): s is SiteBriefInput & { status: 'alert' | 'busy' } => s.status !== 'normal')
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'alert' ? -1 : 1;
      return b.waiting - a.waiting;
    })
    .map(s => {
      const detail = input.siteDetails?.[s.name];
      return {
        name: s.name,
        status: s.status,
        waiting: s.waiting,
        openWindows: detail?.openWindows,
        totalWindows: detail?.totalWindows,
        dutyPhone: detail?.dutyPhone,
      };
    });

  const isSnapshot = input.generatedAt !== null;
  const sourceLabel = isSnapshot
    ? `实时快照（更新于 ${formatTimeOnly(new Date(input.generatedAt!))}）`
    : '本地模拟数据';

  return {
    meta: {
      title: '杭州市政务服务中心 · 值班态势简报',
      generatedAtText: formatDateTime(now),
      sourceLabel,
      isSnapshot,
      accessAvailable: Array.isArray(input.windowDetails),
      sitesAvailable: Array.isArray(input.sites),
    },
    overview: {
      totalWaiting,
      longestQueue,
      hallLoad,
      pendingAlertCount: input.pendingAlerts.length,
      redAlertCount: input.pendingAlerts.filter(a => a.level === 'red').length,
      reviewedAlertCount: input.reviewedAlerts.length,
      onlineDeviceCount,
      totalDeviceCount,
      deviceOnlineRate,
      overdueCount: overdueItems.filter(o => o.level === 'overdue').length,
      nearDueCount: overdueItems.filter(o => o.level === 'near').length,
      badReviewCount: badReviews.length,
      abnormalSiteCount: abnormalSites.length,
      efficiency: input.efficiency,
      todaySatisfactionRate: input.satisfaction?.todayRate,
    },
    congestedQueues,
    overtimeWindows,
    pendingAlerts: input.pendingAlerts,
    reviewedAlerts: input.reviewedAlerts,
    overdueItems,
    abnormalDevices,
    badReviews,
    abnormalSites,
    disposalLog: input.disposalLog ?? [],
  };
}

function describeQueuePlanLines(plan: QueueCapacityPlan, escape: (s: string) => string): string[] {
  const lines: string[] = [];
  if (plan.idleCandidates.length > 0) {
    const ids = plan.idleCandidates
      .map(w => `${escape(w.id)} 号窗${w.crossBusiness ? `（${escape(w.business)}跨业务授权）` : ''}`)
      .join('、');
    lines.push(`可分流空闲窗口：${ids}`);
  }
  if (plan.recallCandidates.length > 0) {
    const ids = plan.recallCandidates
      .map(w => `${escape(w.id)} 号窗（${formatWindowStatusLabel(w.status as 'paused' | 'away')}）`)
      .join('、');
    lines.push(`可复开停办窗口：${ids}`);
  }
  if (plan.idleCandidates.length === 0 && plan.recallCandidates.length === 0) {
    lines.push(plan.accessIncomplete ? '窗口授权信息暂不可用，请先核实可受理业务' : '暂无可受理该业务的空闲或停办窗口');
  }

  const impactParts: string[] = [];
  if (plan.waitWithOneMore !== null && Number.isFinite(plan.waitWithOneMore)) {
    impactParts.push(`+1 窗预计等待约 ${plan.waitWithOneMore} 分钟`);
  } else {
    impactParts.push('+1 窗预计等待超出可估算范围');
  }
  if (plan.level === 'red') {
    if (plan.extraWindowsForYellowWait !== null && plan.extraWindowsForYellowWait > 0) {
      impactParts.push(`等待压至 ${QUEUE_THRESHOLDS.redMinutes} 分钟内需增开 ${plan.extraWindowsForYellowWait} 窗`);
    } else if (plan.extraWindowsForYellowWait === null && plan.waiting > 0) {
      impactParts.push(`等待压至 ${QUEUE_THRESHOLDS.redMinutes} 分钟内所需增窗数超出可测算范围`);
    }
  } else if (plan.level === 'yellow') {
    if (plan.extraWindowsForNormalWait !== null && plan.extraWindowsForNormalWait > 0) {
      impactParts.push(`等待压至 ${QUEUE_THRESHOLDS.yellowMinutes} 分钟内需增开 ${plan.extraWindowsForNormalWait} 窗`);
    } else if (plan.extraWindowsForNormalWait === null && plan.waiting > 0) {
      impactParts.push(`等待压至 ${QUEUE_THRESHOLDS.yellowMinutes} 分钟内所需增窗数超出可测算范围`);
    }
  }
  if (plan.waitingExceedsRedCount) {
    impactParts.push(`当前排队已超 ${QUEUE_THRESHOLDS.redWaiting} 人红色阈值`);
  }
  lines.push(`增窗测算：${impactParts.join('；')}`);

  if (plan.overtimeWindows.length > 0) {
    const details = plan.overtimeWindows
      .map(w => `${escape(w.id)} 号窗（${w.item ? `${escape(w.item)}，` : ''}已办理 ${w.elapsed} 分钟）`)
      .join('、');
    lines.push(`单件超时窗口：${details}`);
  }
  return lines;
}

function actionLabel(action: DisposalLogEntry['action']): string {
  if (action === 'ack') return '标记已知悉';
  if (action === 'restore') return '恢复待确认';
  return '模拟发送督办';
}

export function formatBriefingText(brief: ShiftBriefing, options: BriefingFormatOptions = {}): string {
  const { includeSites = true, includeHistory = true } = options;
  const { overview, meta } = brief;
  const load = overview.hallLoad;
  const clean = sanitizeSingleLine;
  const lines: string[] = [
    `【${meta.title}】`,
    `生成时间：${meta.generatedAtText}`,
    `数据来源：${meta.sourceLabel}`,
    '',
    '一、大厅总体态势',
  ];

  const longestText = overview.longestQueue
    ? overview.longestQueue.openWindows <= 0
      ? `（未开窗有排队：${clean(overview.longestQueue.business)}）`
      : Number.isFinite(overview.longestQueue.wait)
        ? `（最久：${clean(overview.longestQueue.business)} 约 ${overview.longestQueue.wait} 分钟）`
        : `（最久：${clean(overview.longestQueue.business)}，等待时长超出可估算范围）`
    : '（当前无排队）';
  lines.push(`- 正在排队：${overview.totalWaiting} 人${longestText}`);
  lines.push(
    `- 窗口运行：开放 ${load.open}/${load.total} 个（办理中 ${load.busy}、空闲 ${load.idle}、暂停 ${load.paused}、离席 ${load.away}，负荷率 ${load.utilizationRate}%，超时>${WINDOW_OVERTIME_MINUTES}分钟 ${load.overtime} 个）`,
  );
  lines.push(
    `- 预警处置：待确认 ${overview.pendingAlertCount} 条（紧急 ${overview.redAlertCount} 条），已知悉 ${overview.reviewedAlertCount} 条`,
  );
  if (overview.totalDeviceCount === 0) {
    lines.push('- 设备运行：暂无设备监测数据');
  } else {
    lines.push(
      `- 设备运行：在线 ${overview.onlineDeviceCount}/${overview.totalDeviceCount} 台（${overview.deviceOnlineRate}%），异常 ${brief.abnormalDevices.length} 台`,
    );
  }
  if (overview.efficiency || overview.todaySatisfactionRate != null) {
    const parts: string[] = [];
    if (overview.efficiency) {
      parts.push(`按期办结率 ${overview.efficiency.onTimeRate}%`);
      parts.push(`今日受理 ${overview.efficiency.todayAccepted.toLocaleString('zh-CN')} 件`);
    }
    if (overview.todaySatisfactionRate != null) {
      parts.push(`今日满意率 ${overview.todaySatisfactionRate}%（差评待整改 ${overview.badReviewCount} 条）`);
    }
    lines.push(`- 办件与服务：${parts.join('，')}`);
  }

  lines.push('', '二、重点队列与调度测算');
  if (brief.congestedQueues.length === 0) {
    lines.push('- 当前各业务队列运行平稳，无积压预警。');
  } else {
    brief.congestedQueues.forEach((plan, index) => {
      const waitText = formatWaitText(plan.currentWait, plan.openWindows);
      const badge = plan.level === 'red' ? '红' : '黄';
      lines.push(`${index + 1}. [${badge}] ${clean(plan.business)}：${plan.waiting} 人排队，开放 ${plan.openWindows} 窗，${waitText}`);
      for (const detailLine of describeQueuePlanLines(plan, clean)) {
        lines.push(`   · ${detailLine}`);
      }
    });
  }

  lines.push('', '三、设备异常、时效与差评关注');
  if (overview.totalDeviceCount === 0) {
    lines.push('- 设备状态：暂无设备监测数据。');
  } else if (brief.abnormalDevices.length === 0) {
    lines.push('- 设备状态：全部设备在线。');
  } else {
    for (const dev of brief.abnormalDevices) {
      const statusText = `${dev.status === 'fault' ? '故障' : '离线'}${dev.offlineMinutes != null ? ` ${dev.offlineMinutes} 分钟` : ''}`;
      const orderText = dev.order
        ? `工单 ${clean(dev.order.id)}（${clean(dev.order.status)}，${clean(dev.order.time)}）`
        : '待派单';
      lines.push(`- [设备] ${clean(dev.name)}：${statusText}，${orderText}`);
    }
  }

  if (brief.overdueItems.length === 0) {
    lines.push('- 承诺件时效：无超期与临期办件。');
  } else {
    for (const item of brief.overdueItems) {
      const tag = item.level === 'overdue' ? '超期' : '临期';
      const urgedText = item.urged ? ' · 已记录模拟督办' : '';
      const stepText = item.currentStep ? ` · ${clean(item.currentStep)}` : '';
      lines.push(
        `- [${tag}] ${clean(item.item)}（${clean(item.id)} · ${clean(item.window)} · ${clean(item.deadlineText)}${stepText}${urgedText}）`,
      );
    }
  }

  if (brief.badReviews.length > 0) {
    for (const r of brief.badReviews) {
      lines.push(`- [差评] ${clean(r.time)} ${clean(r.window)}「${clean(r.item)}」：${clean(r.reason)}`);
    }
  }

  if (brief.overtimeWindows.length > 0) {
    const overtimeText = brief.overtimeWindows
      .map(w => `${clean(w.id)}号（${clean(w.business)}${w.staff ? `/${clean(w.staff)}` : ''}，${w.elapsed}分钟）`)
      .join('、');
    lines.push(`- [办理超时] ${overtimeText}`);
  }

  if (includeSites) {
    lines.push('', '四、全市积压 / 繁忙网点');
    if (!meta.sitesAvailable) {
      lines.push('- 全市网点数据暂不可用。');
    } else if (brief.abnormalSites.length === 0) {
      lines.push('- 全市各分中心及便民中心运行正常。');
    } else {
      for (const site of brief.abnormalSites) {
        const tag = site.status === 'alert' ? '积压' : '繁忙';
        const windowPart =
          site.openWindows != null && site.totalWindows != null ? `，开窗 ${site.openWindows}/${site.totalWindows}` : '';
        const phonePart = site.dutyPhone ? `，值班电话 ${clean(site.dutyPhone)}` : '';
        lines.push(`- [${tag}] ${clean(site.name)}：当前等待 ${site.waiting} 人${windowPart}${phonePart}`);
      }
    }
  }

  if (includeHistory) {
    const sectionNo = includeSites ? '五' : '四';
    lines.push('', `${sectionNo}、待确认预警与本次值班记录`);
    if (brief.pendingAlerts.length === 0) {
      lines.push('- 待确认预警：无。');
    } else {
      for (const alert of brief.pendingAlerts) {
        const lvl = alert.level === 'red' ? '红' : '黄';
        lines.push(`- [待确认/${lvl}/${alert.source}] ${clean(alert.message)}`);
      }
    }
    if (brief.reviewedAlerts.length > 0) {
      lines.push(`- 本次已知悉预警（${brief.reviewedAlerts.length} 条）：${brief.reviewedAlerts.map(a => clean(a.message)).join('；')}`);
    }
    if (brief.disposalLog.length > 0) {
      const scopeLabel = meta.isSnapshot ? '仅本页内存保留' : '仅当前标签页会话';
      lines.push(`- 值班操作记录（${scopeLabel}）：`);
      for (const log of brief.disposalLog.slice(0, 12)) {
        lines.push(`  · ${clean(log.time)} [${actionLabel(log.action)}] ${log.source} · ${clean(log.message)}`);
      }
    }
  }

  return lines.join('\n');
}

export function formatBriefingMarkdown(brief: ShiftBriefing, options: BriefingFormatOptions = {}): string {
  const { includeSites = true, includeHistory = true } = options;
  const { overview, meta } = brief;
  const load = overview.hallLoad;
  const esc = escapeMdInline;
  const cell = escapeMdTableCell;

  const longestCell = overview.longestQueue
    ? overview.longestQueue.openWindows <= 0
      ? `未开窗有排队：${cell(overview.longestQueue.business)}`
      : Number.isFinite(overview.longestQueue.wait)
        ? `最久：${cell(overview.longestQueue.business)} 约 ${overview.longestQueue.wait} 分钟`
        : `最久：${cell(overview.longestQueue.business)}，等待时长超出可估算范围`
    : '当前无排队';

  const deviceRow =
    overview.totalDeviceCount === 0
      ? '| 设备在线 | — | 暂无设备监测数据 |'
      : `| 设备在线 | ${overview.onlineDeviceCount}/${overview.totalDeviceCount} 台（${overview.deviceOnlineRate}%） | 异常 ${brief.abnormalDevices.length} 台 |`;

  const lines: string[] = [
    `# ${esc(meta.title)}`,
    '',
    `- **生成时间**：${esc(meta.generatedAtText)}`,
    `- **数据来源**：${esc(meta.sourceLabel)}`,
    '',
    '## 一、大厅总体态势',
    '',
    '| 指标 | 当前值 | 说明 |',
    '| --- | --- | --- |',
    `| 正在排队 | ${overview.totalWaiting} 人 | ${longestCell} |`,
    `| 窗口运行 | ${load.open}/${load.total} 开放 | 办理中 ${load.busy} / 空闲 ${load.idle} / 暂停 ${load.paused} / 离席 ${load.away}（超时 ${load.overtime}） |`,
    `| 预警状态 | 待确认 ${overview.pendingAlertCount} 条 | 红色紧急 ${overview.redAlertCount} 条，已知悉 ${overview.reviewedAlertCount} 条 |`,
    deviceRow,
  ];

  if (overview.efficiency) {
    lines.push(
      `| 办件时效 | 按期率 ${overview.efficiency.onTimeRate}% | 今日受理 ${overview.efficiency.todayAccepted.toLocaleString('zh-CN')} 件，平均 ${overview.efficiency.avgProcessMinutes} 分钟 |`,
    );
  }
  if (overview.todaySatisfactionRate != null) {
    lines.push(`| 好差评 | ${overview.todaySatisfactionRate}% | 差评待整改 ${overview.badReviewCount} 条 |`);
  }

  lines.push('', '## 二、重点队列与调度测算', '');
  if (brief.congestedQueues.length === 0) {
    lines.push('当前各业务队列运行平稳，无积压预警。');
  } else {
    for (const plan of brief.congestedQueues) {
      const waitText = formatWaitText(plan.currentWait, plan.openWindows);
      const badge = plan.level === 'red' ? '红色' : '黄色';
      lines.push(`### ${esc(plan.business)}（${badge}预警 · ${plan.waiting} 人排队 / 开放 ${plan.openWindows} 窗 / ${waitText}）`);
      for (const detailLine of describeQueuePlanLines(plan, esc)) {
        lines.push(`- ${detailLine}`);
      }
      lines.push('');
    }
  }

  lines.push('## 三、设备异常、承诺件与服务质量', '');
  if (overview.totalDeviceCount === 0) {
    lines.push('- **设备运行**：暂无设备监测数据。');
  } else if (brief.abnormalDevices.length === 0) {
    lines.push('- **设备运行**：全部设备在线。');
  } else {
    for (const dev of brief.abnormalDevices) {
      const statusText = `${dev.status === 'fault' ? '故障' : '离线'}${dev.offlineMinutes != null ? ` ${dev.offlineMinutes} 分钟` : ''}`;
      const orderText = dev.order
        ? `工单 ${formatMdCodeSpan(dev.order.id)}（${esc(dev.order.status)}，${esc(dev.order.time)}）`
        : '待派单';
      lines.push(`- **设备异常**：${esc(dev.name)}（${statusText}）— ${orderText}`);
    }
  }

  if (brief.overdueItems.length === 0) {
    lines.push('- **承诺件时效**：无超期与临期承诺件。');
  } else {
    for (const item of brief.overdueItems) {
      const tag = item.level === 'overdue' ? '超期' : '临期';
      const urgedText = item.urged ? '（已记录模拟督办）' : '';
      lines.push(
        `- **${tag}承诺件**：${esc(item.item)}（${formatMdCodeSpan(item.id)} · ${esc(item.window)} · ${esc(item.deadlineText)}）${urgedText}`,
      );
    }
  }

  if (brief.badReviews.length > 0) {
    for (const r of brief.badReviews) {
      lines.push(`- **差评整改**：${esc(r.time)} ${esc(r.window)}「${esc(r.item)}」— ${esc(r.reason)}`);
    }
  }

  if (brief.overtimeWindows.length > 0) {
    for (const w of brief.overtimeWindows) {
      lines.push(
        `- **单件超时**：${esc(w.id)} 号窗（${esc(w.business)}${w.staff ? ` · ${esc(w.staff)}` : ''}）已办理 ${w.elapsed} 分钟${w.item ? `（${esc(w.item)}）` : ''}`,
      );
    }
  }

  if (includeSites) {
    lines.push('', '## 四、全市积压 / 繁忙网点', '');
    if (!meta.sitesAvailable) {
      lines.push('全市网点数据暂不可用。');
    } else if (brief.abnormalSites.length === 0) {
      lines.push('全市各分中心及便民中心运行正常。');
    } else {
      lines.push('| 网点 | 状态 | 当前等待 | 开放窗口 | 值班电话 |');
      lines.push('| --- | --- | --- | --- | --- |');
      for (const site of brief.abnormalSites) {
        const tag = site.status === 'alert' ? '积压' : '繁忙';
        const openText = site.openWindows != null && site.totalWindows != null ? `${site.openWindows}/${site.totalWindows}` : '—';
        lines.push(`| ${cell(site.name)} | ${tag} | ${site.waiting} 人 | ${openText} | ${site.dutyPhone ? cell(site.dutyPhone) : '—'} |`);
      }
    }
  }

  if (includeHistory) {
    lines.push('', `## ${includeSites ? '五' : '四'}、预警与值班处置记录`, '');
    if (brief.pendingAlerts.length === 0) {
      lines.push('- **待确认预警**：无。');
    } else {
      for (const alert of brief.pendingAlerts) {
        lines.push(`- **[待确认 · ${alert.level === 'red' ? '红' : '黄'} · ${alert.source}]** ${esc(alert.message)}`);
      }
    }
    if (brief.reviewedAlerts.length > 0) {
      lines.push('');
      lines.push(`- **已知悉预警（${brief.reviewedAlerts.length} 条）**：${brief.reviewedAlerts.map(a => esc(a.message)).join('；')}`);
    }
    if (brief.disposalLog.length > 0) {
      const scopeLabel = meta.isSnapshot ? '仅本页内存保留' : '仅当前标签页会话';
      lines.push('', `### 本次值班操作记录（${scopeLabel}）`, '');
      for (const log of brief.disposalLog.slice(0, 12)) {
        lines.push(`- ${formatMdCodeSpan(log.time)} **${actionLabel(log.action)}**（${log.source}）${esc(log.message)}`);
      }
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}
