'use strict';

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { EVENT_INFO, REPORTING_TIMEZONE } = require('../../../shared/constants');
const { getKolkataTimestamp } = require('./time');

const BRAND_DIR = path.resolve(__dirname, '../../../frontend/assets/brand');
const PEC_LOGO_PATH = path.join(BRAND_DIR, 'PEC Logo.png');
const XPLOITX_LOGO_PATH = path.join(BRAND_DIR, 'xploitx_logo.png');

function formatInr(amount) {
    return `INR ${Number(amount || 0).toLocaleString('en-IN')}`;
}

function drawReportHeader(doc, { title, subtitle, actor, actorRole }) {
    const pageWidth = doc.page.width;
    const margin = doc.page.margins.left;
    const usableWidth = pageWidth - margin - doc.page.margins.right;
    const topY = 28;

    // Left: PEC College Logo
    if (fs.existsSync(PEC_LOGO_PATH)) {
        try {
            doc.image(PEC_LOGO_PATH, margin, topY, { fit: [48, 48], align: 'center', valign: 'center' });
        } catch { /* ignore unreadable image */ }
    }

    // Right: XPLOITX Logo inside dark pill so green/white logo is crisp
    const rightLogoW = 78;
    const rightLogoX = pageWidth - doc.page.margins.right - rightLogoW;
    doc.save();
    doc.roundedRect(rightLogoX, topY + 2, rightLogoW, 44, 6).fill('#0b1120');
    doc.restore();
    if (fs.existsSync(XPLOITX_LOGO_PATH)) {
        try {
            doc.image(XPLOITX_LOGO_PATH, rightLogoX + 5, topY + 6, { fit: [rightLogoW - 10, 36], align: 'center', valign: 'center' });
        } catch { /* ignore unreadable image */ }
    }

    // Center: Institution & Report Title
    const centerX = margin + 56;
    const centerW = usableWidth - 56 - rightLogoW - 12;
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a')
        .text(EVENT_INFO.HOST_INSTITUTION.toUpperCase(), centerX, topY + 2, { width: centerW, align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor('#475569')
        .text(`${EVENT_INFO.DEPARTMENT} • ${EVENT_INFO.NAME}`, centerX, topY + 14, { width: centerW, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#047857')
        .text(title, centerX, topY + 26, { width: centerW, align: 'center' });

    const metaY = topY + 54;
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748b')
        .text(
            `${subtitle ? `${subtitle}  |  ` : ''}Generated: ${getKolkataTimestamp()} (${REPORTING_TIMEZONE})  |  Exported by: ${actor} (${actorRole})`,
            margin,
            metaY,
            { width: usableWidth, align: 'center' }
        );

    const lineY = metaY + 14;
    doc.save();
    doc.moveTo(margin, lineY).lineTo(pageWidth - doc.page.margins.right, lineY).lineWidth(1.2).strokeColor('#0f172a').stroke();
    doc.restore();

    doc.y = lineY + 12;
}

function drawKpiStrip(doc, items = []) {
    if (!items.length) return;
    const margin = doc.page.margins.left;
    const usableWidth = doc.page.width - margin - doc.page.margins.right;
    const cols = Math.min(items.length, 4);
    const gap = 8;
    const boxW = (usableWidth - gap * (cols - 1)) / cols;
    const boxH = 42;
    const startY = doc.y;

    items.slice(0, cols).forEach((item, idx) => {
        const x = margin + idx * (boxW + gap);
        doc.save();
        doc.roundedRect(x, startY, boxW, boxH, 4).fillAndStroke('#f8fafc', '#cbd5e1');
        doc.restore();
        doc.font('Helvetica').fontSize(7).fillColor('#64748b')
            .text(String(item.label || '').toUpperCase(), x + 8, startY + 7, { width: boxW - 16, ellipsis: true });
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a')
            .text(String(item.value ?? '0'), x + 8, startY + 20, { width: boxW - 16, ellipsis: true });
    });

    doc.y = startY + boxH + 14;
}

function drawTableHeader(doc, columns, startY) {
    const margin = doc.page.margins.left;
    const usableWidth = doc.page.width - margin - doc.page.margins.right;
    const headerH = 22;

    doc.save();
    doc.rect(margin, startY, usableWidth, headerH).fill('#0f172a');
    doc.restore();

    let curX = margin;
    columns.forEach((col) => {
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff').text(
            col.label,
            curX + 5,
            startY + 7,
            { width: col.width - 10, align: col.align || 'left', lineBreak: false, ellipsis: true }
        );
        curX += col.width;
    });

    return startY + headerH;
}

function drawPageFooter(doc, pageNum) {
    const margin = doc.page.margins.left;
    const usableWidth = doc.page.width - margin - doc.page.margins.right;
    const footerY = doc.page.height - 28;
    doc.save();
    doc.moveTo(margin, footerY - 5).lineTo(margin + usableWidth, footerY - 5).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
    doc.restore();
    doc.font('Helvetica').fontSize(7).fillColor('#64748b')
        .text(`${EVENT_INFO.NAME} • Confidential Operations Report`, margin, footerY, { width: usableWidth / 2, align: 'left' });
    doc.font('Helvetica').fontSize(7).fillColor('#64748b')
        .text(`Page ${pageNum}`, margin + usableWidth / 2, footerY, { width: usableWidth / 2, align: 'right' });
}

function drawDataTable(doc, { columns, rows, emptyMessage = 'No records available for the selected range.' }) {
    const margin = doc.page.margins.left;
    const usableWidth = doc.page.width - margin - doc.page.margins.right;
    const bottomLimit = doc.page.height - 46;

    // Normalize column widths to sum exactly to usableWidth
    const rawTotal = columns.reduce((s, c) => s + (c.width || 1), 0);
    const normCols = columns.map((c) => ({
        ...c,
        width: (c.width / rawTotal) * usableWidth
    }));

    let pageNum = 1;
    let curY = drawTableHeader(doc, normCols, doc.y);

    if (!rows.length) {
        doc.save();
        doc.rect(margin, curY, usableWidth, 28).fillAndStroke('#f8fafc', '#e2e8f0');
        doc.restore();
        doc.font('Helvetica').fontSize(8.5).fillColor('#64748b')
            .text(emptyMessage, margin + 10, curY + 9, { width: usableWidth - 20, align: 'center' });
        drawPageFooter(doc, pageNum);
        return;
    }

    rows.forEach((row, idx) => {
        doc.font('Helvetica').fontSize(7.5);
        let maxCellH = 14;
        normCols.forEach((col, cIdx) => {
            const val = row[cIdx] === null || row[cIdx] === undefined ? '' : String(row[cIdx]);
            const h = doc.heightOfString(val, { width: col.width - 10 });
            if (h > maxCellH) maxCellH = h;
        });
        const rowH = Math.max(20, Math.ceil(maxCellH) + 8);

        if (curY + rowH > bottomLimit) {
            drawPageFooter(doc, pageNum);
            doc.addPage();
            pageNum += 1;
            curY = drawTableHeader(doc, normCols, 34);
        }

        const bg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
        doc.save();
        doc.rect(margin, curY, usableWidth, rowH).fillAndStroke(bg, '#e2e8f0');
        doc.restore();

        let curX = margin;
        normCols.forEach((col, cIdx) => {
            const val = row[cIdx] === null || row[cIdx] === undefined ? '—' : String(row[cIdx] || '—');
            doc.font('Helvetica').fontSize(7.5).fillColor('#1e293b').text(
                val,
                curX + 5,
                curY + 4,
                { width: col.width - 10, align: col.align || 'left' }
            );
            curX += col.width;
        });

        curY += rowH;
    });

    drawPageFooter(doc, pageNum);
}

function streamBrandedPdf(res, { filename, title, subtitle, actor, actorRole, kpis, columns, rows, emptyMessage }) {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({ margin: 36, size: 'A4', bufferPages: false });
    doc.pipe(res);

    drawReportHeader(doc, { title, subtitle, actor, actorRole });
    drawKpiStrip(doc, kpis);
    drawDataTable(doc, { columns, rows, emptyMessage });

    doc.end();
}

module.exports = {
    formatInr,
    streamBrandedPdf
};
