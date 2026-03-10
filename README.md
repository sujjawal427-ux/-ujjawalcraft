# UjjawalCraft Multiplayer v2.0

## Quick Start (2 minutes)

### Step 1 — Install Node.js
Download from: https://nodejs.org (LTS version)

### Step 2 — Install dependencies
```bash
cd ujjawalcraft-multiplayer
npm install
```

### Step 3 — Start the server
```bash
npm start
```
Server starts on **http://localhost:3000**

### Step 4 — Share with friends
Find your local IP address:
- **Windows**: `ipconfig` → look for IPv4 Address
- **Mac/Linux**: `ifconfig` or `ip addr`

Share: **http://YOUR-IP:3000**

Anyone on your WiFi network can join!

---

## Deploy Online (Free — Render.com)

1. Create account at https://render.com
2. Connect your GitHub repo
3. New → Web Service → select repo
4. Build command: `npm install`
5. Start command: `npm start`
6. Share the provided URL globally!

---

## Controls

### PC
| Key | Action |
|-----|--------|
| WASD | Move |
| SPACE | Jump / Swim Up |
| SHIFT | Swim Down |
| LMB | Break block / Attack |
| RMB | Place block / Use bucket |
| 1-9 | Select hotbar slot |
| T | Open chat |
| F | Toggle fly mode |
| ESC | Pause |

### Mobile
- **Left joystick** — move
- **Right joystick** — look around
- **⬆ button** — jump
- **⚔ button** — attack/break
- **🧱 button** — place block
- **💬 button** — chat

---

## Features
- ✅ Real-time multiplayer (up to 50 players)
- ✅ Text chat (press T)
- ✅ Voice chat (WebRTC, microphone required)
- ✅ Mobile touch controls
- ✅ Giant castle at X=100, Z=100 (Y=300 towers)
- ✅ "BABUSAHEB" written in cobblestone on the castle
- ✅ Player models with name tags
- ✅ Block sync across all players
- ✅ Water bucket sync
- ✅ Sword combat

---

## File Structure
```
ujjawalcraft-multiplayer/
├── server.js          ← Node.js multiplayer server
├── package.json       ← Dependencies (express, socket.io)
├── README.md          ← This file
└── public/
    └── index.html     ← Complete game client (3000+ lines)
```
