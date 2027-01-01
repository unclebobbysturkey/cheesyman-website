// api.collegebasketballdata.com access for the scoreboard, with caching.

const { cached } = require('./cache');
const { client } = require('./upstream');
const { HOUR, DAY, nearGameTime } = require('./format');

const cbbdGet = client('cbbd', 'https://api.collegebasketballdata.com');

// Team abbreviations, as Map(teamId -> abbreviation).
function getTeams(season) {
    return cached(`cbb:teams:${season}`, 24 * HOUR, async () => {
        const teams = await cbbdGet(`/teams?season=${season}`);
        return new Map(teams.map(t => [t.id, t.abbreviation]));
    });
}

// Games around today for one conference. The range is padded by a day each
// side so a cached copy still covers the whole scores window.
function getConferenceGames(conference) {
    const ttl = games => games.some(g => nearGameTime(g.startDate)) ? HOUR / 4 : HOUR;
    return cached(`cbb:conf:${conference}`, ttl, () => {
        const day = offset => new Date(Date.now() + offset * DAY).toISOString();
        return cbbdGet(`/games?conference=${encodeURIComponent(conference)}` +
            `&startDateRange=${day(-8)}&endDateRange=${day(8)}`);
    });
}

// poll: 'ap' or 'coaches'. This API's year parameter is `season`; it ignores
// `year` and returns every season.
function getRankings(season, poll) {
    return cached(`cbb:rankings:${season}:${poll}`, 6 * HOUR, () =>
        cbbdGet(`/rankings?season=${season}&pollType=${poll}`));
}

module.exports = { getTeams, getConferenceGames, getRankings };
