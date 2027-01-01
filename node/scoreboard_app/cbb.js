// Turns CBBD data into scoreboard games and rankings (see README.md).

const cbbd = require('./cbbd');
const {
    MAX_GAME_MS, inWindow, shortDate, shortTime, finalLabel, teamName
} = require('./format');

// Seasons are named for the year they end in: 2026-27 is 2027. The preseason
// poll comes out in October.
function currentSeason(now = new Date()) {
    return now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
}

// The newest poll released by `when`, as rows with a rank ("also receiving
// votes" rows have none). AP and Coaches can come out on different days.
function latestPoll(rows, when = Infinity) {
    let newest = null;
    for (const r of rows) {
        const date = new Date(r.pollDate).getTime();
        if (date <= when && (newest === null || date > newest)) newest = date;
    }
    return rows.filter(r => r.ranking && new Date(r.pollDate).getTime() === newest);
}

// { status, detail } for a game, or null if it shouldn't be shown.
function describe(game, now = Date.now()) {
    const start = new Date(game.startDate).getTime();
    switch (game.status) {
        case 'final': {
            const periods = Math.max(
                (game.homePeriodPoints || []).length,
                (game.awayPeriodPoints || []).length);
            return { status: 'final', detail: finalLabel(periods - 2) };
        }
        case 'in_progress': return { status: 'live', detail: 'LIVE' };
        case 'postponed': return { status: 'pre', detail: 'PPD' };
        case 'cancelled': return { status: 'pre', detail: 'CANCELED' };
    }
    if (game.startTimeTbd) return { status: 'pre', detail: 'TBD' };
    if (start > now) return { status: 'pre', detail: shortTime(game.startDate) };
    return now - start < MAX_GAME_MS ? { status: 'live', detail: 'LIVE' } : null;
}

async function conferenceScores(conference) {
    const season = currentSeason();
    const [allGames, teams, apRows] = await Promise.all([
        cbbd.getConferenceGames(conference),
        cbbd.getTeams(season),
        cbbd.getRankings(season, 'ap')
    ]);

    return allGames
        .filter(g => inWindow(g.startDate))
        .sort((a, b) => new Date(a.startDate) - new Date(b.startDate))
        .flatMap(game => {
            const state = describe(game);
            if (!state) return [];

            const ranks = new Map(latestPoll(apRows, new Date(game.startDate).getTime())
                .map(r => [r.teamId, r.ranking]));
            const side = (id, name, points) => ({
                abbr: teams.get(id) || name.slice(0, 4).toUpperCase(),
                score: state.status === 'pre' ? null : points ?? null,
                rank: ranks.get(id) || 0
            });
            return [{
                id: `cbb-${game.id}`,
                league: 'CBB',
                ...state,
                date: shortDate(game.startDate, game.startTimeTbd),
                away: side(game.awayTeamId, game.awayTeam, game.awayPoints),
                home: side(game.homeTeamId, game.homeTeam, game.homePoints)
            }];
        });
}

// poll: 'ap' or 'coaches'. Returns { asOf, teams } or null.
async function topTeams(poll) {
    const season = currentSeason();
    for (const year of [season, season - 1]) {
        const rows = latestPoll(await cbbd.getRankings(year, poll));
        if (rows.length === 0) continue;
        return {
            // Poll dates are midnight UTC, so they are read in UTC.
            asOf: new Date(rows[0].pollDate).toLocaleDateString('en-US', {
                timeZone: 'UTC', month: 'numeric', day: 'numeric'
            }),
            teams: rows
                .sort((a, b) => a.ranking - b.ranking)
                .map(r => ({ rank: r.ranking, name: teamName(r.team) }))
        };
    }
    return null;
}

module.exports = { conferenceScores, topTeams, currentSeason, latestPoll, describe };
