/* =========================================================
   rapport.js — contenu d'un rapport de supervision (chapitre 4.7)
   =========================================================
   SO.report.build(data) : calcule le contenu à partir des données
     renvoyées par SO.api.generateReport (aucun accès à la page).
   SO.report.toPdf(report) : met ce contenu en page dans un PDF.
   L'aperçu de rapports.js et le PDF utilisent le même contenu :
   ils ne peuvent pas afficher des chiffres différents.
   ========================================================= */

window.SO = window.SO || {};

(function () {
  const RESOURCES = [['cpu', '#16213e'], ['ram', '#3b82f6'], ['disk', '#a3afbd']];
  const MISSING = 'Non renseigné';
  const day = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

  /** Événement important : avertissement, erreur, ou événement à l'origine d'une alerte. */
  const isImportant = (e) => e.level !== 'information' || !!e.alertId;

  function build(data) {
    if (!data || !data.machine) throw new Error('Données du rapport absentes.');
    const m = data.machine;
    const metrics = (data.metrics || []).filter((p) => RESOURCES.every(([k]) => Number.isFinite(p[k])));
    const thresholds = data.thresholds || SO.THRESHOLDS;
    const sorted = (list, key) => [...(list || [])].sort((a, b) => new Date(a[key]) - new Date(b[key]));

    return {
      machineName: m.name || MISSING,
      fileName: `rapport-${(m.name || 'machine').replace(/[^A-Za-z0-9._-]/g, '_')}-${localDay(data.from)}-${localDay(data.to)}.pdf`,
      period: `Du ${day(data.from)} au ${day(data.to)}`,
      generated: `Généré le ${SO.formatDate(data.generatedAt)} par ${data.generatedBy || MISSING}`,
      author: data.generatedBy || '',
      identity: [
        ['Nom', m.name || MISSING],
        ['Adresse IP', m.ip || MISSING],
        ['Système', m.osVersion || m.os || MISSING],
        ['Agent', m.agentVersion ? `SentinelOps ${m.agentVersion}` : MISSING],
        ['Emplacement', m.location || MISSING],
        ['Identifiant', m.id || MISSING],
        ['État', m.online ? 'En ligne' : 'Hors ligne'],
        ['Dernier signal', m.lastSeen ? SO.formatDate(m.lastSeen) : MISSING],
      ],
      metrics,
      thresholds,
      // Le rapport dit toujours sur quoi portent ses chiffres : la période demandée
      // peut dépasser celle des mesures disponibles.
      coverage: metrics.length
        ? `${plural(metrics.length, 'mesure reçue', 'mesures reçues')}, du ${SO.formatDate(metrics[0].at)} au ${SO.formatDate(metrics[metrics.length - 1].at)}.`
        : 'Aucune mesure reçue sur cette période.',
      stats: metrics.length ? RESOURCES.map(([k]) => {
        const values = metrics.map((p) => p[k]);
        return {
          label: SO.RESOURCES[k],
          avg: `${Math.round(values.reduce((a, b) => a + b, 0) / values.length)} %`,
          min: `${Math.min(...values)} %`,
          max: `${Math.max(...values)} %`,
          over: values.filter((v) => v > thresholds[k]).length,
          threshold: `${thresholds[k]} %`,
        };
      }) : [],
      alerts: sorted(data.alerts, 'createdAt').map((a) => ({
        title: a.title || MISSING,
        severity: (SO.SEVERITY[a.severity] || { label: MISSING }).label,
        severityKey: a.severity,
        cause: a.cause || '',
        createdAt: SO.formatDate(a.createdAt),
        occurrences: a.occurrences || 1,
        assignee: a.assignee || 'Personne',
        status: (SO.STATUS[a.status] || { label: MISSING }).label,
        history: sorted(a.history, 'at').map((h) => ({ at: SO.formatDate(h.at), who: h.who || MISSING, action: h.action || MISSING, comment: h.comment || '' })),
      })),
      events: SO.groupBursts(sorted((data.events || []).filter(isImportant), 'at').reverse()).map((e) => ({
        at: SO.formatDate(e.at),
        type: e.type || MISSING,
        level: (SO.LOG[e.level] || { label: MISSING }).label,
        source: e.source || '',
        count: e.count,
        message: e.message || '',
      })),
    };
  }

  function localDay(iso) {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /* ---------- Mise en page du PDF ---------- */
  function toPdf(r) {
    const pdf = SO.pdf({ title: `Rapport de supervision, ${r.machineName}`, author: r.author });
    const LEFT = 48;
    const RIGHT = pdf.width - 48;
    const BOTTOM = pdf.height - 58;
    const GREY = '#56677d';
    const SEV = { critique: '#c62828', suspecte: '#6a3fb5', elevee: '#9a4f00', verifier: '#155a92' };
    let y = 0;

    const newPage = () => { pdf.addPage(); y = 56; };
    /** Passe à la page suivante s'il reste moins de h points. Renvoie true si la page a changé. */
    const need = (h) => { if (y + h <= BOTTOM) return false; newPage(); return true; };
    const paragraph = (value, { x = LEFT, size = 9.5, lead = 13, ...style } = {}) => {
      pdf.wrap(value, RIGHT - x, { size, ...style }).forEach((line) => {
        need(lead);
        pdf.text(line, x, y, { size, ...style });
        y += lead;
      });
    };
    const heading = (value) => {
      need(64); // un titre ne reste jamais seul en bas de page
      y += 16;
      pdf.text(value, LEFT, y, { size: 12.5, bold: true });
      pdf.line([[LEFT, y + 6], [RIGHT, y + 6]]);
      y += 22;
    };
    /** Tableau : cols = [{ label, w, ...style }], rows = [[texte ou { text, color, bold }]]. L'en-tête est répété à chaque page. */
    const table = (cols, rows) => {
      const size = 8.5;
      const head = () => {
        pdf.rect(LEFT, y - 11, RIGHT - LEFT, 17, '#f0f3f6');
        let x = LEFT + 5;
        cols.forEach((c) => { pdf.text(c.label, x, y, { size, bold: true, color: GREY }); x += c.w; });
        y += 18;
      };
      need(40);
      head();
      rows.forEach((row) => {
        const cells = row.map((v, i) => {
          const cell = typeof v === 'object' ? v : { text: v };
          const style = { size, mono: cols[i].mono, bold: cell.bold, color: cell.color };
          const lines = pdf.wrap(cell.text, cols[i].w - 8, style);
          if (lines.length > 12) lines.splice(11, lines.length, '[texte coupé]'); // message anormalement long
          return { style, lines };
        });
        const h = Math.max(...cells.map((c) => c.lines.length)) * 11 + 6;
        if (need(h)) head();
        let x = LEFT + 5;
        cells.forEach((c, i) => { c.lines.forEach((l, j) => pdf.text(l, x, y + j * 11, c.style)); x += cols[i].w; });
        y += h;
        pdf.line([[LEFT, y - 10], [RIGHT, y - 10]], { width: 0.4 });
        y += 2;
      });
      y += 4;
    };

    /* En-tête du document */
    newPage();
    pdf.text('SentinelOps', LEFT, y, { size: 11, bold: true });
    pdf.text(r.generated, RIGHT, y, { size: 8.5, color: GREY, align: 'right' });
    y += 32;
    pdf.wrap(`Rapport de supervision, ${r.machineName}`, RIGHT - LEFT, { size: 19, bold: true })
      .forEach((l) => { pdf.text(l, LEFT, y, { size: 19, bold: true }); y += 24; });
    pdf.text(r.period, LEFT, y, { size: 10.5, color: GREY });
    y += 8;

    heading('Identité de la machine');
    const half = (RIGHT - LEFT) / 2;
    for (let i = 0; i < r.identity.length; i += 2) {
      const pair = r.identity.slice(i, i + 2).map(([k, v]) => ({ k, lines: pdf.wrap(v, half - 88, { size: 9.5 }) }));
      const h = Math.max(...pair.map((c) => c.lines.length)) * 12 + 4;
      need(h);
      pair.forEach((c, j) => {
        pdf.text(c.k, LEFT + j * half, y, { size: 9.5, color: GREY });
        c.lines.forEach((l, k) => pdf.text(l, LEFT + j * half + 80, y + k * 12, { size: 9.5 }));
      });
      y += h;
    }

    heading('Ressources');
    paragraph(r.coverage, { color: GREY });
    if (r.stats.length) {
      y += 8;
      table([{ label: 'Ressource', w: 120 }, { label: 'Moyenne', w: 75 }, { label: 'Minimum', w: 75 }, { label: 'Maximum', w: 75 }, { label: 'Au-dessus du seuil', w: 150 }],
        r.stats.map((s) => [{ text: s.label, bold: true }, s.avg, s.min, s.max,
          s.over ? { text: `${plural(s.over, 'mesure', 'mesures')} (seuil ${s.threshold})`, color: SEV.critique } : `Jamais (seuil ${s.threshold})`]));
      chart();
    }

    heading(`Alertes détectées (${r.alerts.length})`);
    if (r.alerts.length) {
      table([{ label: 'Alerte', w: 150 }, { label: 'Gravité', w: 62 }, { label: 'Détectée le', w: 88 }, { label: 'Fois', w: 32 }, { label: 'Responsable', w: 95 }, { label: 'Statut final', w: 72 }],
        r.alerts.map((a) => [{ text: a.title, bold: true }, { text: a.severity, color: SEV[a.severityKey], bold: true }, a.createdAt, String(a.occurrences), a.assignee, a.status]));

      heading('Traitement des incidents');
      r.alerts.forEach((a) => {
        need(44);
        pdf.text(`${a.title}, ${a.createdAt}`, LEFT, y, { size: 10, bold: true });
        y += 13;
        if (a.cause) paragraph(a.cause, { color: GREY });
        if (!a.history.length) paragraph('Aucune action enregistrée.', { color: GREY });
        a.history.forEach((h) => {
          need(13);
          pdf.text(h.at, LEFT, y, { size: 9, color: GREY });
          paragraph(`${h.action}, par ${h.who}`, { x: LEFT + 92, size: 9 });
          if (h.comment) paragraph(`« ${h.comment} »`, { x: LEFT + 92, size: 9, color: GREY });
        });
        pdf.text('Statut final', LEFT, y, { size: 9, color: GREY });
        pdf.text(a.status, LEFT + 92, y, { size: 9, bold: true });
        y += 22;
      });
    } else paragraph('Aucune alerte sur la période.', { color: GREY });

    heading(`Événements importants (${r.events.length})`);
    if (r.events.length) {
      paragraph('Avertissements, erreurs et événements à l\'origine d\'une alerte. Les rafales identiques sont regroupées.', { color: GREY });
      y += 8;
      table([{ label: 'Date', w: 86 }, { label: 'Type', w: 104 }, { label: 'Niveau', w: 70 }, { label: 'Message', w: 239, mono: true }],
        r.events.map((e) => [e.at, e.count > 1 ? `${e.type} (${e.count} fois)` : e.type, e.level, e.message]));
    } else paragraph('Aucun événement important sur la période.', { color: GREY });

    /* Pieds de page, une fois le nombre de pages connu */
    const total = pdf.pageCount();
    for (let p = 1; p <= total; p++) {
      pdf.goTo(p);
      pdf.line([[LEFT, pdf.height - 42], [RIGHT, pdf.height - 42]]);
      pdf.text(`SentinelOps, ${r.machineName}. ${r.period}.`, LEFT, pdf.height - 28, { size: 8, color: GREY });
      pdf.text(`Page ${p} sur ${total}`, RIGHT, pdf.height - 28, { size: 8, color: GREY, align: 'right' });
    }
    return pdf;

    /** Courbes des trois ressources, de 0 à 100 %, placées selon l'heure réelle des mesures. */
    function chart() {
      if (r.metrics.length < 2) return;
      const h = 110;
      need(h + 40);
      const x0 = LEFT + 30;
      const top = y + 14;
      const t0 = new Date(r.metrics[0].at).getTime();
      const t1 = new Date(r.metrics[r.metrics.length - 1].at).getTime();
      const px = (iso) => x0 + ((new Date(iso) - t0) / (t1 - t0)) * (RIGHT - x0);
      const py = (v) => top + h - (v / 100) * h;
      let lx = x0;
      RESOURCES.forEach(([k, color]) => {
        pdf.line([[lx, y - 3], [lx + 14, y - 3]], { color, width: 1.6 });
        pdf.text(SO.RESOURCES[k], lx + 19, y, { size: 8, color: GREY });
        lx += 80;
      });
      [0, 50, 100].forEach((v) => {
        pdf.line([[x0, py(v)], [RIGHT, py(v)]], { width: 0.4 });
        pdf.text(`${v} %`, x0 - 5, py(v) + 3, { size: 7.5, color: GREY, align: 'right' });
      });
      RESOURCES.forEach(([k, color]) => pdf.line(r.metrics.map((p) => [px(p.at), py(p[k])]), { color, width: 1.1 }));
      // Une seule ligne de seuil si les trois ressources ont le même.
      [...new Set(RESOURCES.map(([k]) => r.thresholds[k]))].forEach((t) => pdf.line([[x0, py(t)], [RIGHT, py(t)]], { color: SEV.critique, width: 0.7, dash: [4, 3] }));
      pdf.text(SO.formatDate(r.metrics[0].at), x0, top + h + 12, { size: 7.5, color: GREY });
      pdf.text(SO.formatDate(r.metrics[r.metrics.length - 1].at), RIGHT, top + h + 12, { size: 7.5, color: GREY, align: 'right' });
      y = top + h + 22;
    }
  }

  SO.report = { build, toPdf, resources: RESOURCES };
})();
