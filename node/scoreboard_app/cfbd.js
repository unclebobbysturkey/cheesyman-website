// api.collegefootballdata.com access for the scoreboard, with caching.
//
// Call budget: the CFBD plan allows ~5000 calls/month, shared with the rest of
// the site. With the TTLs below, a scoreboard running 24/7 costs at most
// ~24 (games) + 4 (rankings) + 1 (teams) = ~29 calls/day per team/season,
// i.e. under 1000/month. A board left on one conference's scores costs up to
// 24 calls/day, plus 3 more for each hour with a game on.

const { cached } = require('./cache');
const { client } = require('./upstream');
const { HOUR, nearGameTime } = require('./format');

const TTL = {
    teams: 24 * HOUR,    // ~1.5MB, changes a few times a year
    games: 1 * HOUR,     // "last game" only changes once a week
    rankings: 6 * HOUR   // polls come out once a week
};

const cfbdGet = client('cfbd', 'https://api.collegefootballdata.com');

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

// One conference's whole season (this API has no date filter).
function getConferenceGames(year, conference) {
    const ttl = games => games.some(g => nearGameTime(g.startDate)) ? HOUR / 4 : TTL.games;
    return cached(`cfb:conf:${year}:${conference}`, ttl, () =>
        cfbdGet(`/games?year=${year}&conference=${encodeURIComponent(conference)}`));
}

function getRankings(year) {
    return cached(`cfb:rankings:${year}`, TTL.rankings, () =>
        cfbdGet(`/rankings?year=${year}`));
}

module.exports = { getTeams, getGames, getConferenceGames, getRankings };
