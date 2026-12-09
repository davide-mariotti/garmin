// Il piano nelle pagine: sedute di corsa, forza e bici con lo stato (fatta, spostata, non registrata) e il dettaglio
// in un pannello. Lo usano dashboard.html (Oggi), piano.html e wiki.html. I dati del piano sono in piano.js (privato).
// Richiede common.js. Uso: const UI = planUI(PLAN, GARMIN).
const GIF = 'https://cdn.jsdelivr.net/gh/JahelCuadrado/ExerciseGymGifsDB@v1.1.0/';
const DAY_LBL = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const KIND = { wu: 'Riscaldamento', cd: 'Defaticamento', run: '', rec: 'Recupero' };
const paceRange = p => p ? `${clock(p[0])}–${clock(p[1])} /km` : '';
const hrRange = h => h ? `${h[0]}–${h[1]} bpm` : '';
const mins = s => `~${Math.round(s / 60)}'`;

function planUI(P, D) {
  const TODAY = TODAY_REAL, Z = P.zones(), SESS = P.sessions(Z), STR = (P.strength?.(Z) || []).filter(f => !f.skip), BIKES = P.bikes?.(Z) || [];
  // attività vere per giorno: corse, bici, forza
  const RUNS = {}, RIDES = {}, LIFTS = {};
  (D?.activities || []).forEach(a => {
    const m = isRun(a) ? RUNS : sport(a) === 'Bici' ? RIDES : /strength/.test(a.activityType?.typeKey || '') ? LIFTS : null;
    if (m) (m[a.startTimeLocal.slice(0, 10)] ||= []).push(a);
  });

  // Corsa fatta: la corsa del suo giorno; se manca, una corsa della stessa settimana in un giorno senza seduta, entro 2 giorni
  // (sabato invece di venerdì); se manca ancora, un'uscita in bici entro un giorno al posto della corsa (non la bici del sabato).
  const DONE = {};
  const near = (list, d, max) => list.filter(s => !DONE[s.id] && Math.abs(daysBetween(s.date, d)) <= max)
    .sort((a, b) => Math.abs(daysBetween(a.date, d)) - Math.abs(daysBetween(b.date, d)) || (a.date < b.date ? -1 : 1))[0];
  for (const w of P.weeks) {
    const ss = SESS.filter(s => s.week === w), days = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(w.start, i)).filter(d => d <= TODAY);
    ss.filter(s => s.date <= TODAY && RUNS[s.date]).forEach(s => DONE[s.id] = { acts: RUNS[s.date] });
    for (const d of days.filter(d => RUNS[d] && !ss.some(s => s.date === d))) { const s = near(ss, d, 2); if (s) DONE[s.id] = { acts: RUNS[d], moved: d }; }
    for (const d of days.filter(d => RIDES[d] && !BIKES.some(b => b.date === d))) { const s = near(ss.filter(s => s.date <= TODAY || d < s.date), d, 1); if (s) DONE[s.id] = { acts: RIDES[d], bike: true, moved: d !== s.date && d }; }
  }
  const actual = s => {
    const m = DONE[s.id]; if (!m) return null;
    const km = sum(m.acts.map(a => a.distance)) / 1000, dur = sum(m.acts.map(a => a.duration));
    return { km, dur, pace: dur / km, hr: avg(m.acts.map(a => a.averageHR)), acts: m.acts, bike: m.bike, moved: m.moved };
  };
  // forza fatta: attività di forza dello stesso giorno o, se spostata, della stessa settimana con il nome della seduta Garmin
  const lifts = f => Object.entries(LIFTS).flatMap(([d, as]) => d === f.date ? as : d >= f.week.start && d <= addDays(f.week.start, 6) ? as.filter(a => a.activityName?.includes(f.name)) : []);
  const weekday = d => DAY_LBL[(new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7].toLowerCase();
  const doneTxt = a => (a.bike ? `in bici · ${Math.round(a.dur / 60)}'` : `${nf(a.km, 1)} km · ${clock(a.pace)}/km`) + (a.moved ? ` · ${weekday(a.moved)} ${dayMonth(a.moved)}` : '');
  const actLink = a => `<a href="dashboard.html${location.search}#attivita-${a.activityId}">Apri «${esc(a.activityName)}»</a>`;

  // ---------- sedute del giorno e della settimana ----------
  const itemsOn = d => [
    ...SESS.filter(s => s.date === d).map(x => ({ k: 's', x })),
    ...STR.filter(f => f.date === d).map(x => ({ k: 'f', x })),
    ...BIKES.filter(b => b.date === d).map(x => ({ k: 'b', x })),
  ];
  const status = (ok, date, txt) => ok ? `<span class="ok">✓ ${txt}</span>` : date < TODAY ? '<span class="no">non registrata</span>' : '';
  function chip({ k, x }) {
    if (k === 's') {
      const a = actual(x);
      return `<button class="it" type="button" style="--c:var(${P.TYPES[x.type][1]})" data-open="s-${x.id}"><b>${esc(x.title)}</b><span>~${nf(x.km)} km · ${Math.round(x.sec / 60)}'</span>${status(a, x.date, a && doneTxt(a))}</button>`;
    }
    if (k === 'f') {
      const a = lifts(x);
      return `<button class="it extra" type="button" data-open="f-${x.id}"><b>Forza ${x.kind}</b><span>${x.sets} serie · ${mins(x.sec)}</span>${status(a.length, x.date, `fatta · ${Math.round(sum(a.map(y => y.duration)) / 60)}'`)}</button>`;
    }
    const a = RIDES[x.date] || [];
    return `<button class="it extra" type="button" data-open="b-${x.id}"><b>${esc(x.title)}</b><span>rulli, rolling</span>${status(a.length, x.date, `${Math.round(sum(a.map(y => y.duration)) / 60)}'`)}</button>`;
  }
  const weekOf = d => P.weeks.find(w => d >= w.start && d <= addDays(w.start, 6));
  const ranKm = (from, to) => sum(Object.entries(RUNS).filter(([d]) => d >= from && d <= to && d <= TODAY).flatMap(([, as]) => as.map(a => a.distance / 1000)));
  // km previsti e corsi di una settimana; i giorni (su telefono quelli di riposo spariscono); la settimana con la sua intestazione
  const weekKm = w => ({ plan: sum(SESS.filter(s => s.week === w).map(s => s.km)), ran: w.start <= TODAY ? ranKm(w.start, addDays(w.start, 6)) : null });
  const daysHtml = w => `<div class="days">${DAY_LBL.map((l, i) => {
    const d = addDays(w.start, i), its = itemsOn(d);
    return `<div class="day${d === TODAY ? ' today' : ''}${its.length ? '' : ' rest'}"><span class="dl">${l} ${+d.slice(8)}</span><div class="its">${its.map(chip).join('')}</div></div>`;
  }).join('')}</div>`;
  function weekHtml(w) {
    const end = addDays(w.start, 6), now = TODAY >= w.start && TODAY <= end, k = weekKm(w);
    return `<article class="week${now ? ' now' : ''}" id="w-${w.start}"><header>
        <div><b>${P.weekLabel(w.start)} · ${dayMonth(w.start)} – ${dayMonth(end)}</b>${now ? '<span class="pill">Questa settimana</span>' : ''}<p>${esc(w.focus || '')}</p></div>
        <div class="km"><b>${nf(k.plan)}</b><span>km previsti${k.ran != null ? ` · ${nf(k.ran)} corsi` : ''}</span></div></header>${daysHtml(w)}</article>`;
  }

  // ---------- struttura della seduta ----------
  function stepHtml(s) {
    if (s.rep) return `<li><b>${s.rep} ×</b><ul>${s.steps.map(stepHtml).join('')}</ul></li>`;
    const [kind, q, z, nt] = s, zz = Z[z];
    const amount = typeof q === 'number' ? `${nf(q, q % 1 ? 1 : 0)} km` : q;
    const tgt = [paceRange(zz.pace), hrRange(zz.hr)].filter(Boolean).join(' · ');
    return `<li><span class="sw" style="background:var(--z${zz.lvl})"></span><b>${KIND[kind] ? KIND[kind] + ' ' : ''}${amount}</b> ${kind === 'run' || kind === 'rec' ? `<span>${esc(zz.name.toLowerCase())}</span>` : ''}
      ${tgt ? `<div class="tgt">${tgt}</div>` : ''}${nt ? `<div class="nt">${esc(nt)}</div>` : ''}</li>`;
  }
  const stepsHtml = s => `<ol class="steps">${s.steps.map(stepHtml).join('')}</ol>`;
  function flat(steps, out = []) {
    for (const s of steps) {
      if (s.rep) { for (let i = 0; i < s.rep; i++) flat(s.steps, out); continue; }
      out.push({ sec: P.estimate([s], Z).sec, z: Z[s[2]] });
    }
    return out;
  }
  const profile = s => `<div class="prof">${flat(s.steps).map(b => `<div style="flex:${Math.max(b.sec, 1)};height:${18 + b.z.lvl * 16}%;background:var(--z${b.z.lvl})"></div>`).join('')}</div>`;

  // esercizi di forza: gif, nome e consiglio, ripetizioni, recupero e carico (per la data: le gambe crescono a tappe)
  const qty = e => (typeof e.q === 'number' ? `${e.q}` : `${P.secs(e.q)}"`) + (e.side ? ' per lato' : '');
  const loadTxt = (e, f) => { const kg = P.load ? P.load(e, f) : e.kg * (e.n || 1); return !kg ? 'corpo libero' : kg > e.kg ? `${e.n} × ${e.kg} kg` : `1 × ${e.kg} kg`; };
  const exTable = f => `<div class="table-wrap"><table class="ex"><thead><tr><th>Esercizio</th><th class="num">Ripetizioni</th><th class="num">Recupero</th><th class="num">Carico</th></tr></thead><tbody>
    ${f.ex.map(e => `<tr><td><a class="gif" href="${GIF}${e.gif}.gif" target="_blank" rel="noopener" title="Apri la gif"><img src="${GIF}${e.gif}.gif" alt="${esc(e.name)}: esecuzione" loading="lazy" width="72" height="72"></a><div class="exn"><b>${esc(e.name)}</b><small>${esc(P.legNote ? P.legNote(e, f) : e.note)}</small></div></td>
      <td class="num" data-l="${typeof e.q === 'number' ? 'ripetizioni ' : 'durata '}">${qty(e)}</td><td class="num" data-l="recupero ">${e.rest}"${e.side && typeof e.q !== 'number' ? `<small>+ ${P.SWITCH}" al cambio lato</small>` : ''}</td><td class="num">${loadTxt(e, f)}</td></tr>`).join('')}</tbody></table></div>`;

  // ---------- pannello di dettaglio ----------
  const stat = (b, s) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`;
  const head = (c, tag, title, sub) => `<div class="panel-h"><div style="flex:1;min-width:0"><span class="chip" style="--c:${c}">${tag}</span><h2>${esc(title)}</h2><p>${sub}</p></div>
    <button class="icon-btn" type="button" data-close aria-label="Chiudi">${icon('close')}</button></div>`;
  function panel(key) {
    const k = key[0], id = key.slice(2);
    if (k === 's') {
      const s = SESS.find(x => x.id === id); if (!s) return null;
      const a = actual(s);
      return head(`var(${P.TYPES[s.type][1]})`, `${P.TYPES[s.type][0]} · ${esc(s.week.phase)}`, s.title, `${fmtDay(s.date)} · ${P.weekLabel(s.week.start)}`) + `<div class="panel-b">
        <div class="stats">${stat(`~${nf(s.km, s.km % 1 ? 1 : 0)} km`, 'Distanza stimata')}${stat(hm(s.sec), 'Durata stimata')}
          ${a ? stat(`✓ ${a.bike ? hm(a.dur) : `${nf(a.km, 1)} km`}`, `${a.bike ? 'In bici al posto della corsa' : `Corsi a ${clock(a.pace)}/km`} · FC ${nf(a.hr)}${a.moved ? ` · ${dayMonth(a.moved)}` : ''}`) : ''}</div>
        ${a ? `<p class="links">${a.acts.map(actLink).join('<br>')}</p>` : ''}
        ${s.why ? `<div class="why"><b>Perché:</b> ${esc(s.why)}</div>` : ''}
        <div><span class="label">Struttura</span>${stepsHtml(s)}</div>
        <div><span class="label">Profilo</span>${profile(s)}</div>
        ${s.week.focus ? `<p class="sub" style="margin:0">Settimana: ${esc(s.week.focus)}</p>` : ''}</div>`;
    }
    if (k === 'f') {
      const f = STR.find(x => x.id === id); if (!f) return null;
      const a = lifts(f);
      return head('var(--muted)', `Forza · ${esc(f.week.phase)}`, `Forza ${f.kind} · ${f.label}`, `${fmtDay(f.date)} · su Garmin «${esc(f.title)}»`) + `<div class="panel-b">
        <div class="stats">${stat(`${f.sets} serie`, f.sets < 3 ? 'Settimana leggera' : 'Settimana di carico')}${stat(mins(f.sec), 'Durata')}
          ${a.length ? stat(`✓ ${Math.round(sum(a.map(y => y.duration)) / 60)}'`, `Fatta${a[0].startTimeLocal.slice(0, 10) !== f.date ? ` il ${dayMonth(a[0].startTimeLocal.slice(0, 10))}` : ''}`) : ''}</div>
        ${a.length ? `<p class="links">${a.map(actLink).join('<br>')}</p>` : ''}
        <div class="why"><b>Perché:</b> ${esc(f.why)}</div>
        <div><span class="label">Esercizi · ${f.sets} serie ciascuno</span>${exTable(f)}</div>
        <p class="sub" style="margin:0">Subito dopo la corsa. Ogni serie si chiude con 2–3 ripetizioni ancora in canna. Regole e progressione nella <a href="wiki.html${location.search}#forza">Wiki</a>.</p></div>`;
    }
    const b = BIKES.find(x => x.id === id); if (!b) return null;
    const a = RIDES[b.date] || [];
    return head('var(--s2)', `Bici · ${esc(b.week.phase)}`, b.title, `${fmtDay(b.date)} · su MyWhoosh, non sull’orologio`) + `<div class="panel-b">
      <div class="stats">${stat(`${b.min}'`, 'Previsti')}${a.length ? stat(`✓ ${Math.round(sum(a.map(y => y.duration)) / 60)}'`, `${nf(avg(a.map(y => y.avgPower)))} W · FC ${nf(avg(a.map(y => y.averageHR)))}`) : ''}</div>
      ${a.length ? `<p class="links">${a.map(actLink).join('<br>')}</p>` : ''}
      <div class="why"><b>Perché:</b> ${esc(b.why)}</div></div>`;
  }
  let dlg = null, back = '';
  function open(key) {
    const html = panel(key); if (!html) return;
    if (!dlg) {
      dlg = document.body.appendChild(Object.assign(document.createElement('dialog'), { className: 'modal', tabIndex: -1 }));
      dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
      dlg.addEventListener('close', () => history.replaceState(null, '', location.pathname + location.search + back));
    }
    if (!dlg.open) back = /^#[sfb]-/.test(location.hash) ? '' : location.hash;
    dlg.innerHTML = html;
    if (!dlg.open) dlg.showModal();
    dlg.focus();  // il fuoco al pannello, non alla X
    dlg.scrollTop = 0;
    history.replaceState(null, '', location.pathname + location.search + '#' + key);
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) open(b.dataset.open); });
  const fromHash = () => { const m = location.hash.match(/^#([sfb]-\d{4}-\d\d-\d\d)$/); if (m) open(m[1]); return !!m; };

  return { P, Z, SESS, STR, BIKES, RUNS, actual, lifts, itemsOn, chip, weekOf, weekKm, daysHtml, weekHtml, stepsHtml, exTable, doneTxt, actLink, open, fromHash };
}
