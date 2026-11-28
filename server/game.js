export const emptyBoard = () => Array(9).fill(null);

export function getOutcome(board) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { status: 'won', winner: board[a], winningLine: line };
    }
  }
  if (board.every(Boolean)) return { status: 'draw', winner: null, winningLine: null };
  return { status: 'playing', winner: null, winningLine: null };
}

export function playMove(board, index, symbol, turn, status) {
  if (status !== 'playing') throw new Error('The game is not in progress.');
  if (symbol !== turn) throw new Error('Wait for your turn.');
  if (!Number.isInteger(index) || index < 0 || index > 8) throw new Error('Invalid square.');
  if (board[index]) throw new Error('That square is already taken.');
  const nextBoard = [...board];
  nextBoard[index] = symbol;
  return { board: nextBoard, turn: symbol === 'X' ? 'O' : 'X', ...getOutcome(nextBoard) };
}
