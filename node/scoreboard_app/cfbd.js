// api.collegefootballdata.com access for the scoreboard, with caching.
//
// Call budget: the CFBD plan allows ~5000 calls/month, shared with the rest of
// the site. With the TTLs below, a scoreboard running 24/7 costs at most
// ~24 (games) + 4 (rankings) + 1 (teams) = ~29 calls/day per team/season,
// i.e. under 1000/month.

const { cached } = require('./cache');

const BASE_URL = 'https://api.collegefootballdata.com';
const token = process.env.TOKEN;

const HOUR = 60 * 60 * 1000;
const TTL = {
    teams: 24 * HOUR,    // ~1.5MB, changes a few times a year
    games: 1 * HOUR,     // "last game" only changes once a week
    rankings: 6 * HOUR   // polls come out once a week
};

async function cfbdGet(path) {
    if (!token) throw new Error('TOKEN is not set (add it to node/scoreboard_app/.env)');

    const response = await fetch(`${BASE_URL}${path}`, {
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        }
    });

    const remaining = response.headers.get('x-calllimit-remaining');
    console.log(`[cfbd] GET ${path} -> ${response.status}` +
        (remaining ? ` (calls remaining: ${remaining})` : ''));

    if (!response.ok) {
        throw new Error(`CFBD ${path} returned ${response.status}`);
    }
    return response.json();
}

// All teams (every division), indexed by id and by lowercase school name.
// Only the fields the scoreboard needs are kept, so the 1.5MB list isn't held in memory.
function getTeams() {
    return cached('cfb:teams', TTL.teams, async () => {
        const teams = await cfbdGet('/teams');
        const byId = new Map();
        const bySchool = new Map();
        for (const t of teams) {
            const slim = { id: t.id, school: t.school, abbreviation: t.abbreviation || null };
            byId.set(t.id, slim);
            bySchool.set(t.school.toLowerCase(), slim);
        }
        return { byId, bySchool };
    });
}

function getGames(year, school) {
    return cached(`cfb:games:${year}:${school.toLowerCase()}`, TTL.games, () =>
        cfbdGet(`/games?year=${year}&team=${encodeURIComponent(school)}`));
}

function getRankings(year) {
    return cached(`cfb:rankings:${year}`, TTL.rankings, () =>
        cfbdGet(`/rankings?year=${year}`));
}

module.exports = { getTeams, getGames, getRankings };
