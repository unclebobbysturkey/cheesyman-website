// Tiny in-memory TTL cache with stale fallback.
//
// The CFBD plan has a monthly call limit shared with the rest of the site, and
// the scoreboard polls around the clock, so every upstream call goes through
// here. If a refresh fails, the last good value is served instead of an error.

const entries = new Map(); // key -> { value, expiresAt, pending }

// `ttlMs` is a number, or a function of the loaded value.
async function cached(key, ttlMs, loader) {
    const entry = entries.get(key);
    const now = Date.now();

    if (entry && entry.value !== undefined && now < entry.expiresAt) {
        return entry.value;
    }

    // Several requests arriving at once share one upstream call.
    if (entry && entry.pending) return entry.pending;

    const pending = (async () => {
        try {
            const value = await loader();
            const ttl = typeof ttlMs === 'function' ? ttlMs(value) : ttlMs;
            entries.set(key, { value, expiresAt: Date.now() + ttl, pending: null });
            return value;
        } catch (error) {
            if (entry && entry.value !== undefined) {
                console.error(`[cache] refresh of ${key} failed, serving stale value:`, error.message);
                entries.set(key, { ...entry, pending: null });
                return entry.value;
            }
            entries.delete(key);
            throw error;
        }
    })();

    entries.set(key, { ...(entry || {}), pending });
    return pending;
}

module.exports = { cached };
