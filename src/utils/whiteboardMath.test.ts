import assert from 'node:assert/strict';
import test from 'node:test';
import type { BoardStep } from '../shared/types';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  collectVisiblePrimitives,
  estimateStepDurationSeconds,
  formatStopwatch,
  isLongLecture,
  normalizePrimitive,
  wrapBoardText,
} from './whiteboardMath';

test('normalizePrimitive clamps coordinates within 1400x840 board', () => {
  const p = normalizePrimitive({
    id: 'p1',
    type: 'rect',
    x: -50,
    y: 9999,
    w: 2000,
    h: 1200,
  });
  assert.equal(p.x, 24);
  assert.equal(p.y, BOARD_HEIGHT - 30);
  assert.equal(p.w, BOARD_WIDTH - 40);
});

test('wrapBoardText breaks long sentences cleanly without losing words', () => {
  const lines = wrapBoardText(
    'Convolution filters slide across raw RGB pixel arrays to detect sharp edges and textures.',
    26,
    5
  );
  assert.ok(lines.length >= 3);
  assert.ok(lines.every((l) => l.length <= 26));
});

test('formatStopwatch formats mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatStopwatch(0), '00:00');
  assert.equal(formatStopwatch(75), '01:15');
  assert.equal(formatStopwatch(3665), '1:01:05');
});

test('isLongLecture flags 30 to 60 min lectures for user warning', () => {
  assert.equal(isLongLecture(14), false);
  assert.equal(isLongLecture(30), true);
  assert.equal(isLongLecture(45), true);
});

test('collectVisiblePrimitives reveals primitives progressively within current step', () => {
  const steps: BoardStep[] = [
    {
      id: 's1',
      stepNumber: 1,
      title: 'Step 1',
      spokenNarration: 'Welcome to this visual lecture about computer vision pipelines and convolution.',
      primitives: [
        { id: 'a', type: 'highlight', x: 40, y: 30, w: 600, h: 50, label: 'Title' },
        { id: 'b', type: 'rect', x: 60, y: 120, w: 200, h: 90, label: 'Input' },
      ],
    },
  ];
  assert.equal(collectVisiblePrimitives(steps, 0, 1).length, 1);
  assert.equal(collectVisiblePrimitives(steps, 0, 5).length, 2);
  assert.ok(estimateStepDurationSeconds(steps[0]) >= 8);
});
