const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// رقعة بنك الحظ - 20 خانة (مبسطة)
const BOARD = [
  { type: 'go', name: 'انطلق!', action: 'collect_200' },
  { type: 'property', name: 'المعادي', price: 60, rent: [2, 10, 30, 90, 160], color: '#8B4513' },
  { type: 'property', name: 'مدينة نصر', price: 80, rent: [4, 20, 60, 180, 320], color: '#87CEEB' },
  { type: 'tax', name: 'ضريبة', amount: 100 },
  { type: 'property', name: 'الزمالك', price: 100, rent: [6, 30, 90, 270, 450], color: '#FF6347' },
  { type: 'property', name: 'مصر الجديدة', price: 120, rent: [8, 40, 100, 300, 450], color: '#32CD32' },
  { type: 'jail_visit', name: 'زيارة السجن' },
  { type: 'property', name: 'المحمدية', price: 140, rent: [10, 50, 150, 450, 625], color: '#9370DB' },
  { type: 'property', name: 'الشروق', price: 160, rent: [12, 60, 180, 500, 700], color: '#FFD700' },
  { type: 'chance', name: 'بطاقة حظ' },
  { type: 'property', name: '6 أكتوبر', price: 180, rent: [14, 70, 200, 550, 750], color: '#FF4500' },
  { type: 'property', name: 'الشيخ زايد', price: 200, rent: [16, 80, 220, 600, 800], color: '#00CED1' },
  { type: 'free_parking', name: 'موقف مجاني' },
  { type: 'property', name: 'الإسكندرية', price: 220, rent: [18, 90, 250, 700, 875], color: '#4169E1' },
  { type: 'property', name: 'الإسماعيلية', price: 240, rent: [20, 100, 300, 750, 925], color: '#2E8B57' },
  { type: 'jail', name: 'السجن' },
  { type: 'property', name: 'الأقصر', price: 260, rent: [22, 110, 330, 800, 975], color: '#DC143C' },
  { type: 'property', name: 'أسوان', price: 280, rent: [24, 120, 360, 850, 1025], color: '#FF69B4' },
  { type: 'chance', name: 'بطاقة حظ' },
  { type: 'property', name: 'شرم الشيخ', price: 300, rent: [26, 130, 390, 900, 1100], color: '#228B22' },
  { type: 'property', name: 'القاهرة الكبرى', price: 350, rent: [35, 175, 500, 1100, 1300], color: '#8B0000' }
];

const START_MONEY = 1500;
const GO_BONUS = 200;
const MAX_PLAYERS = 6;
const MIN_PLAYERS = 2;

let gameState = {
  phase: 'lobby', // lobby | playing | ended
  players: [],
  currentPlayerIndex: 0,
  board: BOARD,
  properties: {}, // position -> playerId
  dice: [0, 0],
  canRoll: true,
  doublesCount: 0
};

function getLocalIP() {
  const os = require('os');
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return 'localhost';
}

function resetGame() {
  gameState = {
    phase: 'lobby',
    players: gameState.players.map(p => ({
      ...p,
      money: START_MONEY,
      position: 0,
      inJail: false,
      jailTurns: 0,
      bankrupt: false
    })),
    currentPlayerIndex: 0,
    board: BOARD,
    properties: {},
    dice: [0, 0],
    canRoll: true,
    doublesCount: 0
  };
}

function getRent(position) {
  const cell = BOARD[position];
  if (cell.type !== 'property') return 0;
  const owner = gameState.properties[position];
  if (!owner) return 0;
  const ownerProps = Object.entries(gameState.properties).filter(([, id]) => id === owner);
  const sameColor = BOARD.filter((c, i) => gameState.properties[i] === owner && c.color === cell.color).length;
  const setComplete = sameColor >= 2; // مبسط: أي لون مكتمل
  const idx = setComplete ? 1 : 0;
  return cell.rent[Math.min(idx, cell.rent.length - 1)];
}

function applyChance(player) {
  const cards = [
    { text: 'اربح 50 ج.م', money: 50 },
    { text: 'ادفع 50 ج.م', money: -50 },
    { text: 'اذهب إلى الانطلاق', position: 0, collectGo: true },
    { text: 'ادفع 100 ج.م إصلاحات', money: -100 }
  ];
  const card = cards[Math.floor(Math.random() * cards.length)];
  if (card.money) {
    player.money += card.money;
  }
  if (card.position !== undefined) {
    player.position = card.position;
    if (card.collectGo) player.money += GO_BONUS;
  }
  return card.text;
}

io.on('connection', (socket) => {
  socket.on('join', (name) => {
    if (gameState.phase !== 'lobby') {
      socket.emit('error', 'اللعبة بدأت بالفعل');
      return;
    }
    if (gameState.players.length >= MAX_PLAYERS) {
      socket.emit('error', 'الغرفة ممتلئة');
      return;
    }
    const player = {
      id: socket.id,
      name: name || `لاعب ${gameState.players.length + 1}`,
      money: START_MONEY,
      position: 0,
      inJail: false,
      jailTurns: 0,
      bankrupt: false
    };
    gameState.players.push(player);
    socket.emit('joined', { you: player, gameState });
    io.emit('lobby_update', gameState);
  });

  socket.on('start_game', () => {
    if (gameState.phase !== 'lobby') return;
    if (gameState.players.length < MIN_PLAYERS) {
      socket.emit('error', `يجب أن يكون هناك ${MIN_PLAYERS} لاعبين على الأقل`);
      return;
    }
    gameState.phase = 'playing';
    gameState.currentPlayerIndex = 0;
    gameState.properties = {};
    gameState.players.forEach(p => {
      p.money = START_MONEY;
      p.position = 0;
      p.inJail = false;
      p.jailTurns = 0;
      p.bankrupt = false;
    });
    io.emit('game_started', gameState);
  });

  socket.on('roll', () => {
    if (gameState.phase !== 'playing') return;
    const current = gameState.players[gameState.currentPlayerIndex];
    if (current.id !== socket.id || current.bankrupt) return;
    if (!gameState.canRoll) return;

    if (current.inJail) {
      const d1 = 1 + Math.floor(Math.random() * 6);
      const d2 = 1 + Math.floor(Math.random() * 6);
      const roll = [d1, d2];
      if (d1 === d2) {
        current.inJail = false;
        current.jailTurns = 0;
        gameState.dice = roll;
        gameState.canRoll = false;
        const steps = d1 + d2;
        let newPos = (current.position + steps) % BOARD.length;
        if (newPos < current.position) current.money += GO_BONUS;
        current.position = newPos;
        const cell = BOARD[newPos];
        let actionMessage = '';
        if (cell.type === 'property') {
          const owner = gameState.properties[newPos];
          if (!owner) actionMessage = 'يمكنك شراء هذه العقار';
          else if (owner !== current.id) {
            const rent = getRent(newPos);
            const ownerPlayer = gameState.players.find(p => p.id === owner);
            current.money -= rent;
            if (ownerPlayer && !ownerPlayer.bankrupt) ownerPlayer.money += rent;
            actionMessage = `دفعت إيجار ${rent} ج.م`;
            if (current.money < 0) current.bankrupt = true;
          }
        } else if (cell.type === 'tax') {
          current.money -= cell.amount;
          actionMessage = `ضريبة ${cell.amount} ج.م`;
          if (current.money < 0) current.bankrupt = true;
        } else if (cell.type === 'chance') {
          actionMessage = 'بطاقة حظ: ' + applyChance(current);
          if (current.money < 0) current.bankrupt = true;
        }
        const alive = gameState.players.filter(p => !p.bankrupt);
        if (alive.length <= 1) {
          gameState.phase = 'ended';
          gameState.winner = alive[0];
        }
        io.emit('dice_rolled', { dice: roll, gameState, actionMessage });
        return;
      }
      current.jailTurns++;
      if (current.jailTurns >= 3) {
        current.inJail = false;
        current.jailTurns = 0;
        current.money -= 50;
      } else {
        nextTurn();
        io.emit('state', gameState);
        return;
      }
    }

    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    gameState.dice = [d1, d2];
    gameState.canRoll = false;

    if (d1 === d2) gameState.doublesCount++;
    else gameState.doublesCount = 0;

    const steps = d1 + d2;
    let newPos = (current.position + steps) % BOARD.length;
    if (newPos < current.position) {
      current.money += GO_BONUS;
    }
    current.position = newPos;

    const cell = BOARD[newPos];
    let actionMessage = '';

    if (cell.type === 'property') {
      const owner = gameState.properties[newPos];
      if (!owner) {
        actionMessage = 'يمكنك شراء هذه العقار';
      } else if (owner !== current.id) {
        const rent = getRent(newPos);
        const ownerPlayer = gameState.players.find(p => p.id === owner);
        current.money -= rent;
        if (ownerPlayer && !ownerPlayer.bankrupt) ownerPlayer.money += rent;
        actionMessage = `دفعت إيجار ${rent} ج.م`;
        if (current.money < 0) current.bankrupt = true;
      }
    } else if (cell.type === 'tax') {
      current.money -= cell.amount;
      actionMessage = `ضريبة ${cell.amount} ج.م`;
      if (current.money < 0) current.bankrupt = true;
    } else if (cell.type === 'jail') {
      current.inJail = true;
      current.jailTurns = 0;
      current.position = 15;
      actionMessage = 'ذهبت إلى السجن!';
    } else if (cell.type === 'chance') {
      const cardText = applyChance(current);
      actionMessage = 'بطاقة حظ: ' + cardText;
      if (current.money < 0) current.bankrupt = true;
    } else if (cell.type === 'go') {
      actionMessage = 'مررت من الانطلاق +200 ج.م';
    }

    const alive = gameState.players.filter(p => !p.bankrupt);
    if (alive.length <= 1) {
      gameState.phase = 'ended';
      gameState.winner = alive[0];
    }

    io.emit('dice_rolled', { dice: gameState.dice, gameState, actionMessage });
  });

  socket.on('buy', () => {
    if (gameState.phase !== 'playing') return;
    const current = gameState.players[gameState.currentPlayerIndex];
    if (current.id !== socket.id || current.bankrupt) return;
    const pos = current.position;
    const cell = BOARD[pos];
    if (cell.type !== 'property' || gameState.properties[pos] || current.money < cell.price) {
      socket.emit('error', 'لا يمكن الشراء');
      return;
    }
    gameState.properties[pos] = current.id;
    current.money -= cell.price;
    io.emit('state', gameState);
  });

  socket.on('end_turn', () => {
    if (gameState.phase !== 'playing') return;
    const current = gameState.players[gameState.currentPlayerIndex];
    if (current.id !== socket.id) return;
    nextTurn();
    io.emit('state', gameState);
  });

  function nextTurn() {
    gameState.canRoll = true;
    do {
      gameState.currentPlayerIndex = (gameState.currentPlayerIndex + 1) % gameState.players.length;
    } while (gameState.players[gameState.currentPlayerIndex].bankrupt);
  }

  socket.on('disconnect', () => {
    const idx = gameState.players.findIndex(p => p.id === socket.id);
    if (idx !== -1) {
      if (gameState.phase === 'lobby') {
        gameState.players.splice(idx, 1);
        io.emit('lobby_update', gameState);
      } else {
        gameState.players[idx].bankrupt = true;
        const alive = gameState.players.filter(p => !p.bankrupt);
        if (alive.length <= 1) {
          gameState.phase = 'ended';
          gameState.winner = alive[0];
        }
        io.emit('state', gameState);
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP();
  console.log(`
  🎲 بنك الحظ - الخادم يعمل!
  📍 على هذا الجهاز:    http://localhost:${PORT}
  📍 نطاق محلي (بعد إعداد hosts): http://game.local:${PORT}
  📍 من أجهزة أخرى على الشبكة: http://${ip}:${PORT}
  شارك الرابط من صفحة اللعبة (زر "نسخ") مع اللاعبين على نفس الشبكة.
  `);
});
