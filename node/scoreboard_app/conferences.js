// Conferences the device can pick. `code` is what the device puts in the URL and
// shows in the footer; the two sports APIs each use their own abbreviations.
// Keep in step with the menu in the firmware (arduino-projects/projects/desk-scoreboard).

const CONFERENCES = [
    { code: 'B1G', cfb: 'B1G', cbb: 'Big Ten' },
    { code: 'SEC', cfb: 'SEC', cbb: 'SEC' },
    { code: 'ACC', cfb: 'ACC', cbb: 'ACC' },
    { code: 'B12', cfb: 'B12', cbb: 'Big 12' },
    { code: 'PAC', cfb: 'PAC', cbb: 'Pac-12' }
];

function findConference(code) {
    return CONFERENCES.find(c => c.code === code.toUpperCase());
}

module.exports = { findConference };
