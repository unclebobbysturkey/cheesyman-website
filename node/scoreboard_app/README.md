# scoreboard_app

Backend for the ESP32 desk scoreboard (`arduino-projects/projects/desk-scoreboard`).

The device has a 16x4 character LCD and limited memory, so this service does the work.
It turns upstream sports API data into short, display-ready fields, and the device only
lays them out.

Port **3010**, routed by nginx at `/scoreboard_api/`.

## Routes

| Route | Purpose |
|---|---|
| `GET /scoreboard_api/ping` | Health check: `{ ok, serverTime }` |
| `GET /scoreboard_api/poc` | Made-up games in the real payload format. The live game's clock and scores change with the time of day, so each poll looks different. |

## Payload format (v1)

```json
{
  "v": 1,
  "serverTime": "2026-12-10T18:04:00Z",
  "refreshSec": 30,
  "message": "",
  "games": [
    {
      "id": "poc-live",
      "league": "CFB",
      "status": "live",
      "detail": "Q3 4:12",
      "away": { "abbr": "TEX", "score": 17, "rank": 3 },
      "home": { "abbr": "OU",  "score": 21, "rank": 0 }
    }
  ]
}
```

| Field | Notes |
|---|---|
| `v` | Payload version. The firmware rejects versions it doesn't know. Bump it for breaking changes only. |
| `refreshSec` | How often the device polls. Change it here without reflashing (the firmware enforces a 10s floor). |
| `message` | Optional, at most 16 chars. Shown when there are no games. |
| `league` | At most 4 chars. |
| `status` | `pre`, `live`, or `final`. |
| `detail` | At most 10 chars, shown top-right: clock, `FINAL`, or kickoff time. |
| `abbr` | At most 5 chars. |
| `score` | Number, or `null` before the game starts. |
| `rank` | Poll rank, `0` for unranked. |

Longer strings are truncated on the device. Up to 12 games are shown.

## Running locally

```bash
npm install
node scoreboardapi.js
curl http://localhost:3010/scoreboard_api/poc
```

To point the device at your PC instead of the live site, set `API_BASE_URL` in the
firmware's `include/config.h` to `http://<your-pc-ip>:3010/scoreboard_api`.
