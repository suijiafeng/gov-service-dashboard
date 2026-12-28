import assert from 'node:assert/strict';
import test from 'node:test';
import { diversionPlan, estimateWaitMinutes, evaluateAlerts, queueLevel } from '../src/utils/alertEngine.ts';

const queue = { type: '不动产登记', waiting: 24, avgMinutes: 15, openWindows: 2 };
const windows = [
  { id: '04', business: '综合受理', status: 'idle' },
  { id: '08', business: queue.type, status: 'busy' },
  { id: '12', business: '户籍身份', status: 'idle' },
];
const details = windows.map(w => ({ id: w.id, authorizedBusinesses: [w.business] }));

test('有空闲窗口但未获授权时，不建议分流', () => {
  const [alert] = evaluateAlerts([queue], windows, [], [], details);
  assert.match(alert.message, /180 分钟/);
  assert.match(alert.suggestion, /暂无可受理/);
  assert.equal(diversionPlan(queue.type, windows, details).windowId, undefined);
  assert.doesNotMatch(alert.suggestion, /04|08|12/);
});

test('跳过未授权和忙碌窗口，允许跨业务的已授权窗口', () => {
  const extra = { id: '12', authorizedBusinesses: ['户籍身份', queue.type] };
  const access = [extra, ...details.slice(0, 2)];
  const [alert] = evaluateAlerts([queue], windows, [], [], access);
  assert.equal(diversionPlan(queue.type, windows, access).windowId, '12');
  assert.match(alert.suggestion, /12 号/);
  assert.doesNotMatch(alert.suggestion, /04|08/);
});

test('缺少授权或没有开放窗口时，不给出猜测的窗口和等待时间', () => {
  const [alert] = evaluateAlerts([{ ...queue, openWindows: 0 }], windows, [], []);
  assert.equal(alert.level, 'red');
  assert.match(alert.message, /暂无开放窗口/);
  assert.doesNotMatch(alert.message, /Infinity/);
  assert.doesNotMatch(alert.suggestion, /04|08|12/);
});

test('未开窗且无人等待时不触发排队预警，有人等待时立即提醒', () => {
  const closed = { ...queue, waiting: 0, openWindows: 0 };
  assert.equal(estimateWaitMinutes(closed), 0);
  assert.deepEqual(evaluateAlerts([closed], [], [], []), []);
  const [alert] = evaluateAlerts([{ ...closed, waiting: 1 }], [], [], []);
  assert.equal(alert.level, 'red');
  assert.match(alert.message, /暂无开放窗口/);
});

test('长等待转为全部停办时红色预警需要重新知悉，同状态下人数变化不重复提醒', () => {
  const key = (openWindows, waiting) => evaluateAlerts([{ ...queue, openWindows, waiting }], [], [], [])[0].key;
  assert.equal(key(2, 24), key(1, 25));
  assert.notEqual(key(1, 25), key(0, 25));
  assert.equal(key(0, 25), key(0, 27));
});

test('等待人数和分钟数分别超过阈值时升级，达到阈值时不提前升级', () => {
  const level = (waiting, avgMinutes) => queueLevel({ ...queue, waiting, avgMinutes, openWindows: 1 });
  assert.equal(level(20, 1.5), null);
  assert.equal(level(21, 1), 'yellow');
  assert.equal(level(35, 1), 'yellow');
  assert.equal(level(36, 1), 'red');
  assert.equal(level(1, 31), 'yellow');
  assert.equal(level(1, 45), 'yellow');
  assert.equal(level(1, 46), 'red');
});

test('设备预警携带设备名称并按离线时长与故障区分级别', () => {
  const devices = [
    { name: '评价器05', type: '评价器', status: 'fault', offlineMinutes: 47 },
    { name: '自助终端03', type: '自助终端', status: 'offline', offlineMinutes: 12 },
    { name: '取号机01', type: '取号机', status: 'online' },
  ];
  const alerts = evaluateAlerts([], [], devices, [], [], [
    { id: 'WO-1', device: '评价器05', status: '处理中', time: '09:36:41' },
  ]);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].deviceName, '评价器05');
  assert.equal(alerts[0].level, 'red');
  assert.equal(alerts[1].deviceName, '自助终端03');
  assert.equal(alerts[1].level, 'yellow');
});

test('多个空闲窗口均获授权时，优先推荐本业务空闲窗口', () => {
  const mixedWindows = [
    { id: '01', business: '综合受理', status: 'idle' },
    { id: '08', business: queue.type, status: 'idle' },
  ];
  const access = [
    { id: '01', authorizedBusinesses: ['综合受理', queue.type] },
    { id: '08', authorizedBusinesses: [queue.type] },
  ];
  const plan = diversionPlan(queue.type, mixedWindows, access);
  assert.equal(plan.windowId, '08');
  assert.match(plan.advice, /08 号/);
});

test('有开放窗口但预计等待溢出时提示超出可估算范围，不误报暂无开放窗口', () => {
  const [overflowAlert] = evaluateAlerts(
    [{ type: '超大队列', waiting: 1000, avgMinutes: 1e308, openWindows: 2 }],
    [],
    [],
    [],
  );
  assert.equal(overflowAlert.level, 'red');
  assert.match(overflowAlert.message, /超出可估算范围/);
  assert.doesNotMatch(overflowAlert.message, /暂无开放窗口|Infinity|NaN/);
  assert.doesNotMatch(overflowAlert.key, /-closed$/);

  const [closedAlert] = evaluateAlerts(
    [{ type: '超大队列', waiting: 1000, avgMinutes: 1e308, openWindows: 0 }],
    [],
    [],
    [],
  );
  assert.equal(closedAlert.level, 'red');
  assert.match(closedAlert.message, /暂无开放窗口/);
  assert.match(closedAlert.key, /-closed$/);
});
