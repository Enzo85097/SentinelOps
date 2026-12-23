/* =========================================================
   qr.js — génération d'un vrai QR code, sans bibliothèque
   =========================================================
   Mode octets, correction d'erreur de niveau M (environ 15 % du
   code peut être abîmé), versions 1 à 15 (jusqu'à 412 octets).
   Algorithme de la norme ISO/IEC 18004 : données, Reed-Solomon,
   motifs fixes, placement en zigzag et choix du meilleur masque.
   SO.qr(texte) -> { size, modules } où modules[y][x] vaut true
   pour un module noir.
   ========================================================= */

window.SO = window.SO || {};

(function () {
  // Niveau M, index = version (1 à 15)
  const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
  const NUM_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10];
  const FORMAT_M = 0; // bits du niveau de correction M dans les informations de format

  const rawModules = (ver) => {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  };
  const dataCodewords = (ver) => Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver];

  /* ----- Reed-Solomon sur GF(256), polynôme 0x11D ----- */
  function mul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  }
  function divisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        result[j] = mul(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = mul(root, 0x02);
    }
    return result;
  }
  function remainder(data, div) {
    const result = new Array(div.length).fill(0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      div.forEach((coef, i) => { result[i] ^= mul(coef, factor); });
    }
    return result;
  }

  SO.qr = function (text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Aucun texte à encoder dans le QR code.');
    const bytes = Array.from(new TextEncoder().encode(text));

    // 1. Plus petite version qui contient le texte
    let ver = 1;
    for (; ver <= 15; ver++) {
      const countBits = ver <= 9 ? 8 : 16;
      if (4 + countBits + bytes.length * 8 <= dataCodewords(ver) * 8) break;
    }
    if (ver > 15) throw new Error('Texte trop long pour le QR code.');
    const size = ver * 4 + 17;

    // 2. Flux de bits : mode octets, longueur, données, terminaison, remplissage
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(0b0100, 4);
    push(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach((b) => push(b, 8));
    const capacity = dataCodewords(ver) * 8;
    push(0, Math.min(4, capacity - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    // 3. Découpage en blocs, correction d'erreur, entrelacement
    const numBlocks = NUM_BLOCKS[ver];
    const eccLen = ECC_PER_BLOCK[ver];
    const raw = Math.floor(rawModules(ver) / 8);
    const numShort = numBlocks - (raw % numBlocks);
    const shortLen = Math.floor(raw / numBlocks);
    const div = divisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = remainder(dat, div);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const codewords = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= numShort) codewords.push(b[i]); });
    }

    // 4. Grille et motifs fixes
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { modules[y][x] = dark; fixed[y][x] = true; };

    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);

    if (ver > 1) {
      const n = Math.floor(ver / 7) + 2;
      const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
      const pos = [6];
      for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
      pos.forEach((cy, i) => pos.forEach((cx, j) => {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }));
    }

    const drawFormat = (mask) => {
      const d = (FORMAT_M << 3) | mask;
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const f = ((d << 10) | rem) ^ 0x5412;
      const bit = (i) => ((f >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    drawFormat(0);

    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const v = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const b = ((v >>> i) & 1) === 1;
        const a = size - 11 + (i % 3), c = Math.floor(i / 3);
        set(a, c, b); set(c, a, b);
      }
    }

    // 5. Placement des données en zigzag
    let idx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const up = ((right + 1) & 2) === 0;
          const y = up ? size - 1 - vert : vert;
          if (!fixed[y][x] && idx < codewords.length * 8) {
            modules[y][x] = ((codewords[idx >>> 3] >>> (7 - (idx & 7))) & 1) === 1;
            idx++;
          }
        }
      }
    }

    // 6. Masque : on garde celui qui donne le code le plus lisible
    const MASKS = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const applyMask = (m) => {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (!fixed[y][x] && MASKS[m](x, y)) modules[y][x] = !modules[y][x];
      }
    };
    const penalty = () => {
      let p = 0, dark = 0;
      for (let y = 0; y < size; y++) {
        let runR = 1, runC = 1;
        for (let x = 0; x < size; x++) {
          if (modules[y][x]) dark++;
          if (x > 0) {
            if (modules[y][x] === modules[y][x - 1]) { runR++; if (runR === 5) p += 3; else if (runR > 5) p++; } else runR = 1;
            if (modules[x][y] === modules[x - 1][y]) { runC++; if (runC === 5) p += 3; else if (runC > 5) p++; } else runC = 1;
          }
          if (x < size - 1 && y < size - 1) {
            const c = modules[y][x];
            if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) p += 3;
          }
        }
      }
      p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return p;
    };
    let best = 0, bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m); drawFormat(m);
      const score = penalty();
      if (score < bestScore) { best = m; bestScore = score; }
      applyMask(m);
    }
    applyMask(best);
    drawFormat(best);

    return { size, version: ver, modules };
  };

  /**
   * Adresse inscrite dans le QR code d'une machine (chapitre 4.8) : l'adresse du
   * serveur et l'identifiant de la machine, rien d'autre (ni jeton, ni nom, ni IP).
   * Lève une erreur si l'une des deux entrées n'est pas valide.
   */
  SO.qrMachineUrl = function (machineId, base) {
    if (!/^m-[A-Za-z0-9-]{6,64}$/.test(machineId || '')) throw new Error('Identifiant de machine invalide : QR code non généré.');
    let u;
    try { u = new URL(base); } catch (e) { throw new Error('Adresse du serveur invalide : QR code non généré.'); }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('Adresse du serveur invalide : QR code non généré.');
    const url = new URL('machine.html', u);
    url.search = `?id=${encodeURIComponent(machineId)}`;
    url.hash = '';
    return url.href;
  };

  /** QR code en SVG (marge blanche de 4 modules, obligatoire pour la lecture). */
  SO.qrSvg = function (text, px = 120, color = '#16213e') {
    const { size, modules } = SO.qr(text);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const total = size + 8;
    svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('role', 'img');
    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('width', total); bg.setAttribute('height', total); bg.setAttribute('fill', '#fff');
    svg.append(bg);
    let d = '';
    modules.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', color);
    svg.append(path);
    return svg;
  };

  /** Image PNG de l'étiquette (QR code + nom de la machine), en adresse data:. */
  SO.qrLabelPng = function (text, title, subtitle) {
    const { size, modules } = SO.qr(text);
    const scale = 12, margin = 4 * scale;
    const qrPx = size * scale + margin * 2;
    const canvas = document.createElement('canvas');
    canvas.width = qrPx;
    canvas.height = qrPx + 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    modules.forEach((row, y) => row.forEach((on, x) => { if (on) ctx.fillRect(margin + x * scale, margin + y * scale, scale, scale); }));
    ctx.textAlign = 'center';
    ctx.fillStyle = '#16213e';
    ctx.font = '600 34px system-ui, "Segoe UI", Arial, sans-serif';
    ctx.fillText(title, canvas.width / 2, qrPx + 30);
    ctx.fillStyle = '#56677d';
    ctx.font = '22px system-ui, "Segoe UI", Arial, sans-serif';
    ctx.fillText(subtitle, canvas.width / 2, qrPx + 68);
    return canvas.toDataURL('image/png');
  };
})();
