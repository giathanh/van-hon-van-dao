import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MonsterControl, strikeEffect } from '../dist-server/rules.js';

test('five weapon skills have distinct effects, normal attacks have none', () => {
  assert.equal(strikeEffect('Quyền', 'q'), 'slow');
  assert.equal(strikeEffect('Thương', 'w'), 'slow');
  assert.equal(strikeEffect('Bút', 'q'), 'root');
  assert.equal(strikeEffect('Quyền', 'w'), 'stun');
  assert.equal(strikeEffect('Đao', 'r'), 'drain');
  assert.equal(strikeEffect('Đao', 'normal'), undefined);
});
test('a root stops movement only, shares immunity with stun and can overlap a slow', () => {
  const c = new MonsterControl();
  c.apply('root', false, 0);
  c.apply('slow', false, 100);
  c.apply('stun', false, 101);
  assert.equal(c.stunned(102), false);
  assert.equal(c.label(102), 'Trói · Chậm');
  assert.equal(c.speed(false, 1499), 0);
  assert.equal(c.speed(false, 1500), 0.7);
  assert.equal(c.speed(false, 2100), 1);
  c.apply('stun', false, 7499);
  assert.equal(c.stunned(7499), false);
  c.apply('stun', false, 7500);
  assert.equal(c.stunned(8499), true);
  assert.equal(c.stunned(8500), false);
  c.clear();
  c.apply('stun', false, 8501);
  assert.equal(c.stunned(8501), true);
});
test('resistant monsters ignore holds and take only half the slow', () => {
  const c = new MonsterControl();
  c.apply('root', true, 0);
  c.apply('stun', true, 0);
  c.apply('slow', true, 0);
  assert.equal(c.label(1), 'Chậm');
  assert.equal(c.speed(true, 1), 0.85);
});
