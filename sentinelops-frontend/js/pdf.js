/* =========================================================
   pdf.js — écriture d'un fichier PDF, sans bibliothèque
   =========================================================
   Pages A4, polices standard du format PDF (Helvetica, Courier),
   texte, traits, rectangles et courbes. Les coordonnées sont en
   points (1/72 de pouce), mesurées depuis le HAUT de la page.

   Sécurité : tout texte est écrit en hexadécimal (<48656C6C6F>).
   Un message piégé venu d'une machine ne peut donc pas sortir de
   sa chaîne pour ajouter une action ou un script au document.

   const pdf = SO.pdf({ title: 'Rapport' });
   pdf.addPage();
   pdf.text('Bonjour', 50, 60, { size: 12, bold: true });
   const blob = pdf.toBlob();
   ========================================================= */

window.SO = window.SO || {};

(function () {
  const WIDTH = 595.28;
  const HEIGHT = 841.89;

  // Largeurs des caractères 32 à 126, en millièmes de la taille (métriques Helvetica).
  const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
  const SPECIAL = { '’': 250, '‘': 250, '“': 420, '”': 420, '–': 556, '—': 1000, '…': 1000, '«': 556, '»': 556, '·': 300, '°': 400, 'œ': 944, 'Œ': 1000, '€': 556, '•': 350, '×': 584 };

  // Caractères de l'encodage WinAnsi placés entre 0x80 et 0x9F.
  const CP1252 = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };

  /** Texte affichable : espaces normalisés, caractères de contrôle retirés, reste remplacé par « ? ». */
  function clean(value) {
    return Array.from(String(value ?? '')
      .replace(/→/g, '->')
      .replace(/[\s\u00a0\u202f\u2009]+/g, ' ')
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ''))
      .map((c) => (c.charCodeAt(0) <= 0xff && c.length === 1) || c in CP1252 ? c : '?').join('');
  }
  const hex = (n, len = 2) => n.toString(16).toUpperCase().padStart(len, '0');
  const encode = (s) => `<${Array.from(s).map((c) => hex(c in CP1252 ? CP1252[c] : c.charCodeAt(0))).join('')}>`;
  /** Chaîne Unicode (UTF-16) pour les propriétés du document. */
  const encodeInfo = (s) => `<FEFF${Array.from({ length: s.length }, (_, i) => hex(s.charCodeAt(i), 4)).join('')}>`;

  function charWidth(c, { bold, mono }) {
    if (mono) return 600;
    if (c in SPECIAL) return SPECIAL[c];
    if ('ìíîï'.includes(c)) return 278;
    const base = c.normalize('NFD').charCodeAt(0); // é a la largeur de e
    return (bold ? BOLD : REGULAR)[base - 32] || 556;
  }

  SO.pdf = function ({ title = 'Document', author = '' } = {}) {
    const pages = [];
    let ops = null;
    const n = (v) => {
      if (!Number.isFinite(v)) throw new Error('Coordonnée invalide dans le PDF.');
      return String(Math.round(v * 100) / 100);
    };
    const rgb = (color) => [1, 3, 5].map((i) => n(parseInt(color.slice(i, i + 2), 16) / 255)).join(' ');

    const api = {
      width: WIDTH,
      height: HEIGHT,
      addPage() { ops = []; pages.push(ops); return pages.length; },
      /** Revient sur une page déjà écrite (1 = première), par exemple pour les pieds de page. */
      goTo(number) { ops = pages[number - 1]; },
      pageCount() { return pages.length; },

      textWidth(value, { size = 10, bold = false, mono = false } = {}) {
        return Array.from(clean(value)).reduce((w, c) => w + charWidth(c, { bold, mono }), 0) * size / 1000;
      },
      /** Découpe un texte en lignes ; un mot plus large que la colonne est coupé. */
      wrap(value, maxWidth, style = {}) {
        const fits = (s) => api.textWidth(s, style) <= maxWidth;
        const lines = [];
        let line = '';
        for (const word of clean(value).trim().split(' ')) {
          if (fits(line ? `${line} ${word}` : word)) { line = line ? `${line} ${word}` : word; continue; }
          if (line) lines.push(line);
          line = '';
          for (const c of word) {
            if (line && !fits(line + c)) { lines.push(line); line = ''; }
            line += c;
          }
        }
        lines.push(line);
        return lines;
      },
      /** y est la ligne de base du texte. align : 'left', 'right' ou 'center' par rapport à x. */
      text(value, x, y, { size = 10, bold = false, mono = false, color = '#16213e', align = 'left' } = {}) {
        const w = align === 'left' ? 0 : api.textWidth(value, { size, bold, mono });
        const left = x - (align === 'right' ? w : align === 'center' ? w / 2 : 0);
        ops.push(`BT /${mono ? 'F3' : bold ? 'F2' : 'F1'} ${n(size)} Tf ${rgb(color)} rg ${n(left)} ${n(HEIGHT - y)} Td ${encode(clean(value))} Tj ET`);
      },
      rect(x, y, w, h, color) { ops.push(`${rgb(color)} rg ${n(x)} ${n(HEIGHT - y - h)} ${n(w)} ${n(h)} re f`); },
      /** points : [[x, y], ...] reliés par un trait. */
      line(points, { color = '#d5dce4', width = 0.6, dash = null } = {}) {
        const path = points.map(([x, y], i) => `${n(x)} ${n(HEIGHT - y)} ${i ? 'l' : 'm'}`).join(' ');
        ops.push(`q ${rgb(color)} RG ${n(width)} w 1 j [${dash ? dash.map(n).join(' ') : ''}] 0 d ${path} S Q`);
      },

      toBytes() {
        if (!pages.length) throw new Error('Le document ne contient aucune page.');
        const objects = [];
        const add = (body) => objects.push(body); // renvoie le numéro de l'objet
        add('<< /Type /Catalog /Pages 2 0 R /Lang (fr-FR) /ViewerPreferences << /DisplayDocTitle true >> >>');
        add(''); // liste des pages, remplie plus bas
        ['Helvetica', 'Helvetica-Bold', 'Courier'].forEach((f) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`));
        const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        const info = add(`<< /Title ${encodeInfo(title)} /Author ${encodeInfo(author)} /Creator ${encodeInfo('SentinelOps')} /CreationDate (D:${stamp}Z) >>`);
        const kids = pages.map((p) => {
          const stream = p.join('\n');
          const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
          return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${content} 0 R >>`);
        });
        objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`;

        // Tout le contenu est en ASCII : un caractère = un octet, les positions sont exactes.
        let out = '%PDF-1.4\n';
        const offsets = objects.map((body, i) => {
          const at = out.length;
          out += `${i + 1} 0 obj\n${body}\nendobj\n`;
          return at;
        });
        const xref = out.length;
        out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
        out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
        return new TextEncoder().encode(out);
      },
      toBlob() { return new Blob([api.toBytes()], { type: 'application/pdf' }); },
    };
    return api;
  };
})();
