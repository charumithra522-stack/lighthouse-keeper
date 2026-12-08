# Lighthouse Keeper

**G0145 — Lighthouse Keeper** is a single-player, browser-based canvas game. The keeper explores a storm-swept island, gathers four resource types, repairs three lighthouse systems, activates the beacon, and survives escalating hazards across four missions.

## Game Objectives

- Collect metal, electrical, mechanical, and energy resources.
- Repair the generator, rotating mechanism, and control panel.
- Hold the beacon control when all systems are ready.
- Survive debris, fog creatures, wind, ocean edges, and lightning.
- Complete all four missions and unlock the campaign-ending Level 4 victory.

## Features

- Four-mission campaign with a four-tier difficulty progression
- HTML5 Canvas rendering and atmospheric storm visuals
- Health, score, timer, repair, resource, and lighthouse-status HUD
- Keyboard movement and repair/beacon controls
- Pause, resume, restart, retry, mission selection, and main-menu flows
- Victory and lose overlays
- Star ratings and final score breakdowns
- Per-level unlocks, campaign completion, best scores, and saved stars
- Primary save data with backup and corrupt-save recovery
- Synthesized Web Audio ambience, effects, and music
- Sound, volume, sound-effects, reduced-motion, and control-hint settings

## Four Levels

| Level | Mission | Difficulty | Time | Description |
|---|---|---:|---:|---|
| 1 | First Light | Easy | 15:00 | Mild weather introduces exploration, resources, repairs, and beacon activation. |
| 2 | Storm Approaches | Medium | 10:00 | Storm weather increases rain, wind, debris, and movement pressure. |
| 3 | The Broken Beacon | Hard | 9:00 | Adds the broken-beacon power interruption sequence and stronger hazards. |
| 4 | The Final Storm | Expert | 7:30 | Severe weather adds the final storm-surge and beacon-alignment objective. |

## Controls

| Key | Action |
|---|---|
| `W` / `A` / `S` / `D` or arrow keys | Move |
| `E` | Repair a nearby system |
| `Space` | Charge and align the beacon |
| `P` or `Escape` | Pause or resume |
| `R` | Restart the current mission |
| `1` / `2` / `3` | Debug weather preset selection: mild, storm, severe |

Mouse controls are provided for menus, mission selection, settings, pause, restart, and mission actions.

## Technologies Used

- HTML5
- CSS3
- JavaScript ES6
- HTML5 Canvas 2D
- Web Audio API
- Browser `localStorage`
- Node.js built-in test runner for automated tests

## Project Structure

```text
.
├── index.html          # Main page, menus, HUD, and game overlays
├── style.css           # Layout, responsive UI, canvas shell, and menu themes
├── game.js             # Game loop, movement, hazards, repairs, and rendering
├── script.js           # Main-menu, level-selection, settings, and UI flows
├── audio.js            # Synthesized ambience and sound effects
├── save.js             # Progress/settings persistence and save recovery
├── scoring.js          # Score calculation, objectives, and star ratings
├── scoring.test.js     # Automated scoring and save-result tests
├── README.md           # Project documentation
└── debug.log           # Local browser/Crashpad diagnostic log
```

## Installation

No package installation is required. A modern browser and a local static file server are sufficient.

Optional Node.js command-line tools can run the automated tests:

```powershell
node --test scoring.test.js
```

## Run Locally

1. Open a terminal in the project directory.
2. Start a static server:

```powershell
npx serve -l 4173
```

3. Open `http://localhost:4173/` in a browser.

Alternatively, serve the directory with another static server. The game uses only relative assets and browser APIs.

## Gameplay Instructions

1. Select **Play** or open **Select Level** from the main menu.
2. Read the mission introduction and select **Begin Mission**.
3. Move across the island and collect glowing resources.
4. Stand near a lighthouse station and hold `E` while the required resources are available.
5. Complete prerequisite repairs in the indicated order.
6. Hold `Space` after all three systems are repaired to charge and align the beacon.
7. Avoid hazards and preserve health; the timer or zero health ends the run as a loss.
8. Win to record the score, star rating, and next-level unlock.

## Save System

- Progress is stored under `lighthouseKeeper.levelProgress.v1`.
- A backup copy is stored under `lighthouseKeeper.levelProgress.backup.v1`.
- Settings are stored under `lighthouseKeeper.settings.v1` with a backup copy.
- Best score and highest star rating are preserved per level.
- Completing a level unlocks the following level; completing Level 4 sets campaign completion.
- Corrupt primary data is archived and the system attempts to recover valid backup data.
- Progress can be cleared using **Reset Progress** in mission selection. Settings are retained.

## Testing Information

Automated verification is provided by `scoring.test.js` using Node.js `node:test`. It checks:

- Scoring configurations for all four levels
- Final score and breakdown calculations
- Star thresholds
- Objective completion
- Best-score and star preservation
- Reward-ledger duplicate prevention
- Game-shaped run-state compatibility

Run it with:

```powershell
node --test scoring.test.js
```

Browser verification should include main-menu navigation, mission start, pause/resume, restart, level selection, victory, loss, save persistence, and completion of Missions 1–4. The automated scoring suite does not replace browser interaction testing.
