'use strict';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function parseDbDate(val) {
    if (!val) return null;
    if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
    const str = String(val).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
        const d = new Date(str.replace(' ', 'T') + 'Z');
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
}

function getKolkataTimestamp(dateInput = new Date()) {
    const now = parseDbDate(dateInput) || new Date();
    try {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        }).formatToParts(now);

        const map = {};
        parts.forEach((p) => {
            map[p.type] = p.value;
        });
        return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second} IST`;
    } catch {
        const istDate = new Date(now.getTime() + IST_OFFSET_MS);
        return istDate.toISOString().replace('T', ' ').substring(0, 19) + ' IST';
    }
}

function getIstDateKey(dateInput = new Date()) {
    const d = parseDbDate(dateInput);
    if (!d) return null;
    const ist = new Date(d.getTime() + IST_OFFSET_MS);
    return ist.toISOString().slice(0, 10);
}

function shiftIstDateKey(dateKey, deltaDays) {
    const [y, m, d] = String(dateKey).split('-').map(Number);
    const utcMs = Date.UTC(y, m - 1, d + deltaDays);
    return new Date(utcMs).toISOString().slice(0, 10);
}

function getIstDayBounds(dateKey) {
    const [y, m, d] = String(dateKey).split('-').map(Number);
    const startMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - IST_OFFSET_MS;
    const endMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999) - IST_OFFSET_MS;
    return {
        start: new Date(startMs),
        end: new Date(endMs)
    };
}

function enumerateIstDateKeys(startKey, endKey, maxDays = 120) {
    const keys = [];
    let cur = startKey;
    let guard = 0;
    while (cur <= endKey && guard < maxDays) {
        keys.push(cur);
        cur = shiftIstDateKey(cur, 1);
        guard++;
    }
    return keys;
}

function resolveDateRange({ preset = 'last30', startDate = '', endDate = '' } = {}) {
    const todayKey = getIstDateKey(new Date());
    const cleanPreset = String(preset || 'last30').trim().toLowerCase();

    let startKey = todayKey;
    let endKey = todayKey;

    if (cleanPreset === 'today') {
        startKey = todayKey;
        endKey = todayKey;
    } else if (cleanPreset === 'yesterday') {
        startKey = shiftIstDateKey(todayKey, -1);
        endKey = startKey;
    } else if (cleanPreset === 'last7') {
        startKey = shiftIstDateKey(todayKey, -6);
        endKey = todayKey;
    } else if (cleanPreset === 'last30') {
        startKey = shiftIstDateKey(todayKey, -29);
        endKey = todayKey;
    } else if (cleanPreset === 'this_week') {
        const istNow = new Date(Date.now() + IST_OFFSET_MS);
        const dayOfWeek = istNow.getUTCDay();
        const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        startKey = shiftIstDateKey(todayKey, diffToMon);
        endKey = todayKey;
    } else if (cleanPreset === 'this_month') {
        startKey = `${todayKey.slice(0, 7)}-01`;
        endKey = todayKey;
    } else if (cleanPreset === 'prev_month') {
        const [y, m] = todayKey.split('-').map(Number);
        const prevFirst = new Date(Date.UTC(y, m - 2, 1));
        const prevLast = new Date(Date.UTC(y, m - 1, 0));
        startKey = prevFirst.toISOString().slice(0, 10);
        endKey = prevLast.toISOString().slice(0, 10);
    } else if (cleanPreset === 'all') {
        startKey = '2025-01-01';
        endKey = todayKey;
    } else if (cleanPreset === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        startKey = startDate <= endDate ? startDate : endDate;
        endKey = startDate <= endDate ? endDate : startDate;
    } else {
        startKey = shiftIstDateKey(todayKey, -29);
        endKey = todayKey;
    }

    const { start } = getIstDayBounds(startKey);
    const { end } = getIstDayBounds(endKey);

    const spanDays = Math.max(1, Math.round((getIstDayBounds(endKey).start.getTime() - start.getTime()) / 86400000) + 1);
    const prevEndKey = shiftIstDateKey(startKey, -1);
    const prevStartKey = shiftIstDateKey(prevEndKey, -(spanDays - 1));

    return {
        preset: cleanPreset,
        todayKey,
        startKey,
        endKey,
        start,
        end,
        prevStartKey,
        prevEndKey,
        prevStart: getIstDayBounds(prevStartKey).start,
        prevEnd: getIstDayBounds(prevEndKey).end
    };
}

module.exports = {
    parseDbDate,
    getKolkataTimestamp,
    getIstDateKey,
    shiftIstDateKey,
    getIstDayBounds,
    enumerateIstDateKeys,
    resolveDateRange
};
