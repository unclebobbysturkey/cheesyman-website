// Helpers shared by both sports: the scores window, and text that fits the LCD.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Start times are shown in the same timezone as the device's own clock
// (TZ_INFO in the firmware's config.h).
const DISPLAY_TZ = 'America/Chicago';

// Games with no start time yet are stored upstream as midnight Eastern, so
// their date is only right when read in Eastern.
const TBD_TZ = 'America/New_York';

// Scores show games from the last 7 days and the next 7.
const WINDOW_MS = 7 * DAY;

// A started game without a final score counts as live for this long. After
// that it was most likely called off, so it is left out.
const MAX_GAME_MS = 6 * HOUR;

const MAX_NAME = 17; // ranking rows: 20 columns minus "25 "

function inWindow(startDate, now = Date.now()) {
    return Math.abs(new Date(startDate).getTime() - now) <= WINDOW_MS;
}

// True if a game is on now or starts within the hour, so its score may change soon.
function nearGameTime(startDate, now = Date.now()) {
    const start = new Date(startDate).getTime();
    return now > start - HOUR && now < start + MAX_GAME_MS;
}

// "12/18"
function shortDate(startDate, tbd = false) {
    return new Date(startDate).toLocaleDateString('en-US', {
        timeZone: tbd ? TBD_TZ : DISPLAY_TZ, month: 'numeric', day: 'numeric'
    });
}

// "3:30P"
function shortTime(startDate) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: DISPLAY_TZ, hour: 'numeric', minute: '2-digit', hour12: true
    }).formatToParts(new Date(startDate));
    const get = type => parts.find(p => p.type === type).value;
    return `${get('hour')}:${get('minute')}${get('dayPeriod')[0].toUpperCase()}`;
}

// "FINAL", "F/OT", "F/2OT"
function finalLabel(overtimes) {
    if (overtimes <= 0) return 'FINAL';
    return overtimes === 1 ? 'F/OT' : `F/${overtimes}OT`;
}

// Plain ASCII (the LCD has no accented letters), at most MAX_NAME characters.
function teamName(name) {
    let text = name.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
    if (text.length > MAX_NAME) text = text.replace(/\bState\b/, 'St');
    return text.slice(0, MAX_NAME).trim();
}

module.exports = {
    HOUR, DAY, MAX_GAME_MS,
    inWindow, nearGameTime, shortDate, shortTime, finalLabel, teamName
};
