/* Lecteur de QR code pour les tests : relit la grille produite par js/qr.js en
   suivant la norme ISO/IEC 18004, sans rien réutiliser du générateur.
   Vérifie les informations de format et la correction d'erreur (Reed-Solomon),
   puis renvoie le texte. Lève une erreur si le code n'est pas conforme. */
window.lireQr = function ({ size, modules }) {
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 15) throw new Error('Taille de QR code invalide');
  // Niveau M : [mots de correction par bloc, [nombre de blocs, mots de données par bloc], ...]
  const BLOCKS = [null,
    [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
    [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]],
    [30, [1, 50], [4, 51]], [22, [6, 36], [2, 37]], [22, [8, 37], [1, 38]], [24, [4, 40], [5, 41]], [24, [5, 41], [5, 42]]][version];
  const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70]][version];

  // Informations de format, lues aux deux emplacements (bit de poids fort en premier)
  const at = (row, col) => (modules[row][col] ? 1 : 0);
  const first = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const second = [...Array.from({ length: 7 }, (_, i) => [size - 1 - i, 8]), ...Array.from({ length: 8 }, (_, i) => [8, size - 8 + i])];
  const read = (cells) => cells.reduce((v, [r, c]) => (v << 1) | at(r, c), 0);
  if (read(first) !== read(second)) throw new Error('Les deux copies du format diffèrent');
  const format = read(first) ^ 0x5412;
  let rest = format;
  for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
  if (rest !== 0) throw new Error('Informations de format invalides');
  if (format >> 13 !== 0) throw new Error('Niveau de correction inattendu');
  const mask = (format >> 10) & 7;

  // Zones réservées
  const reserved = (r, c) => {
    if (r === 6 || c === 6) return true;
    if ((r < 9 && c < 9) || (r < 9 && c >= size - 8) || (r >= size - 8 && c < 9)) return true;
    if (version >= 7 && ((r < 6 && c >= size - 11) || (c < 6 && r >= size - 11))) return true;
    const last = ALIGN[ALIGN.length - 1];
    return ALIGN.some((ar) => ALIGN.some((ac) =>
      !((ar === 6 && ac === 6) || (ar === 6 && ac === last) || (ar === last && ac === 6)) && Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2));
  };
  const flip = [
    (i, j) => (i + j) % 2, (i) => i % 2, (i, j) => j % 3, (i, j) => (i + j) % 3,
    (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2, (i, j) => ((i * j) % 2) + ((i * j) % 3),
    (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2,
  ][mask];

  // Lecture en zigzag depuis le coin inférieur droit
  const bits = [];
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let k = 0; k < size; k++) {
      const row = up ? size - 1 - k : k;
      [col, col - 1].forEach((c) => { if (!reserved(row, c)) bits.push(at(row, c) ^ (flip(row, c) === 0 ? 1 : 0)); });
    }
    up = !up;
  }
  const words = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // Désentrelacement des blocs
  const [ecc, ...groups] = BLOCKS;
  const blocks = groups.flatMap(([n, len]) => Array.from({ length: n }, () => ({ len, data: [], ecc: [] })));
  let p = 0;
  for (let i = 0; i < Math.max(...blocks.map((b) => b.len)); i++) blocks.forEach((b) => { if (i < b.len) b.data.push(words[p++]); });
  for (let i = 0; i < ecc; i++) blocks.forEach((b) => b.ecc.push(words[p++]));

  // Correction d'erreur : tous les syndromes doivent être nuls
  const exp = [1];
  for (let i = 1; i < 255; i++) { const v = exp[i - 1] << 1; exp.push(v > 255 ? v ^ 0x11d : v); }
  const mul = (a, b) => (a && b ? exp[(exp.indexOf(a) + exp.indexOf(b)) % 255] : 0);
  blocks.forEach((b) => {
    for (let s = 0; s < ecc; s++) {
      if ([...b.data, ...b.ecc].reduce((acc, w) => mul(acc, exp[s]) ^ w, 0) !== 0) throw new Error('Correction d\'erreur invalide');
    }
  });

  // Contenu : mode octets
  const stream = blocks.flatMap((b) => b.data).map((w) => w.toString(2).padStart(8, '0')).join('');
  if (stream.slice(0, 4) !== '0100') throw new Error('Mode de contenu inattendu');
  const lenBits = version <= 9 ? 8 : 16;
  const length = parseInt(stream.slice(4, 4 + lenBits), 2);
  const bytes = Array.from({ length }, (_, i) => parseInt(stream.substr(4 + lenBits + i * 8, 8), 2));
  return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
};
