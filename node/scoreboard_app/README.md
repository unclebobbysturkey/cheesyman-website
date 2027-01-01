# scoreboard_app

Backend for the ESP32 desk scoreboard (`arduino-projects/projects/desk-scoreboard`).

The device has a 20x4 character LCD and limited memory, so this service does the work.
It turns upstream sports API data into short, display-ready fields, and the device only
lays them out.

Port **3010**, routed by nginx at `/scoreboard_api/`.

## Routes

| Route | Purpose |
|---|---|
| `GET /scoreboard_api/ping` | Health check: `{ ok, serverTime }` |
| `GET /scoreboard_api/poc` | Made-up games in the real payload format. The live game's clock and scores change with the time of day, so each poll looks different. |
| `GET /scoreboard_api/cfb/last/:school` | The school's most recent completed CFB game, with AP ranks going into that game. `:school` is the CFBD school name, case-insensitive (`Indiana`, `Ohio%20State`). Unknown school → 404. |
| `GET /scoreboard_api/scores/:sport/:conf` | A conference's games from the last 7 days and the next 7, oldest first. `:sport` is `cfb` or `cbb`. `:conf` is `b1g`, `sec`, `acc`, `b12` or `pac` (`conferences.js`). |
| `GET /scoreboard_api/rankings/:sport/:poll` | The latest Top 25. `:poll` is `ap` or `coaches`. |

## Data sources

The service calls api.collegefootballdata.com and api.collegebasketballdata.com directly. Both use the same token and share one monthly call limit. It needs `TOKEN` (the same CFBD bearer token that `rankings_app` uses) in `node/scoreboard_app/.env`:

```
TOKEN=<cfbd token>
```

That call limit is also shared with the rest of the site, so every upstream call is cached in memory (`cache.js`). If a refresh fails, the stale value is served instead.

| Data | TTL | Notes |
|---|---|---|
| `/teams` | 24h | Used for abbreviations. About 1,000 lower-division teams have none, so one is generated (`Sam Houston` → `SH`). |
| `/games` | 1h | Per team and season, or per conference. Conference games refresh every 15 min around game time. |
| `/rankings` | 6h | Per season. Poll "week W" is the ranking going into week W's games; postseason games use the last regular-season poll. CBB polls are dated, so a game uses the newest poll released before it. |

Even polled 24/7, that's under ~30 CFBD calls a day per team. Each call logs the remaining quota, e.g. `[cfbd] GET /games... -> 200 (calls remaining: 4918)`.

Final games are shown as `FINAL 12/5`, `F/OT 10/24` or `F/2OT 12/5` (a shorter label is used when needed so the date always fits). Their payloads send `refreshSec: 300`, since nothing on screen can change.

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
| `detail` | At most 10 chars: clock, `LIVE`, `FINAL`, `F/OT`, start time (`3:30P`), `TBD`, `PPD` or `CANCELED`. |
| `date` | `/scores` only: `12/18`. Dates and times there are US Central, to match the device's clock (`DISPLAY_TZ` in `format.js`). |
| `abbr` | At most 5 chars. |
| `score` | Number, or `null` before the game starts. |
| `rank` | Poll rank, `0` for unranked. |

Longer strings are truncated on the device. A `/scores` response can hold 30+ games.

### Rankings

`/rankings` uses the same envelope with these fields instead of `games`:

```json
{ "league": "CBB", "poll": "AP", "asOf": "12/21", "teams": [{ "rank": 1, "name": "Illinois" }] }
```

`asOf` is a date for CBB, and `WK 15` or `FINAL` for CFB, whose polls have no date. `name` is ASCII, at most 17 chars. Tied teams share a rank.

## Running locally

```bash
npm install
npm test
node scoreboardapi.js
curl http://localhost:3010/scoreboard_api/poc
```

To point the device at your PC instead of the live site, set `API_BASE_URL` in the
firmware's `include/config.h` to `http://<your-pc-ip>:3010/scoreboard_api`.
