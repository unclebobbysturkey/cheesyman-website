// Turns CFBD data into scoreboard games (payload v1 format, see README.md).

const cfbd = require('./cfbd');
const {
    MAX_GAME_MS, inWindow, shortDate, shortTime, finalLabel, teamName
} = require('./format');

// Poll used for the "#N" next to team names. Other options in CFBD:
// 'Coaches Poll', 'Playoff Committee Rankings' (late season only).
const RANK_POLL = 'AP Top 25';

// Timezone for game dates shown on the device ("FINAL 12/5").
const DISPLAY_TZ = 'America/New_York';

const MAX_ABBR = 5; // device field width

// A CFB season runs Aug-Jan, so January bowl games belong to last year's season.
function currentSeason(now = new Date()) {
    return now.getMonth() < 7 ? now.getFullYear() - 1 : now.getFullYear();
}

// CFBD abbreviation, or a made-up one for the ~1000 lower-division teams that
// don't have one: initials for multi-word names ("Sam Houston" -> "SH"),
// otherwise the first 4 letters ("Howard" -> "HOWA").
function abbreviate(team, fallbackName) {
    const abbr = team && team.abbreviation;
    if (abbr && abbr.length <= MAX_ABBR) return abbr.toUpperCase();

    const name = (team && team.school) || fallbackName || '???';
    const words = name.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean);
    const guess = words.length > 1 ? words.map(w => w[0]).join('') : name.slice(0, 4);
    return guess.toUpperCase().slice(0, MAX_ABBR);
}

// Poll ranks going INTO a game, as Map(teamId -> rank).
//
// CFBD's regular-season poll "week W" is the ranking released before week W's
// games (week 1 is the preseason poll), so a week-W game uses the week-W poll.
// Postseason games use the last regular-season poll. Note: CFBD returns weeks
// in no particular order, so this never relies on array position.
function ranksForGame(rankings, game) {
    const regular = rankings
        .filter(r => r.seasonType === 'regular')
        .sort((a, b) => a.week - b.week);
    if (regular.length === 0) return new Map();

    let entry;
    if (game.seasonType === 'regular') {
        entry = [...regular].reverse().find(r => r.week <= game.week);
    } else {
        entry = regular[regular.length - 1];
    }
    if (!entry) return new Map();

    const poll = entry.polls.find(p => p.poll === RANK_POLL);
    return new Map((poll ? poll.ranks : []).map(r => [r.teamId, r.rank]));
}

// "FINAL 12/5", "F/OT 10/24", "F/2OT 12/5" - max 10 chars. When the long
// label doesn't fit with the date, a shorter one is used ("F 10/10",
// "F2OT 10/10") so the date is never cut off.
function finalDetail(game) {
    const periods = Math.max(
        (game.homeLineScores || []).length,
        (game.awayLineScores || []).length);
    const overtimes = periods - 4;
    const labels = overtimes <= 0 ? ['FINAL', 'F']
        : overtimes === 1 ? ['F/OT', 'FOT']
        : [`F/${overtimes}OT`, `F${overtimes}OT`];

    const date = new Date(game.startDate).toLocaleDateString('en-US', {
        timeZone: DISPLAY_TZ, month: 'numeric', day: 'numeric'
    });
    for (const label of labels) {
        const text = `${label} ${date}`;
        if (text.length <= 10) return text;
    }
    return labels[0];
}

function toScoreboardGame(game, teams, ranks) {
    const side = (id, name, points) => ({
        abbr: abbreviate(teams.byId.get(id), name),
        score: points,
        rank: ranks.get(id) || 0
    });

    return {
        id: `cfb-${game.id}`,
        league: 'CFB',
        status: 'final',
        detail: finalDetail(game),
        away: side(game.awayId, game.awayTeam, game.awayPoints),
        home: side(game.homeId, game.homeTeam, game.homePoints)
    };
}

// The most recent completed game for `school`, as a scoreboard game, or null.
// Looks at the current season first, then last season (e.g. in early August).
async function lastGame(school) {
    const teams = await cfbd.getTeams();
    const team = teams.bySchool.get(school.toLowerCase());
    if (!team) {
        const error = new Error(`Unknown CFB team: ${school}`);
        error.status = 404;
        throw error;
    }

    const season = currentSeason();
    for (const year of [season, season - 1]) {
        const games = await cfbd.getGames(year, team.school);
        const completed = games
            .filter(g => g.completed && g.homePoints != null && g.awayPoints != null)
            .sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
        if (completed.length === 0) continue;

        const game = completed[completed.length - 1];
        const ranks = ranksForGame(await cfbd.getRankings(year), game);
        return toScoreboardGame(game, teams, ranks);
    }
    return null;
}

// { status, detail } for a game, or null if it shouldn't be shown.
function describe(game, now = Date.now()) {
    if (game.completed) {
        const periods = Math.max(
            (game.homeLineScores || []).length,
            (game.awayLineScores || []).length);
        return { status: 'final', detail: finalLabel(periods - 4) };
    }
    if (game.startTimeTBD) return { status: 'pre', detail: 'TBD' };
    const start = new Date(game.startDate).getTime();
    if (start > now) return { status: 'pre', detail: shortTime(game.startDate) };
    return now - start < MAX_GAME_MS ? { status: 'live', detail: 'LIVE' } : null;
}

async function conferenceScores(conference) {
    const season = currentSeason();
    const [allGames, teams, rankings] = await Promise.all([
        cfbd.getConferenceGames(season, conference),
        cfbd.getTeams(),
        cfbd.getRankings(season)
    ]);

    return allGames
        .filter(g => inWindow(g.startDate))
        .sort((a, b) => new Date(a.startDate) - new Date(b.startDate))
        .flatMap(game => {
            const state = describe(game);
            if (!state) return [];
            return [{
                ...toScoreboardGame(game, teams, ranksForGame(rankings, game)),
                ...state,
                date: shortDate(game.startDate, game.startTimeTBD)
            }];
        });
}

const POLLS = { ap: 'AP Top 25', coaches: 'Coaches Poll' };

// The newest entry holding `pollName`. Postseason polls come after every regular week.
function latestPoll(rankings, pollName) {
    const order = r => (r.seasonType === 'regular' ? 0 : 1000) + r.week;
    const newest = rankings
        .filter(r => r.polls.some(p => p.poll === pollName && p.ranks.length > 0))
        .sort((a, b) => order(b) - order(a))[0];
    if (!newest) return null;
    return {
        asOf: newest.seasonType === 'regular' ? `WK ${newest.week}` : 'FINAL',
        ranks: newest.polls.find(p => p.poll === pollName).ranks
    };
}

// poll: 'ap' or 'coaches'. Returns { asOf, teams } or null.
async function topTeams(poll) {
    const season = currentSeason();
    for (const year of [season, season - 1]) {
        const latest = latestPoll(await cfbd.getRankings(year), POLLS[poll]);
        if (!latest) continue;
        return {
            asOf: latest.asOf,
            teams: latest.ranks
                .filter(r => r.rank)
                .sort((a, b) => a.rank - b.rank)
                .map(r => ({ rank: r.rank, name: teamName(r.school) }))
        };
    }
    return null;
}

module.exports = {
    lastGame, conferenceScores, topTeams,
    abbreviate, ranksForGame, finalDetail, currentSeason, latestPoll, describe
};
