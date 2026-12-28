import assert from 'node:assert/strict';
import test from 'node:test';
import * as demo from '../src/api/mock/data.ts';
import { parseSnapshot } from '../src/api/snapshot.ts';
import { estimateWaitMinutes, queueLevel } from '../src/utils/alertEngine.ts';

function payload() {
  return { generatedAt: Date.now(), data: structuredClone({ ...demo }) };
}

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
