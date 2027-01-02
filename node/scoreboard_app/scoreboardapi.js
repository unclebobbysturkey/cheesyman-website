// Desk scoreboard backend for cheesyman.com
// Serves compact, display-ready score data to the ESP32 desk scoreboard
// (arduino-projects/projects/desk-scoreboard). The device has a 20x4 LCD and
// little memory, so this service does the heavy lifting: it trims upstream
// API responses down to short abbreviations, scores, and a status string.
// Routes: GET /scoreboard_api/ping, /scoreboard_api/poc,
//         /scoreboard_api/cfb/last/:school,
//         /scoreboard_api/scores/:sport/:conf, /scoreboard_api/rankings/:sport/:poll
// Port: 3010

require('dotenv').config();

const express = require('express');
const cfb = require('./cfb'); // after dotenv: reads TOKEN on load
const cbb = require('./cbb');
const { findConference } = require('./conferences');
const app = express();
const port = process.env.PORT || 3010;

// Bump this if the payload shape changes in a way old firmware can't read.
// The device rejects any payload whose `v` it doesn't know.
const PAYLOAD_VERSION = 1;

// How often the device should poll, in seconds. Sent in every payload so the
// polling rate can be changed without reflashing.
const REFRESH_SEC = 30;

// Nothing on screen can change (finished games only): poll slowly.
const IDLE_REFRESH_SEC = 300;

// Polls come out once a week.
const RANKINGS_REFRESH_SEC = 3600;

const SPORTS = new Map([['cfb', cfb], ['cbb', cbb]]);
const POLL_NAMES = new Map([['ap', 'AP'], ['coaches', 'COACHES']]);

// Builds the envelope every games response uses.
function buildPayload(games, message = '', refreshSec = REFRESH_SEC) {
    return {
        v: PAYLOAD_VERSION,
        serverTime: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        refreshSec,
        message,
        games
    };
}

// Health check for the device and for curl. Not cached by nginx in any useful way.
app.get('/scoreboard_api/ping', (req, res) => {
    res.json({ ok: true, serverTime: new Date().toISOString() });
});

// Proof-of-concept data. Shaped exactly like the real feed will be, but made
// up. The live game's clock and scores are derived from the current time, so
// each poll shows something different. That proves the device is getting
// fresh data end to end (WiFi -> Cloudflare -> nginx -> this app).
app.get('/scoreboard_api/poc', (req, res) => {
    const now = new Date();
    const minute = now.getUTCMinutes();
    const second = now.getUTCSeconds();

    // A 60-minute "game": four 15-minute quarters that restart every hour.
    const quarter = Math.floor(minute / 15) + 1;
    const secondsLeft = 15 * 60 - ((minute % 15) * 60 + second);
    const clock = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

    const games = [
        {
            id: 'poc-live',
            league: 'CFB',
            status: 'live',
            detail: `Q${quarter} ${clock}`,
            away: { abbr: 'TEX', score: 3 * Math.floor(minute / 7), rank: 3 },
            home: { abbr: 'OU', score: 7 * Math.floor(minute / 9), rank: 0 }
        },
        {
            id: 'poc-final',
            league: 'CBB',
            status: 'final',
            detail: 'FINAL',
            away: { abbr: 'KU', score: 78, rank: 12 },
            home: { abbr: 'BAY', score: 81, rank: 9 }
        },
        {
            id: 'poc-pre',
            league: 'EPL',
            status: 'pre',
            detail: '2:30PM',
            away: { abbr: 'ARS', score: null, rank: 0 },
            home: { abbr: 'LIV', score: null, rank: 0 }
        }
    ];

    res.json(buildPayload(games, 'POC data'));
});

// The most recent completed CFB game for a school (full CFBD school name,
// case-insensitive), e.g. /scoreboard_api/cfb/last/Indiana
app.get('/scoreboard_api/cfb/last/:school', async (req, res) => {
    const { school } = req.params;
    try {
        const game = await cfb.lastGame(school);
        const games = game ? [game] : [];
        res.json(buildPayload(games, game ? '' : 'No recent game', IDLE_REFRESH_SEC));
    } catch (error) {
        console.error(`Error building last game for ${school}:`, error);
        res.status(error.status || 500).json({ error: error.message });
    }
});

// Last week's and the coming week's games for a conference, oldest first,
// e.g. /scoreboard_api/scores/cfb/b1g
app.get('/scoreboard_api/scores/:sport/:conf', async (req, res) => {
    const sportKey = req.params.sport.toLowerCase();
    const sport = SPORTS.get(sportKey);
    const conf = findConference(req.params.conf);
    if (!sport || !conf) return res.status(404).json({ error: 'Unknown sport or conference' });

    try {
        const games = await sport.conferenceScores(conf[sportKey]);
        res.json(buildPayload(games, games.length ? '' : 'No games', IDLE_REFRESH_SEC));
    } catch (error) {
        console.error(`Error building ${sportKey} scores for ${conf.code}:`, error);
        res.status(500).json({ error: 'Failed to load scores' });
    }
});

// The latest Top 25, e.g. /scoreboard_api/rankings/cbb/ap
app.get('/scoreboard_api/rankings/:sport/:poll', async (req, res) => {
    const sportKey = req.params.sport.toLowerCase();
    const pollKey = req.params.poll.toLowerCase();
    const sport = SPORTS.get(sportKey);
    if (!sport || !POLL_NAMES.has(pollKey)) {
        return res.status(404).json({ error: 'Unknown sport or poll' });
    }

    try {
        const top = await sport.topTeams(pollKey);
        const { games, ...envelope } = buildPayload([], top ? '' : 'No poll yet', RANKINGS_REFRESH_SEC);
        res.json({
            ...envelope,
            league: sportKey.toUpperCase(),
            poll: POLL_NAMES.get(pollKey),
            asOf: top ? top.asOf : '',
            teams: top ? top.teams : []
        });
    } catch (error) {
        console.error(`Error building ${sportKey} ${pollKey} rankings:`, error);
        res.status(500).json({ error: 'Failed to load rankings' });
    }
});

app.listen(port, () => {
    console.log(`Scoreboard API server is running on port ${port}`);
});
