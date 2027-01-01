// Run with: npm test (needs no token or network)
const test = require('node:test');
const assert = require('node:assert');

const cfb = require('../cfb');
const cbb = require('../cbb');
const { shortDate, shortTime, teamName, inWindow } = require('../format');

const NOW = Date.parse('2026-12-31T22:00:00Z');

test('dates and times are Central; TBD dates are read in Eastern', () => {
    assert.equal(shortTime('2027-01-02T18:00:00Z'), '12:00P');
    assert.equal(shortDate('2027-01-02T02:00:00Z'), '1/1');
    assert.equal(shortDate('2027-01-02T05:00:00Z', true), '1/2');
});

test('scores window is 7 days each way', () => {
    assert.ok(inWindow('2026-12-25T00:00:00Z', NOW));
    assert.ok(!inWindow('2026-12-24T00:00:00Z', NOW));
    assert.ok(!inWindow('2027-01-08T00:00:00Z', NOW));
});

test('team names are ASCII and at most 17 characters', () => {
    assert.equal(teamName('San José State'), 'San Jose State');
    assert.equal(teamName('Northwestern State'), 'Northwestern St');
    assert.equal(teamName('George Washington'), 'George Washington');
});

test('cfb game states', () => {
    const game = { startDate: '2026-12-31T20:00:00Z', completed: false };
    assert.equal(cfb.describe(game, NOW).status, 'live');
    assert.equal(cfb.describe({ ...game, startDate: '2026-12-31T10:00:00Z' }, NOW), null);
    assert.deepEqual(cfb.describe({ ...game, completed: true, homeLineScores: [0, 7, 0, 7, 3, 6] }, NOW),
        { status: 'final', detail: 'F/2OT' });
});

test('cbb game states', () => {
    const game = { startDate: '2027-01-01T01:00:00Z', status: 'scheduled' };
    assert.deepEqual(cbb.describe(game, NOW), { status: 'pre', detail: '7:00P' });
    assert.equal(cbb.describe({ ...game, startTimeTbd: true }, NOW).detail, 'TBD');
    assert.equal(cbb.describe({ ...game, status: 'postponed' }, NOW).detail, 'PPD');
    assert.deepEqual(cbb.describe({ ...game, status: 'final', homePeriodPoints: [30, 30, 9] }, NOW),
        { status: 'final', detail: 'F/OT' });
});

test('cbb latest poll skips unranked rows and respects the cutoff', () => {
    const rows = [
        { pollDate: '2026-12-14T00:00:00Z', ranking: 1, team: 'Old' },
        { pollDate: '2026-12-21T00:00:00Z', ranking: 1, team: 'New' },
        { pollDate: '2026-12-21T00:00:00Z', ranking: null, team: 'Votes' }
    ];
    assert.deepEqual(cbb.latestPoll(rows).map(r => r.team), ['New']);
    assert.deepEqual(cbb.latestPoll(rows, Date.parse('2026-12-20T00:00:00Z')).map(r => r.team), ['Old']);
});

test('cfb latest poll ignores array order and prefers postseason', () => {
    const entry = (seasonType, week) =>
        ({ seasonType, week, polls: [{ poll: 'AP Top 25', ranks: [{ rank: 1 }] }] });
    assert.equal(cfb.latestPoll([entry('regular', 15), entry('regular', 4)], 'AP Top 25').asOf, 'WK 15');
    assert.equal(cfb.latestPoll([entry('postseason', 1), entry('regular', 15)], 'AP Top 25').asOf, 'FINAL');
    assert.equal(cfb.latestPoll([], 'AP Top 25'), null);
});
