/**
 * Online first-person tank game - Three.js client
 */
import * as THREE from 'three';

const EYE_HEIGHT = 0.9;
const MOUSE_SENSITIVITY = 0.002;

let scene, camera, renderer;
let myId = null;
let arena = { x: 40, z: 40 };
let ws = null;
let players = new Map();
let projectiles = new Map();
let gameObjects = { tanks: new Map(), projectiles: new Map() };

const keys = { w: false, s: false, a: false, d: false };
let mouseDeltaYaw = 0;
let mouseDeltaPitch = 0;
let shoot = false;
let lastState = null;
let localYaw = 0;
let localPitch = 0;
let pointerLocked = false;

const connectScreen = document.getElementById('connect-screen');
const connectBtn = document.getElementById('connect-btn');
const serverInput = document.getElementById('server-url');
const healthDisplay = document.getElementById('health-display');
const playersDisplay = document.getElementById('players-display');
const crosshair = document.getElementById('crosshair');
const clickToPlay = document.getElementById('click-to-play');

function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 30, 80);

  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, EYE_HEIGHT, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  document.getElementById('canvas-wrap').appendChild(renderer.domElement);

  const ambient = new THREE.AmbientLight(0x606060);
  scene.add(ambient);
  const dir = new THREE.DirectionalLight(0xffffff, 0.9);
  dir.position.set(20, 40, 20);
  dir.castShadow = true;
  dir.shadow.mapSize.width = 2048;
  dir.shadow.mapSize.height = 2048;
  scene.add(dir);

  const groundGeo = new THREE.PlaneGeometry(arena.x + 4, arena.z + 4);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x3d5c3d });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const wallHeight = 3;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x555555 });
  const half = (arena.x / 2) + 2;
  const halfz = (arena.z / 2) + 2;
  [[-half, 0, 0], [half, 0, 0], [0, 0, -halfz], [0, 0, halfz]].forEach(([x, y, z], i) => {
    const w = i < 2 ? 1 : arena.x + 4;
    const d = i >= 2 ? 1 : arena.z + 4;
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(w, wallHeight, d),
      wallMat
    );
    wall.position.set(x, wallHeight / 2, z);
    wall.receiveShadow = true;
    wall.castShadow = true;
    scene.add(wall);
  });

  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === document.body;
    crosshair.classList.toggle('hidden', !pointerLocked);
    if (clickToPlay) clickToPlay.classList.toggle('hidden', pointerLocked);
  });

  document.addEventListener('keydown', (e) => {
    if (e.code === 'KeyW') keys.w = true;
    if (e.code === 'KeyS') keys.s = true;
    if (e.code === 'KeyA') keys.a = true;
    if (e.code === 'KeyD') keys.d = true;
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW') keys.w = false;
    if (e.code === 'KeyS') keys.s = false;
    if (e.code === 'KeyA') keys.a = false;
    if (e.code === 'KeyD') keys.d = false;
  });
  document.addEventListener('mousemove', (e) => {
    if (!pointerLocked) return;
    const dy = e.movementX * MOUSE_SENSITIVITY;
    const dp = e.movementY * MOUSE_SENSITIVITY;
    mouseDeltaYaw += dy;
    mouseDeltaPitch += dp;
    localYaw += dy;
    localPitch = Math.max(-0.8, Math.min(0.8, localPitch + dp));
  });
  document.addEventListener('click', () => {
    if (pointerLocked) shoot = true;
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function createTankMesh(id, color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.6, 2),
    new THREE.MeshStandardMaterial({ color })
  );
  body.position.y = 0.3;
  body.castShadow = true;
  g.add(body);
  const turret = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.4, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x333333 })
  );
  turret.position.y = 0.75;
  turret.castShadow = true;
  g.add(turret);
  g.userData.turret = turret;
  scene.add(g);
  return g;
}

function createProjectileMesh() {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffaa00 })
  );
  m.castShadow = true;
  scene.add(m);
  return m;
}

function updateGameState(state) {
  lastState = state;
  if (state.players) {
    state.players.forEach((p) => {
      players.set(p.id, p);
      if (p.id === myId) {
        localYaw = p.yaw;
        localPitch = p.pitch;
        healthDisplay.textContent = p.health;
        healthDisplay.classList.toggle('low', p.health <= 30);
      } else {
        let mesh = gameObjects.tanks.get(p.id);
        if (!mesh) {
          mesh = createTankMesh(p.id, 0x884400);
          gameObjects.tanks.set(p.id, mesh);
        }
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.y = p.yaw;
        if (mesh.userData.turret) {
          mesh.userData.turret.rotation.x = p.pitch;
        }
        mesh.visible = p.alive;
      }
    });
  }
  if (state.projectiles) {
    const seen = new Set(state.projectiles.map((proj) => proj.id));
    gameObjects.projectiles.forEach((mesh, id) => {
      if (!seen.has(id)) {
        scene.remove(mesh);
        mesh.geometry?.dispose();
        mesh.material?.dispose();
        gameObjects.projectiles.delete(id);
      }
    });
    state.projectiles.forEach((proj) => {
      let mesh = gameObjects.projectiles.get(proj.id);
      if (!mesh) {
        mesh = createProjectileMesh();
        gameObjects.projectiles.set(proj.id, mesh);
      }
      mesh.position.set(proj.x, proj.y, proj.z);
    });
  }
}

function sendInput() {
  if (!ws || ws.readyState !== WebSocket.OPEN || myId === null) return;
  const forward = (keys.w ? 1 : 0) - (keys.s ? 1 : 0);
  const right = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
  ws.send(JSON.stringify({
    type: 'input',
    forward,
    right,
    yaw: mouseDeltaYaw,
    pitch: mouseDeltaPitch,
    shoot,
  }));
  mouseDeltaYaw = 0;
  mouseDeltaPitch = 0;
  shoot = false;
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = serverInput.value.trim() || `${protocol}//${location.host}`;
  ws = new WebSocket(url);
  ws.onopen = () => {
    connectScreen.classList.add('hidden');
    if (!scene) initScene();
    clickToPlay.classList.remove('hidden');
  };
  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'join') {
        myId = msg.id;
        if (msg.arena) arena = msg.arena;
      } else if (msg.type === 'state') {
        updateGameState(msg);
      } else if (msg.type === 'players') {
        playersDisplay.textContent = `${msg.count} player${msg.count !== 1 ? 's' : ''}`;
      }
    } catch (_) {}
  };
  ws.onclose = () => {
    connectScreen.classList.remove('hidden');
    playersDisplay.textContent = 'Disconnected';
    document.exitPointerLock?.();
  };
  ws.onerror = () => {};
}

function animate() {
  requestAnimationFrame(animate);
  if (lastState && lastState.players && myId !== null) {
    const me = lastState.players.find((p) => p.id === myId);
    if (me) {
      camera.position.set(me.x, me.y + EYE_HEIGHT, me.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = localYaw;
      camera.rotation.x = localPitch;
    }
  }
  sendInput();
  if (renderer && scene && camera) renderer.render(scene, camera);
}

connectBtn.addEventListener('click', () => {
  connect();
});

clickToPlay.addEventListener('click', () => {
  document.body.requestPointerLock?.();
});
serverInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') connect();
});

animate();
