/**
 * Online multiplayer tank game - HTTP + WebSocket server
 * Serves the game client and runs the authoritative game loop.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = process.env.PORT || 8080;
const TICK_RATE = 30;
const TICK_MS = 1000 / TICK_RATE;

const ARENA = { x: 40, z: 40 };
const TANK_SPEED = 12;
const TANK_TURN_SPEED = 2.5;
const PROJECTILE_SPEED = 35;
const PROJECTILE_LIFETIME = 2;
const TANK_HEALTH = 100;
const RESPAWN_TIME = 2;

const server = http.createServer((req, res) => {
  const file = req.url === '/' ? '/index.html' : req.url;
  const filePath = path.join(__dirname, file);
  const ext = path.extname(filePath);
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json' };
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server });

const players = new Map();
const projectiles = [];
let nextId = 1;
let nextProjId = 1;

function randomSpawn() {
  return {
    x: (Math.random() - 0.5) * ARENA.x * 1.6,
    z: (Math.random() - 0.5) * ARENA.z * 1.6,
    yaw: Math.random() * Math.PI * 2,
    pitch: 0,
  };
}

function createPlayer(id) {
  const spawn = randomSpawn();
  return {
    id,
    x: spawn.x,
    y: 0,
    z: spawn.z,
    yaw: spawn.yaw,
    pitch: spawn.pitch,
    health: TANK_HEALTH,
    input: { forward: 0, right: 0, yaw: 0, pitch: 0, shoot: false },
    lastShoot: 0,
    alive: true,
    respawnAt: 0,
  };
}

function spawnProjectile(ownerId, x, y, z, yaw, pitch) {
  const dx = -Math.sin(yaw) * Math.cos(pitch);
  const dy = -Math.sin(pitch);
  const dz = -Math.cos(yaw) * Math.cos(pitch);
  projectiles.push({
    id: nextProjId++,
    ownerId,
    x, y, z,
    vx: dx * PROJECTILE_SPEED,
    vy: dy * PROJECTILE_SPEED,
    vz: dz * PROJECTILE_SPEED,
    spawnTime: Date.now() / 1000,
  });
}

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  });
}

function tick() {
  const now = Date.now() / 1000;

  for (const [id, p] of players) {
    if (!p.alive) {
      if (p.respawnAt && now >= p.respawnAt) {
        const spawn = randomSpawn();
        p.x = spawn.x;
        p.z = spawn.z;
        p.yaw = spawn.yaw;
        p.pitch = spawn.pitch;
        p.health = TANK_HEALTH;
        p.alive = true;
        p.respawnAt = 0;
      }
      continue;
    }

    p.yaw += p.input.yaw * TANK_TURN_SPEED * (1 / TICK_RATE);
    p.pitch = Math.max(-0.8, Math.min(0.8, p.pitch + p.input.pitch * (1 / TICK_RATE)));

    const forward = p.input.forward;
    const right = p.input.right;
    if (forward !== 0 || right !== 0) {
      const move = TANK_SPEED * (1 / TICK_RATE);
      p.x -= Math.sin(p.yaw) * forward * move + Math.cos(p.yaw) * right * move;
      p.z -= Math.cos(p.yaw) * forward * move - Math.sin(p.yaw) * right * move;
    }

    p.x = Math.max(-ARENA.x / 2, Math.min(ARENA.x / 2, p.x));
    p.z = Math.max(-ARENA.z / 2, Math.min(ARENA.z / 2, p.z));

    if (p.input.shoot && now - p.lastShoot >= 0.4) {
      p.lastShoot = now;
      spawnProjectile(p.id, p.x, p.y + 0.8, p.z, p.yaw, p.pitch);
    }
  }

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const proj = projectiles[i];
    proj.x += proj.vx * (1 / TICK_RATE);
    proj.y += proj.vy * (1 / TICK_RATE);
    proj.z += proj.vz * (1 / TICK_RATE);

    if (now - proj.spawnTime > PROJECTILE_LIFETIME) {
      projectiles.splice(i, 1);
      continue;
    }

    for (const [id, p] of players) {
      if (!p.alive || p.id === proj.ownerId) continue;
      const dx = proj.x - p.x;
      const dz = proj.z - p.z;
      const dy = proj.y - (p.y + 0.8);
      if (dx * dx + dz * dz + dy * dy < 1.2 * 1.2) {
        p.health -= 34;
        if (p.health <= 0) {
          p.alive = false;
          p.respawnAt = now + RESPAWN_TIME;
        }
        projectiles.splice(i, 1);
        break;
      }
    }
  }

  broadcast({
    type: 'state',
    t: now,
    players: [...players.values()].map((p) => ({
      id: p.id,
      x: p.x, y: p.y, z: p.z,
      yaw: p.yaw, pitch: p.pitch,
      health: p.health,
      alive: p.alive,
    })),
    projectiles: projectiles.map((proj) => ({
      id: proj.id,
      x: proj.x, y: proj.y, z: proj.z,
    })),
  });
}

setInterval(tick, TICK_MS);

wss.on('connection', (ws) => {
  const id = nextId++;
  const player = createPlayer(id);
  players.set(id, player);
  ws.playerId = id;

  ws.send(JSON.stringify({ type: 'join', id, arena: ARENA }));

  broadcast({
    type: 'players',
    count: players.size,
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'input' && player && player.alive) {
        player.input = {
          forward: msg.forward ?? 0,
          right: msg.right ?? 0,
          yaw: msg.yaw ?? 0,
          pitch: msg.pitch ?? 0,
          shoot: msg.shoot ?? false,
        };
      }
    } catch (_) {}
  });

  ws.on('close', () => {
    players.delete(id);
    broadcast({ type: 'players', count: players.size });
  });
});

server.listen(PORT, () => {
  console.log(`Tank game: http://localhost:${PORT}  (WebSocket on same port)`);
});
