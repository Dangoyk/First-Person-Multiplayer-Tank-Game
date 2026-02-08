# Tank Game — Online First-Person Multiplayer

A browser-based first-person multiplayer tank game. Run the server, open the URL, connect, and fight other players in a 3D arena.

## Run

```bash
npm install
npm start
```

Then open **http://localhost:8080** in your browser. Use a second browser or incognito window (or another device on the same network) to join as another player.

## Controls

- **W / S** — Move forward / backward  
- **A / D** — Strafe left / right  
- **Mouse** — Look (after pointer lock)  
- **Click** — Shoot  

After connecting, click **"Click to lock pointer and play"** to lock the mouse and start moving.

## Tech

- **Server**: Node.js, `ws` (WebSocket), authoritative game loop at 30 ticks/sec  
- **Client**: Three.js (ES modules), first-person camera, pointer lock  

## Deploy on Railway

1. Push your repo to GitHub (or connect Railway to your repo).
2. In [Railway](https://railway.app), **New Project** → **Deploy from GitHub** → select this repo.
3. Railway sets `PORT` automatically; the app uses it. No extra config needed.
4. Add a **domain** in the service settings so you get `https://your-app.up.railway.app`.
5. Open that URL; the client will connect to `wss://` on the same host.

WebSockets work on Railway without extra setup. The server serves the game and the WebSocket on the same port.
