'use strict';

window.OpsApp = window.OpsApp || {};

(function () {
    const esc = (s) => window.OpsApp.esc(s);
    const fmtNum = (n) => window.OpsApp.fmtNum(n);

    function emptyChart(msg = 'No data in selected range') {
        return `<div style="padding:2rem 0;text-align:center;color:#64748b;font-size:0.78rem;">${esc(msg)}</div>`;
    }

    function lineChart(items, { valueKey = 'value', labelKey = 'date', color = '#00e676', area = true, height = 175 } = {}) {
        if (!items || !items.length) return emptyChart();
        const slice = items.slice(-30);
        const maxVal = Math.max(1, ...slice.map((d) => Number(d[valueKey] || 0)));
        const w = 520, padL = 36, padB = 26, padT = 14, chartH = height - padB - padT, chartW = w - padL - 12;

        const pts = slice.map((d, i) => {
            const x = padL + (slice.length === 1 ? chartW / 2 : (i / (slice.length - 1)) * chartW);
            const val = Number(d[valueKey] || 0);
            const y = padT + chartH - (val / maxVal) * chartH;
            return { x, y, val, label: d[labelKey] };
        });

        const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        const areaD = `${pathD} L${pts[pts.length - 1].x.toFixed(1)},${padT + chartH} L${pts[0].x.toFixed(1)},${padT + chartH} Z`;
        const dots = pts.map((p, i) => {
            const showLbl = slice.length <= 10 || i % Math.ceil(slice.length / 7) === 0;
            return `<g><title>${esc(p.label)}: ${fmtNum(p.val)}</title>
                <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="${color}" stroke="#070b14" stroke-width="1.5"/>
                ${showLbl ? `<text x="${p.x.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="9" fill="#64748b" font-family="JetBrains Mono">${esc(String(p.label).slice(-5))}</text>` : ''}
            </g>`;
        }).join('');

        return `<svg viewBox="0 0 ${w} ${height}" style="width:100%;height:auto;display:block;" role="img">
            <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}" stroke="#E2E8F0"/>
            <line x1="${padL}" y1="${padT + chartH}" x2="${w - 12}" y2="${padT + chartH}" stroke="#E2E8F0"/>
            <text x="${padL - 5}" y="${padT + 8}" text-anchor="end" font-size="9" fill="#475569">${fmtNum(maxVal)}</text>
            <text x="${padL - 5}" y="${padT + chartH}" text-anchor="end" font-size="9" fill="#475569">0</text>
            ${area ? `<path d="${areaD}" fill="${color}" opacity="0.14"/>` : ''}
            <path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
            ${dots}
        </svg>`;
    }

    function barChart(items, { valueKey = 'value', labelKey = 'label', color = '#38bdf8', height = 175 } = {}) {
        if (!items || !items.length) return emptyChart();
        const slice = items.slice(-24);
        const maxVal = Math.max(1, ...slice.map((d) => Number(d[valueKey] || 0)));
        const w = 520, padL = 36, padB = 26, padT = 14, chartH = height - padB - padT, chartW = w - padL - 10;
        const barW = Math.max(7, Math.floor(chartW / slice.length) - 5);

        const bars = slice.map((d, i) => {
            const val = Number(d[valueKey] || 0);
            const bh = Math.round((val / maxVal) * chartH);
            const x = padL + i * (chartW / slice.length) + 2;
            const y = padT + chartH - bh;
            const showLbl = slice.length <= 12 || i % Math.ceil(slice.length / 8) === 0;
            return `<g><title>${esc(d[labelKey])}: ${fmtNum(val)}</title>
                <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${Math.max(2, bh)}" rx="3" fill="${color}" opacity="0.9"/>
                ${showLbl ? `<text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="9" fill="#64748b" font-family="JetBrains Mono">${esc(String(d[labelKey]).slice(-6))}</text>` : ''}
            </g>`;
        }).join('');

        return `<svg viewBox="0 0 ${w} ${height}" style="width:100%;height:auto;display:block;" role="img">
            <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}" stroke="#E2E8F0"/>
            <line x1="${padL}" y1="${padT + chartH}" x2="${w - 10}" y2="${padT + chartH}" stroke="#E2E8F0"/>
            <text x="${padL - 5}" y="${padT + 8}" text-anchor="end" font-size="9" fill="#475569">${fmtNum(maxVal)}</text>
            <text x="${padL - 5}" y="${padT + chartH}" text-anchor="end" font-size="9" fill="#475569">0</text>
            ${bars}
        </svg>`;
    }

    function horizontalBars(items, { labelKey = 'label', valueKey = 'value', maxOverride = null, color = '#00e676' } = {}) {
        if (!items || !items.length) return emptyChart();
        const maxVal = maxOverride || Math.max(1, ...items.map((d) => Number(d[valueKey] || 0)));
        return `<div style="display:flex;flex-direction:column;gap:0.55rem;">
            ${items.map((d) => {
                const v = Number(d[valueKey] || 0);
                const pct = Math.min(100, Math.round((v / maxVal) * 100));
                return `<div style="font-size:0.76rem;">
                    <div style="display:flex;justify-content:space-between;margin-bottom:0.2rem;">
                        <span style="color:#334155;font-weight:600;">${esc(d[labelKey])}</span>
                        <span style="font-family:var(--font-mono);color:#0F172A;font-weight:700;">${fmtNum(v)}</span>
                    </div>
                    <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${color};"></div></div>
                </div>`;
            }).join('')}
        </div>`;
    }

    function donutChart(segments) {
        const total = (segments || []).reduce((a, s) => a + Number(s.value || 0), 0);
        if (!total) return emptyChart();
        const colors = ['#00e676', '#38bdf8', '#818cf8', '#f59e0b', '#f43f5e', '#a78bfa'];
        const r = 44, c = 2 * Math.PI * r;
        let offset = 0;
        const arcs = segments.map((s, i) => {
            const val = Number(s.value || 0);
            const len = (val / total) * c;
            const segColor = s.color || colors[i % colors.length];
            const el = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${segColor}" stroke-width="14" stroke-dasharray="${len.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 60 60)"><title>${esc(s.label)}: ${fmtNum(val)}</title></circle>`;
            offset += len;
            return el;
        }).join('');

        return `<div style="display:flex;align-items:center;gap:1.2rem;flex-wrap:wrap;">
            <svg width="120" height="120" viewBox="0 0 120 120" style="flex-shrink:0;">
                <circle cx="60" cy="60" r="${r}" fill="none" stroke="#E2E8F0" stroke-width="14"/>
                ${arcs}
                <text x="60" y="64" text-anchor="middle" font-size="14" font-weight="800" fill="#0F172A" font-family="Space Grotesk">${fmtNum(total)}</text>
            </svg>
            <div style="display:flex;flex-direction:column;gap:0.35rem;flex:1;min-width:130px;font-size:0.76rem;">
                ${segments.map((s, i) => {
                    const segColor = s.color || colors[i % colors.length];
                    const pct = Math.round((Number(s.value || 0) / total) * 100);
                    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
                        <span style="display:flex;align-items:center;gap:0.4rem;color:#334155;font-weight:600;"><span style="width:9px;height:9px;border-radius:2px;background:${segColor};display:inline-block;"></span>${esc(s.label)}</span>
                        <span style="font-family:var(--font-mono);color:#475569;">${fmtNum(s.value)} (${pct}%)</span>
                    </div>`;
                }).join('')}
            </div>
        </div>`;
    }

    function sparkline(values, color = '#00e676') {
        if (!values || values.length < 2) return '';
        const slice = values.slice(-10);
        const max = Math.max(1, ...slice);
        const pts = slice.map((v, i) => `${(i / (slice.length - 1)) * 64},${20 - (v / max) * 16}`).join(' ');
        return `<svg width="64" height="22" viewBox="0 0 64 22"><polyline fill="none" stroke="${color}" stroke-width="1.8" points="${pts}"/></svg>`;
    }

    window.OpsApp.charts = { lineChart, barChart, horizontalBars, donutChart, sparkline };
})();
