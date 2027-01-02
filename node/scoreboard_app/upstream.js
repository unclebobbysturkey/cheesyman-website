// Shared GET for api.collegefootballdata.com and api.collegebasketballdata.com.
// The same bearer token works for both.

const token = process.env.TOKEN;

function client(label, baseUrl) {
    return async function get(path) {
        if (!token) throw new Error('TOKEN is not set (add it to node/scoreboard_app/.env)');

        const response = await fetch(`${baseUrl}${path}`, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        const remaining = response.headers.get('x-calllimit-remaining');
        console.log(`[${label}] GET ${path} -> ${response.status}` +
            (remaining ? ` (calls remaining: ${remaining})` : ''));

        if (!response.ok) {
            throw new Error(`${label} ${path} returned ${response.status}`);
        }
        return response.json();
    };
}

module.exports = { client };
