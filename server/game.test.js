import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBoard, getOutcome, playMove } from './game.js';

test('detects row, column, and diagonal wins', () => {
  assert.deepEqual(getOutcome(['X', 'X', 'X', null, null, null, null, null, null]), { status: 'won', winner: 'X', winningLine: [0, 1, 2] });
  assert.equal(getOutcome(['O', null, null, 'O', null, null, 'O', null, null]).winner, 'O');
  assert.equal(getOutcome(['X', null, null, null, 'X', null, null, null, 'X']).winner, 'X');
});

test('detects a draw', () => {
  assert.equal(getOutcome(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X']).status, 'draw');
});

test('enforces turns and occupied squares', () => {
  const first = playMove(emptyBoard(), 4, 'X', 'X', 'playing');
  assert.equal(first.board[4], 'X');
  assert.equal(first.turn, 'O');
  assert.throws(() => playMove(first.board, 4, 'O', 'O', 'playing'));
  assert.throws(() => playMove(first.board, 0, 'X', 'O', 'playing'));
});
