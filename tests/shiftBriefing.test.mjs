import assert from 'node:assert/strict';
import test from 'node:test';
import * as demo from '../src/api/mock/data.ts';
import { evaluateAlerts } from '../src/utils/alertEngine.ts';
import {
  buildBriefingFilename,
  buildShiftBriefing,
  escapeMdTableCell,
  formatBriefingMarkdown,
  formatBriefingText,
  formatMdCodeSpan,
} from '../src/utils/shiftBriefing.ts';

const fixedNow = new Date(2026, 11, 28, 13, 35, 9);

function buildDemoBriefing(overrides = {}) {
  const allAlerts = evaluateAlerts(
    demo.queueData,
    demo.windowMatrix,
    demo.deviceStats.devices,
    demo.overdueItems,
    demo.windowDetails,
    demo.deviceStats.workOrders,
  );
  return buildShiftBriefing({
    generatedAt: null,
    now: fixedNow,
    queues: demo.queueData,
    windows: demo.windowMatrix,
    windowDetails: demo.windowDetails,
    pendingAlerts: allAlerts.slice(1),
    reviewedAlerts: allAlerts.slice(0, 1),
    overdueItems: demo.overdueItems,
    urgedIds: new Set(['HZSC-20261104-0842']),
    devices: demo.deviceStats.devices,
    workOrders: demo.deviceStats.workOrders,
    efficiency: demo.efficiencyStats,
    satisfaction: demo.satisfactionStats,
    sites: demo.siteData,
    siteDetails: demo.siteDetails,
    disposalLog: [
      { id: '1', time: '13:30:12', action: 'ack', source: '排队', message: '不动产登记 · 24 人排队，预计等待 180 分钟' },
      { id: '2', time: '13:32:04', action: 'urge', source: '时效', message: '建设工程规划许可（不动产 08 窗）' },
    ],
    ...overrides,
  });
}

test('汇总演示数据生成完整值班态势简报、文本与 Markdown 导出', () => {
  const brief = buildDemoBriefing();
  assert.equal(brief.meta.isSnapshot, false);
  assert.equal(brief.meta.sourceLabel, '本地模拟数据');
  assert.equal(brief.meta.generatedAtText, '2026-12-28 13:35:09');
  assert.equal(brief.overview.totalWaiting, 101);
  assert.equal(brief.overview.hallLoad.open, 14);
  assert.equal(brief.overview.hallLoad.overtime, 2);
  assert.equal(brief.congestedQueues.length, 4);
  assert.equal(brief.congestedQueues[0].business, '不动产登记');
  assert.equal(brief.abnormalSites[0].name, '萧山区分中心');
  assert.equal(brief.abnormalSites[0].status, 'alert');

  const text = formatBriefingText(brief);
  assert.match(text, /数据来源：本地模拟数据/);
  assert.match(text, /正在排队：101 人（最久：不动产登记 约 180 分钟）/);
  assert.match(text, /可复开停办窗口：14 号窗（暂停）/);
  assert.match(text, /工单 WO-20261119-0144/);
  assert.match(text, /已记录模拟督办/);
  assert.match(text, /萧山区分中心：当前等待 56 人/);
  assert.match(text, /13:30:12 \[标记已知悉\] 排队/);
  assert.doesNotMatch(text, /Infinity|NaN/);

  const md = formatBriefingMarkdown(brief);
  assert.match(md, /^# 杭州市政务服务中心 · 值班态势简报/);
  assert.match(md, /\| 正在排队 \| 101 人 \|/);
  assert.match(md, /### 税务办理/);
  assert.match(md, /\| 萧山区分中心 \| 积压 \| 56 人 \|/);
  assert.doesNotMatch(md, /Infinity|NaN/);

  assert.equal(buildBriefingFilename(fixedNow), 'hangzhou-hall-brief-20261228-1335.md');
});

test('实时快照来源标注更新时间，且选项可裁剪网点与处置记录章节', () => {
  const snapshotTime = new Date(2026, 11, 28, 13, 34, 52).getTime();
  const brief = buildDemoBriefing({ generatedAt: snapshotTime });
  assert.equal(brief.meta.isSnapshot, true);
  assert.equal(brief.meta.sourceLabel, '实时快照（更新于 13:34:52）');

  const conciseText = formatBriefingText(brief, { includeSites: false, includeHistory: false });
  assert.match(conciseText, /实时快照（更新于 13:34:52）/);
  assert.doesNotMatch(conciseText, /全市积压 \/ 繁忙网点/);
  assert.doesNotMatch(conciseText, /值班操作记录/);

  const historyOnly = formatBriefingText(brief, { includeSites: false, includeHistory: true });
  assert.match(historyOnly, /四、待确认预警与本次值班记录/);
  assert.doesNotMatch(historyOnly, /五、待确认预警/);
});

test('空队列、全在线设备以及全部停办未开窗场景均输出准确文案且无 Infinity/NaN', () => {
  const clean = buildShiftBriefing({
    generatedAt: null,
    now: fixedNow,
    queues: [{ type: '综合受理', waiting: 0, avgMinutes: 8, openWindows: 2 }],
    windows: [
      { id: '01', business: '综合受理', status: 'idle' },
      { id: '02', business: '综合受理', status: 'idle' },
    ],
    windowDetails: [
      { id: '01', authorizedBusinesses: ['综合受理'] },
      { id: '02', authorizedBusinesses: ['综合受理'] },
    ],
    pendingAlerts: [],
    reviewedAlerts: [],
    overdueItems: [],
    devices: [{ name: '取号机01', type: '取号机', status: 'online' }],
    workOrders: [],
    sites: [{ name: '市民中心（主厅）', status: 'normal', waiting: 0 }],
    siteDetails: {},
  });
  const cleanText = formatBriefingText(clean);
  assert.match(cleanText, /当前无排队/);
  assert.match(cleanText, /当前各业务队列运行平稳，无积压预警/);
  assert.match(cleanText, /全部设备在线/);
  assert.match(cleanText, /全市各分中心及便民中心运行正常/);

  const closedHall = buildShiftBriefing({
    generatedAt: null,
    now: fixedNow,
    queues: [{ type: '不动产登记', waiting: 6, avgMinutes: 12, openWindows: 0 }],
    windows: [{ id: '08', business: '不动产登记', status: 'paused' }],
    windowDetails: undefined,
    pendingAlerts: [],
    reviewedAlerts: [],
    overdueItems: [],
    devices: [],
    workOrders: [],
    sites: undefined,
  });
  const degradedText = formatBriefingText(closedHall);
  const degradedMd = formatBriefingMarkdown(closedHall);
  assert.match(degradedText, /暂无开放窗口/);
  assert.match(degradedText, /窗口授权信息暂不可用/);
  assert.match(degradedText, /全市网点数据暂不可用/);
  assert.match(degradedText, /暂无设备监测数据/);
  assert.match(degradedMd, /全市网点数据暂不可用/);
  assert.match(degradedMd, /\| 设备在线 \| — \| 暂无设备监测数据 \|/);
  assert.equal(closedHall.overview.deviceOnlineRate, null);
  assert.doesNotMatch(degradedText, /Infinity|NaN|运行正常|100%|全部设备在线/);
  assert.doesNotMatch(degradedMd, /Infinity|NaN|运行正常|100%|全部设备在线/);
});

test('超大工作量溢出在简报文本与 Markdown 中不输出 Infinity/NaN', () => {
  const overflowBrief = buildShiftBriefing({
    generatedAt: null,
    now: fixedNow,
    queues: [{ type: '溢出测试', waiting: 1000, avgMinutes: 1e308, openWindows: 1 }],
    windows: [{ id: '01', business: '溢出测试', status: 'busy', elapsed: 5 }],
    windowDetails: [{ id: '01', authorizedBusinesses: ['溢出测试'] }],
    pendingAlerts: [],
    reviewedAlerts: [],
    overdueItems: [],
    devices: [],
    workOrders: [],
    sites: [],
  });
  const text = formatBriefingText(overflowBrief);
  const md = formatBriefingMarkdown(overflowBrief);
  assert.match(text, /超出可估算范围/);
  assert.match(md, /超出可估算范围/);
  assert.doesNotMatch(text, /Infinity|NaN/);
  assert.doesNotMatch(md, /Infinity|NaN/);
});

test('Markdown 导出转义管道符、反引号与换行，不破坏表格与标题结构', () => {
  assert.equal(escapeMdTableCell('A|B`C\nD'), 'A\\|B\\`C D');
  assert.equal(formatMdCodeSpan('WO`1``2\n3'), '```WO`1``2 3```');
  assert.equal(formatMdCodeSpan('`edge`'), '`` `edge` ``');
  assert.equal(formatMdCodeSpan('A|B', true), '`A\\|B`');

  const tricky = buildShiftBriefing({
    generatedAt: null,
    now: fixedNow,
    queues: [{ type: '综合|受理`测试\n二行', waiting: 40, avgMinutes: 5, openWindows: 1 }],
    windows: [{ id: '01', business: '综合|受理`测试\n二行', status: 'busy', elapsed: 25, item: '事项|A\n续行' }],
    windowDetails: [{ id: '01', staff: '张|三', authorizedBusinesses: ['综合|受理`测试\n二行'] }],
    pendingAlerts: [
      { key: 'k1', level: 'red', source: '排队', message: '消息含|管道与`反引号\n换行' },
    ],
    reviewedAlerts: [],
    overdueItems: [
      {
        id: 'ID`01|A\nB',
        item: '工程|许可\n二行',
        window: '01|窗',
        deadlineText: '超期\n6小时',
        level: 'overdue',
      },
    ],
    devices: [{ name: '终端|01`A\nB', type: '自助', status: 'fault', offlineMinutes: 40 }],
    workOrders: [{ id: 'WO``99\n1', device: '终端|01`A\nB', status: '处理|中', time: '09:00\n01' }],
    satisfaction: {
      todayRate: 95,
      weekRate: 96,
      badReviews: [{ time: '10:00', window: '01|窗', item: '办件`A', reason: '原因|一\n二' }],
    },
    sites: [{ name: '萧山|分中心\n主厅', status: 'alert', waiting: 50 }],
    siteDetails: { '萧山|分中心\n主厅': { openWindows: 10, totalWindows: 12, dutyPhone: '0571|888\n999' } },
    disposalLog: [{ id: 'log1', time: '12:00`01', action: 'ack', source: '排队', message: '日志|内容\n续行' }],
  });

  const md = formatBriefingMarkdown(tricky);
  // 校验所有 Markdown 表格行：未转义的 | 数量必须与列数一致（3列表4个，5列表6个）
  const tableLines = md.split('\n').filter(line => line.startsWith('|'));
  assert.ok(tableLines.length >= 6);
  for (const line of tableLines) {
    const unescapedPipes = line.replace(/\\\|/g, '').split('|').length - 1;
    assert.ok(unescapedPipes === 4 || unescapedPipes === 6, `表格列数被破坏: ${line}`);
  }
  // 校验含换行输入的业务标题仍保持单行
  const h3 = md.split('\n').find(line => line.startsWith('### 综合'));
  assert.ok(h3 && h3.includes('综合\\|受理\\`测试 二行'));
  // 校验反引号工单号被安全包裹
  assert.match(md, /```WO``99 1```/);
  assert.match(md, /``ID`01\|A B``/);
});
