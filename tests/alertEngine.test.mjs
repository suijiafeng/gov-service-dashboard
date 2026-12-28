import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateAlerts } from '../src/utils/alertEngine.ts';

const queue = { type: '不动产登记', waiting: 24, avgMinutes: 15, openWindows: 2 };

test('长等待转为全部停办时红色预警需要重新知悉，同状态下人数变化不重复提醒', () => {
  const key = (openWindows, waiting) => evaluateAlerts([{ ...queue, openWindows, waiting }], [], [], [])[0].key;
  assert.equal(key(2, 24), key(1, 25));
  assert.notEqual(key(1, 25), key(0, 25));
  assert.equal(key(0, 25), key(0, 27));
});
