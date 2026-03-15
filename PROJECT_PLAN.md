# Yuvi's Birthday Party Game System — Project Plan

**Target Date:** March 19, 2026
**Stack:** Node.js + Express + Socket.IO + HTML/CSS/JS
**Devices:** Laptop (TV display) + GM's Phone (browser-based controller)

---

## Architecture Overview

```
┌──────────────────┐         WebSocket (Socket.IO)         ┌──────────────────┐
│   GM Mobile App  │ ◄──────────────────────────────────► │  Node.js Server  │
│  (Phone Browser) │         Local Wi-Fi Network           │  (Laptop)        │
└──────────────────┘                                       └────────┬─────────┘
                                                                    │
                                                              Serves both
                                                                    │
                                                           ┌────────▼─────────┐
                                                           │   TV Display App │
                                                           │  (Laptop Browser │
                                                           │   → HDMI to TV)  │
                                                           └──────────────────┘
```

The Node.js server runs on the laptop. Both the TV display and the GM's phone connect via browser. All state lives on the server. Socket.IO handles real-time sync.

---

## Data Model

```
Player {
  id: string
  name: string
  animal: enum (13 animals)
  team: "red" | "blue"
  avatarImagePath: string | null      // photo of sticker avatar
  avatarVideoPath: string | null      // Gemini-generated animation
}

Game {
  id: string
  name: string
  description: string
  position: { x, y }                  // node position on map
  status: "locked" | "active" | "completed"
  winnerTeam: "red" | "blue" | null
}

GameState {
  players: Player[]
  games: Game[]
  scores: { red: number, blue: number }
  activeGameId: string | null
  currentVideo: string | null          // video currently playing on TV
  mapTokenPositions: { playerId → gameId }
}
```

---

## Milestone Breakdown

### Phase 1 — Project Setup & Server Foundation
**Estimated time: 2-3 hours**

- Initialize Node.js project with Express + Socket.IO
- Set up folder structure:
  ```
  yuvi-party/
  ├── server/
  │   ├── index.js            # Express + Socket.IO server
  │   ├── state.js            # In-memory game state management
  │   └── gemini.js           # Gemini API integration
  ├── public/
  │   ├── tv/                 # TV display app
  │   │   ├── index.html
  │   │   ├── style.css
  │   │   └── app.js
  │   ├── gm/                 # GM mobile app
  │   │   ├── index.html
  │   │   ├── style.css
  │   │   └── app.js
  │   └── assets/
  │       ├── animals/        # Animal token images (placeholders)
  │       ├── map/            # Map background
  │       └── videos/         # Preset + generated videos
  ├── package.json
  └── .env                    # Gemini API key
  ```
- Implement basic Express routes: `/tv` serves TV app, `/gm` serves GM app
- Implement Socket.IO connection with room-based separation (tv room, gm room)
- Build in-memory state manager with event-driven updates

### Phase 2 — TV Display: Map & Tokens
**Estimated time: 4-5 hours**

- Create the interactive map display using HTML5 Canvas or SVG
- The map will have 5 game nodes positioned based on the image you shared
- Each node shows the game name and a visual indicator (locked/active/completed)
- Completed game nodes get colored with the winning team's color
- Player tokens rendered as circular avatars:
  - Animal image in the center
  - Colored border (red or blue) for team
  - Tokens cluster around the active game node
- Smooth token animation when moving between game nodes
- Score display overlay (Red Team vs Blue Team coins)
- Video overlay layer — when a video is triggered, it takes over the screen, plays, then returns to the map

### Phase 3 — GM App: Player Management Panel
**Estimated time: 3-4 hours**

- Mobile-responsive UI with a home screen showing 5 control panels
- **Panel 1: Player Manager**
  - Form to add a new player: name input, animal selector (dropdown with 13 animals), team selector (red/blue)
  - List of all current players showing name, animal, team
  - Ability to remove a player
  - Real-time sync — adding a player instantly shows their token on the TV map

### Phase 4 — GM App: Avatar Video Generator
**Estimated time: 3-4 hours**

- **Panel 2: Avatar Video Generator**
  - Camera capture button — opens phone camera to take a photo of the sticker avatar
  - Preview of captured image
  - "Generate Animation" button → sends image to Gemini API
  - Progress indicator while video generates
  - Preview of generated video
  - Save to player's profile
- Server-side Gemini integration:
  - Accept uploaded image
  - Call Gemini video generation API with appropriate prompt (e.g., "Animate this cartoon animal character in a fun celebratory dance")
  - Store generated video in `/assets/videos/avatars/`

### Phase 5 — GM App: Video Player & Score Manager
**Estimated time: 3-4 hours**

- **Panel 3: Video Player**
  - List of preset videos (e.g., mama/papa duck story for Game 1)
  - List of generated avatar videos (linked to player names)
  - Tap to play → video appears full-screen on TV display
  - Stop button to dismiss video and return to map
- **Panel 4: Score/Coin Manager**
  - Current scores displayed prominently for both teams
  - +10 / -10 buttons for each team
  - Score changes animate on both GM app and TV display
  - Running total visible at all times

### Phase 6 — GM App: Map Control Panel
**Estimated time: 3-4 hours**

- **Panel 5: Map Controller**
  - Visual list of all 5 games with current status
  - Tap a game to set it as "active" — tokens animate to that game's node on the TV
  - After a game completes, GM selects which team won
  - Winning team's color fills that game's node on the map
  - GM can trigger a specific player's avatar video as a celebration

### Phase 7 — Polish, Assets & Testing
**Estimated time: 4-5 hours**

- Generate placeholder animal images for all 13 animals (simple cartoon style)
- Create or refine the map background image
- Add sound effects and visual flourishes (confetti on win, token bounce animations)
- Mobile UI polish — make GM app thumb-friendly and fast
- End-to-end testing: laptop + phone on same Wi-Fi
- Stress test with 13 players added simultaneously
- Test video playback pipeline end-to-end

---

## Game Node Details (for the Map)

| # | Game Name       | Map Position | Description |
|---|----------------|-------------|-------------|
| 1 | Find Baby Ducks | Node 1      | Ongoing scavenger hunt — ducks hidden in living room |
| 2 | Thirsty Crow    | Node 2      | Straw + bottle balancing challenge |
| 3 | Hungry Croc     | Node 3      | Ball toss into crocodile mouth |
| 4 | TBD Game        | Node 4      | Arduino hookah pipe tug-of-war (visual only on screen) |
| 5 | Animal Derby    | Node 5      | Snakes & ladders style board game |

---

## Socket.IO Events

### GM → Server
| Event | Payload | Description |
|-------|---------|-------------|
| `player:add` | `{ name, animal, team }` | Add new player |
| `player:remove` | `{ playerId }` | Remove player |
| `score:update` | `{ team, delta }` | Add/subtract score (±10) |
| `game:setActive` | `{ gameId }` | Set current active game |
| `game:complete` | `{ gameId, winnerTeam }` | Mark game as won |
| `video:play` | `{ videoId }` | Play video on TV |
| `video:stop` | `{}` | Stop current video |
| `avatar:upload` | `{ playerId, imageData }` | Upload avatar photo |
| `avatar:generate` | `{ playerId }` | Trigger Gemini video generation |

### Server → TV
| Event | Payload | Description |
|-------|---------|-------------|
| `state:sync` | `GameState` | Full state sync on connect |
| `player:added` | `Player` | New player joined |
| `player:removed` | `{ playerId }` | Player removed |
| `score:updated` | `{ red, blue }` | Updated scores |
| `game:activated` | `{ gameId }` | Move tokens to this game |
| `game:completed` | `{ gameId, winnerTeam }` | Color the game node |
| `video:play` | `{ url }` | Show and play video |
| `video:stop` | `{}` | Hide video overlay |
| `avatar:ready` | `{ playerId, videoUrl }` | Avatar video generated |

---

## Technical Decisions

- **No database** — all state is in-memory on the server. The party is a single session; persistence isn't needed.
- **No frontend framework** — vanilla HTML/CSS/JS keeps things simple, fast, and avoids build steps. The TV app is mostly canvas/SVG rendering. The GM app is a straightforward mobile UI.
- **Socket.IO** — handles reconnection gracefully if the phone loses Wi-Fi briefly.
- **Gemini Video Gen API** — called server-side. The GM app uploads a photo, the server handles the API call and stores the result.
- **Local file storage** — videos saved to disk on the laptop, served as static files.

---

## Animals (13 total)

Penguin, Koala, Monkey, Hippo, Gorilla, Giraffe, Tiger, Leopard, Lion, Elephant, Fox, Snake, Deer

Each will have a placeholder token image (colored circle with animal emoji/icon as a starting point, replaceable with custom art).

---

## Open Questions / Suggestions

1. **Map design** — Should I recreate the map from your reference image programmatically (SVG), or will you provide a final background image that I overlay interactive nodes onto?

2. **Duck counter** — For Game 1 (Find Baby Ducks), should the GM app have a quick "+1 duck found" button per team, or do you want individual duck tracking per player?

3. **Animal Derby (Game 5)** — Since this is played IRL as a board game, does it need any TV visualization, or just the final result (which team won)?

4. **Preset videos** — How many preset videos will there be, and will you provide them? I'll build the system to support any number, just need to know for the UI layout.

5. **Avatar video length** — What's the ideal duration for the Gemini-generated celebration clips? I'm thinking 3-5 seconds keeps the energy up.

6. **Network** — Should I add a QR code on the TV display so the GM can quickly connect their phone to the GM app URL?

---

## Estimated Total Timeline

| Phase | Task | Hours |
|-------|------|-------|
| 1 | Project setup & server | 2-3 |
| 2 | TV map & tokens | 4-5 |
| 3 | GM player management | 3-4 |
| 4 | GM avatar generator | 3-4 |
| 5 | GM video player & scores | 3-4 |
| 6 | GM map control | 3-4 |
| 7 | Polish & testing | 4-5 |
| **Total** | | **22-29 hours** |

We have ~3 weeks until March 19 — plenty of time to build this iteratively and test well.
