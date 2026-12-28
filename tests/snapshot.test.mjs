import assert from 'node:assert/strict';
import test from 'node:test';
import * as demo from '../src/api/mock/data.ts';
import { fetchSnapshot, parseSnapshot } from '../src/api/snapshot.ts';
import { estimateWaitMinutes, evaluateAlerts, queueLevel } from '../src/utils/alertEngine.ts';

function payload() {
  return { generatedAt: Date.now(), data: structuredClone({ ...demo }) };
}
test('同一快照的业务数据原样显示，过期、未来和不完整的快照都拒绝', () => {
  const value = payload();
  value.data.queueData[0].waiting = 55;
  assert.equal(parseSnapshot(value).data.queueData[0].waiting, 55);
  assert.throws(() => parseSnapshot(value, value.generatedAt + 60000), /未更新/);
  assert.throws(() => parseSnapshot(value, value.generatedAt - 6000), /时钟/);
  value.data.windowMatrix[1].status = 'unknown';
  assert.throws(() => parseSnapshot(value), /窗口状态/);
  delete value.data.deviceStats;
  assert.throws(() => parseSnapshot(value), /deviceStats/);
});
test('拒绝负人数、异常满意率，同时允许负的环比变化', () => {
  const value = payload();
  value.data.diversionStats.onlineRateTrend = -2;
  assert.equal(parseSnapshot(value).data.diversionStats.onlineRateTrend, -2);
  value.data.satisfactionStats.todayRate = 101;
  assert.throws(() => parseSnapshot(value), /100%/);
  value.data.satisfactionStats.todayRate = 90;
  value.data.dailyServiceStats.pending = -1;
  assert.throws(() => parseSnapshot(value), /负数/);
});
test('叫号记录按号码展示，办件量用整数，网上办件率不超过 100%', () => {
  const value = payload();
  value.data.visitStatistics = {
    onlineRate: 0, lastMonth: { online: 0, onSite: 30 }, thisMonth: { immediate: 8, committed: 5 },
  };
  value.data.serviceRecords = [{ ticketNo: 'B017', name: '方*', service: '户籍', status: '办理中' }];
  assert.equal(parseSnapshot(value).data.serviceRecords[0].ticketNo, 'B017');
  value.data.visitStatistics.thisMonth.immediate = 0.1;
  assert.throws(() => parseSnapshot(value), /办件量/);
  value.data.visitStatistics.thisMonth.immediate = 0;
  value.data.visitStatistics.onlineRate = 100.1;
  assert.throws(() => parseSnapshot(value), /100%/);
});

function legacyPayload() {
  const value = payload();
  value.data.visitStatistics = {
    lastMonth: { infant: 0, adult: 30 }, thisMonth: { youth: 8, elderly: 5 },
  };
  value.data.educationStats = { bachelor: 70.3 };
  value.data.serviceRecords = [{ date: 'B017', name: '方*', service: '户籍', status: '办理中' }];
  return value;
}

test('旧快照按原页面口径读取叫号、办件量和网上办件率，不改写输入', () => {
  const value = legacyPayload();
  const { data } = parseSnapshot(value);
  assert.equal(data.serviceRecords[0].ticketNo, 'B017');
  assert.equal(data.visitStatistics.onlineRate, 70.3);
  assert.equal(data.visitStatistics.lastMonth.online, 0);
  assert.equal(data.visitStatistics.lastMonth.onSite, 30);
  assert.equal(data.visitStatistics.thisMonth.immediate, 8);
  assert.equal(data.visitStatistics.thisMonth.committed, 5);
  assert.equal(value.data.serviceRecords[0].ticketNo, undefined);
  assert.equal(value.data.visitStatistics.onlineRate, undefined);
});

test('混合快照以新字段为准，旧值不能掩盖无效新值', () => {
  const value = legacyPayload();
  value.data.visitStatistics.onlineRate = 0;
  value.data.serviceRecords[0].ticketNo = 'A001';
  const { data } = parseSnapshot(value);
  assert.equal(data.visitStatistics.onlineRate, 0);
  assert.equal(data.serviceRecords[0].ticketNo, 'A001');
  value.data.visitStatistics.lastMonth.online = null;
  assert.throws(() => parseSnapshot(value), /lastMonth.online/);
});

test('旧快照仍校验办件量、真实办件率和窗口授权', () => {
  const value = legacyPayload();
  value.data.visitStatistics.thisMonth.youth = 0.5;
  assert.throws(() => parseSnapshot(value), /办件量/);
  value.data.visitStatistics.thisMonth.youth = 0;
  value.data.educationStats.bachelor = 101;
  assert.throws(() => parseSnapshot(value), /100%/);
  delete value.data.educationStats;
  assert.throws(() => parseSnapshot(value), /onlineRate/);
  value.data.educationStats = { bachelor: 0 };
  delete value.data.windowDetails[0].authorizedBusinesses;
  assert.throws(() => parseSnapshot(value), /authorizedBusinesses/);
});

test('暂停、离岗不计入开放窗口，外部报数必须与同一快照的窗口状态一致', () => {
  const value = payload();
  const tax = value.data.queueData.find(q => q.type === '税务办理');
  assert.equal(tax.openWindows, 1);
  assert.equal(estimateWaitMinutes(tax), 80);
  assert.equal(queueLevel(tax), 'red');
  tax.openWindows = 2;
  assert.throws(() => parseSnapshot(value), /开放窗口数/);
  const window = value.data.windowMatrix.find(w => w.id === '14');
  window.status = 'idle';
  assert.equal(parseSnapshot(value).data.queueData.find(q => q.type === tax.type).openWindows, 2);
  window.status = 'away';
  assert.throws(() => parseSnapshot(value), /开放窗口数/);
  value.data.windowMatrix.find(w => w.id === '13').status = 'paused';
  tax.openWindows = 0;
  assert.doesNotThrow(() => parseSnapshot(value));
});

test('外部服务不可用时不使用演示数据', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('unavailable', { status: 503 }));
  await assert.rejects(fetchSnapshot('/snapshot', new AbortController().signal), /503/);
});
test('预警升级或设备更换工单后重新确认', () => {
  const key = waiting => evaluateAlerts([{ type: '社保', waiting, avgMinutes: 1, openWindows: 1 }], [], [], [])[0].key;
  assert.notEqual(key(25), key(40));
  const device = { name: '评价器', type: '评价器', status: 'fault' };
  const ticket = id => evaluateAlerts([], [], [device], [], [], [{ device: device.name, status: '处理中', id }])[0].key;
  assert.notEqual(ticket('A'), ticket('B'));
  const orders = [
    { id: 'A', device: device.name, status: '已派单', time: '08:00:00' },
    { id: 'B', device: device.name, status: '处理中', time: '11:00:00' },
    { id: 'C', device: device.name, status: '已关闭', time: '12:00:00' },
  ];
  assert.equal(evaluateAlerts([], [], [device], [], [], orders)[0].key, ticket('B'));
  assert.equal(evaluateAlerts([], [], [device], [], [], orders.reverse())[0].key, ticket('B'));
});
