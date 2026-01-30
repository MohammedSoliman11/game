// الاتصال بالسيرفر (يعمل من نفس الجهاز أو من عنوان IP على الشبكة)
const socket = io({ transports: ['websocket', 'polling'] });

const $ = (id) => document.getElementById(id);
const lobby = $('lobby');
const gameArea = $('game-area');
const winnerPanel = $('winner-panel');
const statusEl = $('connection-status');
const playersList = $('players-list');
const boardEl = $('board');
const pawnsEl = $('pawns');
const playersPanel = $('players-panel');
const actionMessage = $('action-message');
const btnJoin = $('btn-join');
const btnStart = $('btn-start');
const btnRoll = $('btn-roll');
const btnBuy = $('btn-buy');
const btnEndTurn = $('btn-end-turn');
const playerNameInput = $('player-name');
const gameLinkInput = $('game-link');
const btnCopyLink = $('btn-copy-link');

let myId = null;
let gameState = null;

function updateGameLink() {
  gameLinkInput.value = window.location.origin;
}

function copyGameLink() {
  const url = gameLinkInput.value;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => showCopyFeedback());
  } else {
    gameLinkInput.select();
    document.execCommand('copy');
    showCopyFeedback();
  }
}

function showCopyFeedback() {
  const t = btnCopyLink.textContent;
  btnCopyLink.textContent = 'تم النسخ!';
  setTimeout(() => { btnCopyLink.textContent = t; }, 1500);
}

const PAWN_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ec4899'];

// حالة الاتصال
socket.on('connect', () => {
  statusEl.textContent = 'متصل';
  statusEl.className = 'status connected';
});

socket.on('disconnect', () => {
  statusEl.textContent = 'غير متصل';
  statusEl.className = 'status disconnected';
});

socket.on('error', (msg) => {
  alert(msg);
});

socket.on('joined', ({ you, gameState: state }) => {
  myId = you.id;
  gameState = state;
  updateGameLink();
  renderLobby(state);
  lobby.classList.remove('hidden');
  gameArea.classList.add('hidden');
  winnerPanel.classList.add('hidden');
});

socket.on('lobby_update', (state) => {
  gameState = state;
  renderLobby(state);
});

socket.on('game_started', (state) => {
  gameState = state;
  lobby.classList.add('hidden');
  gameArea.classList.remove('hidden');
  winnerPanel.classList.add('hidden');
  buildBoard(state.board);
  renderPlayers(state);
  updateTurnUI(state);
});

socket.on('dice_rolled', ({ dice, gameState: state, actionMessage: msg }) => {
  gameState = state;
  document.getElementById('die1').textContent = dice[0];
  document.getElementById('die2').textContent = dice[1];
  if (msg) actionMessage.textContent = msg;
  renderPlayers(state);
  updatePawns(state);
  updateTurnUI(state);

  const pos = state.players[state.currentPlayerIndex].position;
  const cell = state.board[pos];
  const canBuy = cell.type === 'property' && !state.properties[pos] && state.players[state.currentPlayerIndex].id === myId;
  if (canBuy) {
    btnBuy.classList.remove('hidden');
    btnBuy.disabled = state.players[state.currentPlayerIndex].money < cell.price;
  } else {
    btnBuy.classList.add('hidden');
  }
  btnEndTurn.classList.remove('hidden');
  btnRoll.disabled = true;
});

socket.on('state', (state) => {
  gameState = state;
  renderPlayers(state);
  updatePawns(state);
  updateTurnUI(state);
  actionMessage.textContent = '';

  if (state.phase === 'ended' && state.winner) {
    gameArea.classList.add('hidden');
    winnerPanel.classList.remove('hidden');
    $('winner-name').textContent = state.winner.name;
    return;
  }
});

function renderLobby(state) {
  playersList.innerHTML = state.players.map((p, i) =>
    `<span class="player-chip" style="border-left: 4px solid ${PAWN_COLORS[i % PAWN_COLORS.length]}">${p.name}</span>`
  ).join('');
  btnStart.disabled = state.players.length < 2;
}

function buildBoard(board) {
  // رقعة 5×4 بسيطة (خانات بالترتيب)
  const rows = 4;
  const cols = 5;
  boardEl.innerHTML = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (i >= board.length) break;
      const cell = board[i];
      const div = document.createElement('div');
      div.className = 'cell ' + (cell.type || '');
      div.style.setProperty('--cell-color', cell.color || '');
      div.dataset.index = i;
      let name = cell.name || '';
      let extra = '';
      if (cell.type === 'property') {
        extra = `<span class="price">${cell.price} ج.م</span>`;
      }
      div.innerHTML = `<span class="name">${name}</span>${extra}`;
      boardEl.appendChild(div);
    }
  }
}

function updatePawns(state) {
  pawnsEl.innerHTML = '';
  const rows = 4;
  const cols = 5;
  state.players.forEach((p, i) => {
    if (p.bankrupt) return;
    const idx = p.position;
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const x = (col + 0.5) / cols * 100;
    const y = (row + 0.5) / rows * 100;
    const pawn = document.createElement('div');
    pawn.className = 'pawn';
    pawn.style.left = x + '%';
    pawn.style.top = y + '%';
    pawn.style.backgroundColor = PAWN_COLORS[i % PAWN_COLORS.length];
    pawn.style.transform = 'translate(-50%, -50%)';
    pawn.title = p.name + ' - ' + p.money + ' ج.م';
    pawnsEl.appendChild(pawn);
  });
}

function renderPlayers(state) {
  const currentId = state.players[state.currentPlayerIndex]?.id;
  playersPanel.innerHTML = '<h3>اللاعبون</h3>' + state.players.map((p, i) => {
    const isCurrent = p.id === currentId;
    const isBankrupt = p.bankrupt;
    return `<div class="player-row ${isCurrent ? 'current' : ''} ${isBankrupt ? 'bankrupt' : ''}" style="border-right: 4px solid ${PAWN_COLORS[i % PAWN_COLORS.length]}">
      <span>${p.name}</span>
      <span>${p.money} ج.م</span>
    </div>`;
  }).join('');
}

function updateTurnUI(state) {
  if (state.phase !== 'playing') return;
  const current = state.players[state.currentPlayerIndex];
  const isMyTurn = current && current.id === myId && !current.bankrupt;
  const canRoll = state.canRoll && isMyTurn;

  btnRoll.disabled = !canRoll;
  if (canRoll) {
    btnEndTurn.classList.add('hidden');
  }
  if (!isMyTurn) {
    btnBuy.classList.add('hidden');
    btnEndTurn.classList.add('hidden');
  }
}

// أحداث الأزرار
btnJoin.onclick = () => {
  const name = playerNameInput.value.trim() || 'لاعب';
  socket.emit('join', name);
};

btnStart.onclick = () => {
  socket.emit('start_game');
};

btnRoll.onclick = () => {
  socket.emit('roll');
};

btnBuy.onclick = () => {
  socket.emit('buy');
  btnBuy.classList.add('hidden');
};

btnEndTurn.onclick = () => {
  socket.emit('end_turn');
  btnEndTurn.classList.add('hidden');
  btnRoll.disabled = gameState.players[gameState.currentPlayerIndex].id !== myId;
};

$('btn-play-again').onclick = () => {
  winnerPanel.classList.add('hidden');
  lobby.classList.remove('hidden');
  gameArea.classList.add('hidden');
  socket.emit('join', playerNameInput.value.trim() || 'لاعب');
};

playerNameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') btnJoin.click();
});

updateGameLink();
btnCopyLink.addEventListener('click', copyGameLink);
