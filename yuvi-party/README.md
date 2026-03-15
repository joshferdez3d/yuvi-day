# Yuvi's Birthday Party Game System

A real-time game management system for Yuvi's birthday party. A TV-facing display shows an adventure map with player tokens, scores, and videos, while the Game Master controls everything from their phone.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Set your Gemini API key (for avatar video generation)
#    Edit .env and replace 'your_gemini_api_key_here' with your actual key

# 3. Start the server
npm start
```

The server will print two URLs:
- **TV Display**: Open on the laptop connected to the TV (e.g., `http://192.168.x.x:3000/tv`)
- **GM App**: Open on the Game Master's phone (e.g., `http://192.168.x.x:3000/gm`)

Both devices must be on the same Wi-Fi network.

## GM App Panels

1. **Players** — Add guests with a name, animal, and team color (red/blue). Tokens appear on the TV map instantly.
2. **Avatars** — Take a photo of a player's sticker avatar, then generate an animated celebration video using Gemini AI.
3. **Videos** — Play preset story videos or avatar celebration clips on the TV.
4. **Scores** — Add/subtract coins in multiples of 10 for each team. Also tracks duck counts for Game 1.
5. **Map** — Activate games, move all tokens to the active game node, and declare winners. Winning team's color fills the node.

## Adding Preset Videos

Drop `.mp4` files into `public/assets/videos/preset/`. They'll appear automatically in the GM's Video panel.

## Animals (13 total)

Penguin, Koala, Monkey, Hippo, Gorilla, Giraffe, Tiger, Leopard, Lion, Elephant, Fox, Snake, Deer

## Tech Stack

- Node.js + Express (server)
- Socket.IO (real-time sync)
- Vanilla HTML/CSS/JS (no build step)
- Gemini API (avatar video generation)
- QR Code (easy GM phone connection)
