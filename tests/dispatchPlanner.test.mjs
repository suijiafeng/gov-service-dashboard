import assert from 'node:assert/strict';
import test from 'node:test';
import * as demo from '../src/api/mock/data.ts';
import {
  analyzeQueueCapacity,
  extraWindowsForMaxWait,
  filterWindowsByStatus,
  isWindowOvertime,
  listOvertimeWindows,
  summarizeHallLoad,
  WINDOW_OVERTIME_MINUTES,
} from '../src/utils/dispatchPlanner.ts';

test('单件办理超过 20 分钟且状态为办理中时判定为超时窗口', () => {
  assert.equal(isWindowOvertime({ status: 'busy', elapsed: WINDOW_OVERTIME_MINUTES }), false);
  assert.equal(isWindowOvertime({ status: 'busy', elapsed: WINDOW_OVERTIME_MINUTES + 1 }), true);
  assert.equal(isWindowOvertime({ status: 'idle', elapsed: 35 }), false);
  assert.equal(isWindowOvertime({ status: 'paused', elapsed: 35 }), false);
  assert.equal(isWindowOvertime({ status: 'busy', elapsed: undefined }), false);
  assert.equal(isWindowOvertime({ status: 'busy', elapsed: Number.NaN }), false);
});

test('汇总演示大厅窗口负荷并按状态筛选窗口', () => {
  const summary = summarizeHallLoad(demo.windowMatrix);
  assert.deepEqual(summary, {
    total: 16,
    open: 14,
    busy: 12,
    idle: 2,
    paused: 1,
    away: 1,
    closed: 2,
    overtime: 2,
    utilizationRate: 85.7,
  });

  assert.deepEqual(filterWindowsByStatus(demo.windowMatrix, 'idle').map(w => w.id), ['04', '12']);
  assert.deepEqual(filterWindowsByStatus(demo.windowMatrix, 'overtime').map(w => w.id), ['06', '08']);
  assert.deepEqual(filterWindowsByStatus(demo.windowMatrix, 'closed').map(w => w.id), ['14', '16']);

  const overtime = listOvertimeWindows(demo.windowMatrix, demo.windowDetails);
  assert.deepEqual(overtime.map(w => w.id), ['08', '06']);
  assert.equal(overtime[0].elapsed, 26);

  const emptySummary = summarizeHallLoad([]);
  assert.equal(emptySummary.utilizationRate, 0);
  assert.equal(emptySummary.open, 0);
});

test('演示数据下税务、不动产和社保的增窗测算与可复开窗口准确', () => {
  const tax = demo.queueData.find(q => q.type === '税务办理');
  const taxPlan = analyzeQueueCapacity(tax, demo.windowMatrix, demo.windowDetails);
  assert.equal(taxPlan.currentWait, 80);
  assert.equal(taxPlan.level, 'red');
  assert.equal(taxPlan.waitWithOneMore, 40);
  assert.equal(taxPlan.savedMinutesWithOneMore, 40);
  assert.equal(taxPlan.extraWindowsForYellowWait, 1);
  assert.equal(taxPlan.extraWindowsForNormalWait, 2);
  assert.deepEqual(taxPlan.idleCandidates, []);
  assert.deepEqual(taxPlan.recallCandidates.map(w => w.id), ['14']);
  assert.equal(taxPlan.recallCandidates[0].status, 'paused');
  assert.equal(taxPlan.accessIncomplete, false);

  const estate = demo.queueData.find(q => q.type === '不动产登记');
  const estatePlan = analyzeQueueCapacity(estate, demo.windowMatrix, demo.windowDetails);
  assert.equal(estatePlan.currentWait, 180);
  assert.equal(estatePlan.waitWithOneMore, 120);
  assert.equal(estatePlan.savedMinutesWithOneMore, 60);
  assert.equal(estatePlan.extraWindowsForYellowWait, 6);
  assert.deepEqual(estatePlan.overtimeWindows.map(w => w.id), ['08']);

  const social = demo.queueData.find(q => q.type === '社保医保');
  const socialPlan = analyzeQueueCapacity(social, demo.windowMatrix, demo.windowDetails);
  assert.equal(socialPlan.waitingExceedsRedCount, true);
  assert.deepEqual(socialPlan.overtimeWindows.map(w => w.id), ['06']);
});

test('分流和复开推荐严格校验授权，本业务窗口优先于跨业务授权窗口', () => {
  const queue = { type: '不动产登记', waiting: 20, avgMinutes: 10, openWindows: 1 };
  const windows = [
    { id: '01', business: '综合受理', status: 'idle' },
    { id: '02', business: '不动产登记', status: 'idle' },
    { id: '03', business: '综合受理', status: 'paused' },
    { id: '04', business: '不动产登记', status: 'away' },
    { id: '05', business: '税务办理', status: 'idle' },
  ];
  const access = [
    { id: '01', authorizedBusinesses: ['综合受理', '不动产登记'] },
    { id: '02', authorizedBusinesses: ['不动产登记'] },
    { id: '03', authorizedBusinesses: ['综合受理', '不动产登记'] },
    { id: '04', authorizedBusinesses: ['不动产登记'] },
    { id: '05', authorizedBusinesses: ['税务办理'] },
  ];

  const plan = analyzeQueueCapacity(queue, windows, access);
  assert.deepEqual(plan.idleCandidates.map(w => w.id), ['02', '01']);
  assert.equal(plan.idleCandidates[0].crossBusiness, false);
  assert.equal(plan.idleCandidates[1].crossBusiness, true);
  assert.deepEqual(plan.recallCandidates.map(w => w.id), ['04', '03']);
  assert.equal(plan.accessIncomplete, false);
});

test('授权明细缺失或不全时标记为不完整，不猜测未核实窗口', () => {
  const queue = { type: '税务办理', waiting: 10, avgMinutes: 10, openWindows: 1 };
  const windows = [
    { id: '13', business: '税务办理', status: 'busy', elapsed: 8 },
    { id: '14', business: '税务办理', status: 'paused' },
    { id: '04', business: '综合受理', status: 'idle' },
  ];

  const withoutAccess = analyzeQueueCapacity(queue, windows, undefined);
  assert.equal(withoutAccess.accessIncomplete, true);
  assert.deepEqual(withoutAccess.idleCandidates, []);
  assert.deepEqual(withoutAccess.recallCandidates, []);

  const partialAccess = analyzeQueueCapacity(queue, windows, [{ id: '04', authorizedBusinesses: ['综合受理'] }]);
  assert.equal(partialAccess.accessIncomplete, true);
  assert.deepEqual(partialAccess.recallCandidates, []);
});

test('全部停办有排队和无人等待边界不产生 NaN，并按四舍五入精确测算增窗数', () => {
  const closedWithPeople = analyzeQueueCapacity(
    { type: '公积金', waiting: 5, avgMinutes: 10, openWindows: 0 },
    [],
    [],
  );
  assert.equal(closedWithPeople.currentWait, Number.POSITIVE_INFINITY);
  assert.equal(closedWithPeople.level, 'red');
  assert.equal(closedWithPeople.waitWithOneMore, 50);
  assert.equal(closedWithPeople.savedMinutesWithOneMore, null);
  assert.equal(closedWithPeople.extraWindowsForYellowWait, 2);
  assert.equal(closedWithPeople.extraWindowsForNormalWait, 2);

  const emptyClosed = analyzeQueueCapacity(
    { type: '公积金', waiting: 0, avgMinutes: 10, openWindows: 0 },
    [],
    [],
  );
  assert.equal(emptyClosed.currentWait, 0);
  assert.equal(emptyClosed.waitWithOneMore, 0);
  assert.equal(emptyClosed.extraWindowsForYellowWait, 0);
  assert.equal(emptyClosed.extraWindowsForNormalWait, 0);

  // 91 / 2 = 45.5 -> 四舍五入为 46（仍超 45 分钟红线），因此需要 3 窗（增开 2 窗）
  const roundingEdge = analyzeQueueCapacity(
    { type: '测试业务', waiting: 13, avgMinutes: 7, openWindows: 1 },
    [],
    [],
  );
  assert.equal(roundingEdge.extraWindowsForYellowWait, 2);
});

test('超大工作量、溢出值与 NaN 不会死循环或产出 Infinity/NaN', () => {
  // P0-1: target 超过 2^53（target + 1 === target）时必须立即安全终止并返回 null
  const huge = analyzeQueueCapacity(
    { type: '极大队列', waiting: 1000, avgMinutes: 1e15, openWindows: 1 },
    [],
    [],
  );
  assert.equal(huge.extraWindowsForYellowWait, null);
  assert.equal(huge.extraWindowsForNormalWait, null);
  assert.equal(huge.waitWithOneMore, 5e17);

  // workload = waiting * avgMinutes 溢出为 Infinity 时返回 null，绝不输出 Infinity
  const overflow = analyzeQueueCapacity(
    { type: '溢出队列', waiting: 1000, avgMinutes: 1e308, openWindows: 1 },
    [],
    [],
  );
  assert.equal(overflow.waitWithOneMore, null);
  assert.equal(overflow.savedMinutesWithOneMore, null);
  assert.equal(overflow.extraWindowsForYellowWait, null);
  assert.equal(overflow.extraWindowsForNormalWait, null);

  // 非法 NaN / Infinity / 负值入参均安全返回 null
  assert.equal(extraWindowsForMaxWait(Number.NaN, 10, 1, 45), null);
  assert.equal(extraWindowsForMaxWait(10, Number.NaN, 1, 45), null);
  assert.equal(extraWindowsForMaxWait(10, Number.POSITIVE_INFINITY, 1, 45), null);
  assert.equal(extraWindowsForMaxWait(10, 10, Number.NaN, 45), null);
  assert.equal(extraWindowsForMaxWait(1000, 1e15, 1, 45), null);
  assert.equal(extraWindowsForMaxWait(1000, 1e308, 1, 45), null);

  const nanQueue = analyzeQueueCapacity(
    { type: '异常输入', waiting: Number.NaN, avgMinutes: 10, openWindows: 1 },
    [],
    [],
  );
  assert.equal(nanQueue.waitWithOneMore, null);
  assert.equal(nanQueue.extraWindowsForYellowWait, null);
  assert.equal(nanQueue.extraWindowsForNormalWait, null);
});
