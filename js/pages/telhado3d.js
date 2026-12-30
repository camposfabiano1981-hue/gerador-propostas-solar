/*
 * Tela Telhado 3D (#/telhado/<proposta>): o telhado da proposta em 3D, com as sombras do ano inteiro, o melhor lugar dos módulos e a perda
 * que entra na geração. O estudo só passa para a proposta em "Usar na proposta" (App.Telhado.pendente, aplicado pelo formulário); até lá,
 * fica guardado como rascunho neste aparelho.
 */
(function (App) {
  'use strict';

  const U = App.U, UI = App.UI, S = App.Store, C = App.Calc, M = App.Sombra, T = App.Telhado, X = App.Telhado3D;
  const h = U.h, RAD = Math.PI / 180, RASCUNHO = 'telhado3d.rascunho', MES = C.MESES_CURTOS;
  const MESN = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const lim = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  const soma = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };
  const pct = function (x, d) { return U.fmt(100 * x, d == null ? 1 : d) + '%'; };
  const num = function (x) { return U.fmt(x, 0); };
  const hm = function (x) { const m = Math.round(x * 60); return Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };
  const dataDe = function (n) { let m = 0; while (n > M.DIAS[m]) n -= M.DIAS[m++]; return n + ' ' + MES[m]; };
  const mods_ = function (n) { return n + (n === 1 ? ' módulo' : ' módulos'); };
  const doisDig = function (n) { return String(n).padStart(2, '0'); };

  const quando = function (ms) { const d = new Date(ms); return doisDig(d.getDate()) + '/' + doisDig(d.getMonth() + 1) + ', às ' + d.getHours() + 'h' + doisDig(d.getMinutes()); };

  /* estudos ainda não usados na proposta, neste aparelho (os seis mais recentes) */
  function rascunhos() { try { return JSON.parse(localStorage.getItem(RASCUNHO)) || {}; } catch (e) { return {}; } }
  function porRascunho(id, v) {
    const r = rascunhos();
    if (v) r[id] = v; else delete r[id];
    Object.keys(r).sort(function (a, b) { return r[b].em - r[a].em; }).slice(6).forEach(function (k) { delete r[k]; });
    try { localStorage.setItem(RASCUNHO, JSON.stringify(r)); } catch (e) { /* sem armazenamento */ }
  }

  /** O estudo deste aparelho que ainda não está na proposta: {quando: "30/12, às 13h40", saiu: a pessoa escolheu não usar}; null se não houver. */
  T.guardado = function (id) { const r = id ? rascunhos()[id] : null; return r && r.e ? { quando: quando(r.em), saiu: !!r.saiu } : null; };
  /** O estudo foi gravado na proposta: o rascunho deste aparelho não é mais preciso. */
  T.esquecer = function (id) { porRascunho(id, null); };

  UI.rota('/telhado/:id', function (cont, params) { tela(cont, params.id); });

  function tela(cont, id) {
    const p = S.get('propostas', id);
    if (!p) { UI.toast('Proposta não encontrada.', 'erro'); UI.ir('#/propostas'); return; }
    const volta = '#/proposta/' + id, ctx = C.contexto();
    const calcular = function (extra) { return C.calcular(Object.assign(U.clone(p), extra), ctx); };
    const cli = ctx.clientes.find(function (x) { return x.id === p.clienteId; }) || null, loc = ctx.localidades.find(function (x) { return x.id === p.localidadeId; }) || null;
    const hoje = calcular({});                         // a proposta como está gravada
    let base = calcular({ sombraModo: 'nao' });        // a proposta sem o estudo: HSP, perfil do ano, PR e strings
    const voltar = function (r) { return h('button.btn', { type: 'button', onclick: function () { UI.ir(volta); } }, r); };
    cont.appendChild(UI.cabecalho('Telhado 3D e sombras', ['Proposta ' + p.numero, cli ? cli.nome : '', base.cidade].filter(Boolean).join(' · '), voltar('← Voltar à proposta')));

    const falta = !base.permiteFV ? 'Esta proposta é só de armazenamento: não tem módulos no telhado.'
      : !base.modulo ? 'Escolha o módulo fotovoltaico na proposta antes de abrir o telhado em 3D.'
        : !(base.hsp > 0) ? 'Escolha a cidade de instalação na proposta antes de abrir o telhado em 3D.'
          : !(base.nModulos > 0) ? 'Informe o consumo ou a quantidade de módulos na proposta antes de abrir o telhado em 3D.'
            : base.nModulos > T.MAX ? 'O Telhado 3D vai até ' + T.MAX + ' módulos, e esta proposta tem ' + num(base.nModulos) + '.' : '';
    if (falta) { cont.appendChild(h('div.card', h('p', falta), voltar('Voltar à proposta'))); return; }

    const raiz = h('div.t3d');
    cont.appendChild(raiz);
    const vivo = function () { return document.body.contains(raiz); };
    const mod = T.modulo(base.modulo), plano = loc && loc.hspPlano, inv = ctx.equipamentos.find(function (e) { return e.id === p.inversorId; });
    const micro = inv ? inv.tipo === 'micro' : !base.hibridoAtivo && p.topologia === 'micro', Q = micro ? 'micro' : 'string';

    /* ------------------------------------------------------------ o estudo */

    const padrao = T.padrao(p, { n: base.nModulos, mod: mod }), nProposta = base.nModulos;
    const deste = p.telhado3d && (!p.telhado3d.clienteId || !p.clienteId || p.telhado3d.clienteId === p.clienteId);
    const daProposta = function () {
      const e = T.normalizar(deste ? U.clone(p.telhado3d) : null, padrao);
      delete e.res;
      return { e: e, n: nProposta, semPagina: deste && p.sombraModo === 'calculo' && p.telhado3d.semPagina === true };
    };
    const ras = rascunhos()[id];
    let E, n, semPagina;                               // estudo, módulos pedidos e a escolha de não mostrar a página ao cliente
    const abrir = function (x) { E = x.e; n = x.n; semPagina = !!x.semPagina; };
    abrir(ras && ras.e ? { e: T.normalizar(ras.e, padrao), n: lim(Math.round(U.numOr(ras.n, nProposta)), 1, T.MAX), semPagina: ras.semPagina } : daProposta());

    let dia = 172, hora = 9, modo = 'sombra', aba = 'telhado', sel = null, editando = false, mesSel = null, celSel = null, pilha = [], tocando = null;
    let cena = null, ids = [], mods = [], R = null, partes = [], K = null, res = null, por = 0, refs = null, mapa = null, fino = false, depois = null, g3 = null, inicial = '';
    const kwp = function () { return ids.length * mod.wp / 1000; }, escala = function () { return kwp() * base.hsp * 365; };
    const completo = function () { return !!E.medido && (E.obs.length > 0 || !!E.semObst); };
    const assinatura = function () { return JSON.stringify([E.tel, E.obs, E.mont, E.arr, E.arr === 'bloco' ? 0 : E.chaves, E.medido || false, !!E.semObst, E.sat ? [E.sat.lat, E.sat.lon, !!E.sat.vistos] : 0, n, semPagina, E.local && [E.local.lat, E.local.lon]]); };

    /* ------------------------------------------------------------ peças da tela */

    const botao = function (rotulo, f, cls) { return h('button.btn' + (cls || ''), { type: 'button', onclick: f }, rotulo); };
    const tela3 = h('canvas.t3d-tela', { 'aria-label': 'Casa em 3D com módulos, sombras e obstáculos' }), aviso = h('div.t3d-aviso', 'Buscando o sol da região…'), agora = h('div.t3d-agora');
    const ceu = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ceu.setAttribute('viewBox', '-60 -60 120 120'); ceu.setAttribute('class', 't3d-ceu'); ceu.setAttribute('role', 'img'); ceu.setAttribute('aria-label', 'Posição do sol vista de cima, com os pontos cardeais');
    const bEditar = h('button', { type: 'button', 'aria-pressed': 'false', onclick: function () { editar(!editando); } }, 'Editar');
    const bSat = h('button.sat', { type: 'button', onclick: satelite }, 'Satélite'), credito = h('p.t3d-credito', { hidden: true });
    const legenda = h('div.t3d-legenda'), editor = h('div.t3d-editor', { hidden: true });
    const palco = h('section.t3d-palco', { 'aria-label': 'Telhado em 3D' }, tela3, aviso, agora, ceu,
      h('div.t3d-vistas', h('button', { type: 'button', onclick: function () { if (g3) g3.vista('frente'); } }, 'Frente'), h('button', { type: 'button', onclick: function () { if (g3) g3.vista('topo'); } }, 'De cima'), bEditar, bSat), legenda, editor);
    const opcoes = function (l, atual, f, rot) {
      return h('div.t3d-opcoes', { role: 'group', 'aria-label': rot || null }, l.map(function (x) { return h('button', { type: 'button', 'aria-pressed': String(x[0] === atual), onclick: function () { f(x[0]); } }, x[1]); }));
    };
    const modosBox = h('div.t3d-modos'), fala = h('p.t3d-fala'), tempo = h('div.t3d-tempo');
    const regua = function (a, b, s, rot, f) { return h('input', { type: 'range', min: a, max: b, step: s, 'aria-label': rot, oninput: f }); };
    const iHora = regua(4.5, 20, 0.1, 'Hora do dia', function () { if (tocando === 'dia') toca(null); hora = +iHora.value; relogio(); });
    const iDia = regua(1, 365, 1, 'Dia do ano', function () { if (tocando === 'ano') toca(null); dia = +iDia.value; relogio(); });
    const oHora = h('output'), oDia = h('output'), tDia = h('button', { type: 'button', 'aria-label': 'Animar o dia', onclick: function () { toca('dia'); } }, '▶'), tAno = h('button', { type: 'button', 'aria-label': 'Animar o ano', onclick: function () { toca('ano'); } }, '▶');
    const datas = [[172, '21 jun'], [266, '23 set'], [355, '21 dez']].map(function (x) { return h('button', { type: 'button', 'data-d': x[0], onclick: function () { toca(null); dia = x[0]; relogio(); } }, x[1]); });
    U.append(tempo, [h('div.t3d-barra', tDia, iHora, oHora), h('div.t3d-barra', tAno, iDia, oDia), h('div.t3d-datas', datas)]);

    const nPerda = h('b', '…'), nPerdaSub = h('small'), nAno = h('b', '…'), nAnoSub = h('small'), nMes = h('b', '…'), nMesSub = h('small');
    const numerosBox = h('section.t3d-numeros', { 'aria-live': 'polite' },
      h('div.dest', nPerda, h('div', h('strong', 'de perda por sombra no ano'), nPerdaSub)), h('div', h('small', 'Geração no ano'), nAno, nAnoSub), h('div', h('small', 'Por mês, em média'), nMes, nMesSub));
    const dicaBox = h('section.card.t3d-dica'), abasBox = h('div.t3d-abas', { role: 'tablist' }), painelBox = h('div.t3d-painel');
    const bDesfazer = botao('Desfazer', desfazer, '.pequeno');
    const naProposta = h('section.card.t3d-usar'), degraus = h('div.t3d-degraus'), textoPR = h('p.t3d-peq'), culpadosBox = h('ul.t3d-lista'), meses = h('div.t3d-meses'), leituraMes = h('p.t3d-leitura'), tabela = h('table');
    const grade = h('div.t3d-grade'), escalaHora = h('div.t3d-escala'), leituraHora = h('p.t3d-leitura'), metodo = h('ul');
    const barraTxt = h('div'), bUsar = botao('Usar na proposta', usarNaProposta, '.primario'), avisos = h('div.t3d-avisos');

    U.append(raiz, [avisos,
      h('div.t3d-mesa',
        h('div.t3d-cena', palco, credito, modosBox, fala, tempo),
        h('div.t3d-lado', numerosBox, dicaBox, h('section.card', abasBox, painelBox, h('div.acoes', bDesfazer, botao('Começar de novo', recomecar, '.pequeno'))), naProposta)),
      h('div.t3d-ano',
        h('section.card', h('h3', 'O que muda na geração'), degraus, textoPR),
        h('section.card', h('h3', 'O que faz sombra'), culpadosBox, h('p.t3d-peq', 'Quanto o sistema geraria a mais sem cada um. Toque para ver no telhado.')),
        h('section.card', h('h3', 'Geração mês a mês'), h('div.t3d-chaves', h('span', h('i.g'), 'Geração com sombra'), h('span', h('i.p'), 'Perdida na sombra')), meses,
          h('div.t3d-rotmes', { 'aria-hidden': 'true' }, MES.map(function (m) { return h('span', m); })), leituraMes, h('details', h('summary', 'Ver em tabela'), h('div.tabela-rolagem', tabela))),
        h('section.card', h('h3', 'Em que hora a sombra pega'), grade, escalaHora, leituraHora),
        h('section.card.toda', h('details', h('summary', 'Como o cálculo é feito'), metodo))),
      h('div.t3d-barra-usar', barraTxt, bUsar)]);

    /* ------------------------------------------------------------ a conta */

    /** O telhado com as medidas atuais e os módulos no lugar. */
    function preparar() { cena = T.montar(E, mod); usar(T.escolher(E, cena, n)); }
    function usar(l) {
      ids = l; mods = ids.map(function (i) { return cena.pos[i]; });
      if (E.arr !== 'bloco') E.chaves = mods.map(T.chave);
      if (ids.length && ids.length !== base.nModulos) base = calcular({ sombraModo: 'nao', nModulos: ids.length });   // as strings acompanham a quantidade
      por = !micro && base.strings && base.strings.nStrings > 1 ? base.strings.porString : 0;
    }
    /** Conta rápida, na hora (o cálculo fino vem depois, em segundo plano). */
    function rapido(leve) {
      fino = false;
      R = M.simular({ local: E.local, solidos: cena.sol, entreFilas: cena.fil, mods: mods, passo: 60, salto: (leve ? 10 : 5) * (ids.length > 100 ? 3 : 1), porString: por });
      partes = [{ ids: ids, r: R, base: refs }];
      contar();
    }
    function contar() {
      if (!ids.length) { K = res = null; return; }
      res = T.resumir(partes, { mod: mod, por: por });
      K = T.contas(res, { micro: micro, fatores: base.fatores, pr: base.prBase, sombraPR: base.premissas.sombraPR, plano: plano });
    }
    const calc = T.calculadora(chegou);
    let pedido = 0, relogioFino = 0;
    function pedirFino(ms) {
      clearTimeout(relogioFino);
      const q = ++pedido;                              // a resposta de um pedido anterior deixa de valer já
      if (!ids.length) return;
      relogioFino = setTimeout(function () {
        if (vivo()) calc.pedir(T.pedido(E, cena, { id: q, ids: ids, n: E.arr === 'melhor' ? Math.min(n, cena.pos.length, T.MAX) : ids.length, micro: micro, por: por }));
      }, ms);
    }
    function chegou(m) {
      if (m.id !== pedido || !vivo()) return;
      if (m.parte === 1) {
        if (m.ids.join() !== ids.join()) { usar(m.ids); if (g3) g3.modulos(cena, ids); if (aba === 'modulos') painel(); lembrar(); }
        R = m.r; partes = [m]; contar(); numeros(); graficos(); pintura(); if (modo === 'sombra') relogio();
      } else if (m.parte === 2) {
        partes = [partes[0], m]; fino = true; contar(); dica(); culpados(); efeito(); marcas();
        if (depois) { const f = depois; depois = null; f(); }
      } else { mapa = m.mapa; if (modo === 'lugar') pintura(); }
    }

    /* ------------------------------------------------------------ mudanças */

    let marcado = false, junto = null;
    const foto = function () { return JSON.stringify({ e: E, n: n, semPagina: semPagina }); };
    function guardar() { pilha.push(foto()); if (pilha.length > 60) pilha.shift(); bDesfazer.disabled = false; }
    const rascunhar = function (saiu) { porRascunho(id, assinatura() !== inicial ? { em: Date.now(), e: E, n: n, semPagina: semPagina, saiu: !!saiu } : null); };
    const lembrar = U.debounce(function () { if (vivo() && inicial) rascunhar(); }, 300);
    function casaNoDesenho(leve) { g3.telhado(cena, E.obs, { cob: T.cobertura(p.telhado), aberta: p.telhado === 'Carport' && E.tel.tipo !== 'solo' && E.tel.tipo !== 'laje', leve: leve, foto: chaoFoto() }); }
    /** Refaz tudo depois de uma mudança. o: {casa: false mantém a casa, painel: false mantém o painel, leve: arrastando}. */
    function mudou(o) {
      o = o || {}; depois = null;
      preparar(); rapido(o.leve);
      if (o.casa !== false) mapa = null;
      if (g3) {
        if (o.casa !== false) casaNoDesenho(o.leve);
        g3.obstaculos(cena, E.obs, sel, o.leve); g3.modulos(cena, ids);
      }
      pintura(); numeros();
      if (o.painel !== false) painel();
      if (!o.leve) { graficos(); dica(); culpados(); efeito(); }
      mostrarEditor(); relogio(); pedirFino(o.leve ? 260 : 120); lembrar();
    }
    function logo(o) {
      if (junto) { if (o.casa !== false) junto.casa = true; return; }
      junto = o;
      requestAnimationFrame(function () { const q = junto; junto = null; if (q && vivo()) mudou(q); });
    }
    /** Mudança vinda de um campo: enquanto arrasta a régua, a conta leve; no fim, a completa. */
    function aplicar(f, casa, leve) {
      if (!marcado) { guardar(); marcado = true; }
      f();
      if (leve) logo({ casa: casa, painel: false, leve: true });
      else { marcado = false; junto = null; mudou({ casa: casa, painel: false }); }
    }
    function trocar(f, o) { guardar(); f(); mudou(o); }
    function desfazer() {
      if (!pilha.length) return;
      const x = JSON.parse(pilha.pop()), l = E.local;
      abrir(x); sel = null; editar(false, true); bDesfazer.disabled = !pilha.length;
      if (!l || l.lat !== E.local.lat || l.lon !== E.local.lon) refs = M.referencia(E.local);
      mudou();
    }
    function recomecar() { trocar(function () { const l = E.local; E = T.normalizar(null, padrao); E.local = l; n = nProposta; semPagina = false; sel = null; editar(false, true); }); if (g3) g3.vista('frente'); }

    /* ------------------------------------------------------------ desenho, marcas e legenda */

    function marcas() { if (g3) g3.marcar({ lugar: modo === 'lugar', editando: editando, melhor: partes[1] ? partes[1].melhor : null }); }
    function pintura() {
      const l = [];
      if (g3) { g3.mostrarModulos(modo !== 'lugar'); if (modo !== 'perda') g3.pintar(null); if (modo !== 'lugar') g3.mapa(null); }
      if (modo === 'perda' && ids.length) {
        const v = R.mod.map(function (m) { return m.livre > 0 ? Math.max(0, 1 - m[Q] / m.livre) : 0; }), topo = g3 ? g3.pintar(v) : Math.max(0.1, Math.max.apply(null, v));
        l.push(h('span', 'Geração que cada módulo perde no ano'), h('i', { style: 'background:' + X.faixa(X.PERDA) }), h('div', h('span', '0%'), h('span', pct(topo, 0))));
      }
      if (modo === 'lugar') {
        if (g3) g3.mapa(mapa);
        l.push(h('span', mapa ? 'Sol que chega ao telhado no ano' : 'Calculando o sol de cada ponto do telhado…'), h('i', { style: 'background:' + X.faixa(X.LUZ) }), h('div', h('span', 'menos sol'), h('span', 'mais sol')),
          h('div.chave', E.arr === 'melhor' ? h('span', h('u.b'), 'módulos no melhor lugar') : [h('span', h('u.a'), 'módulos agora'), h('span', h('u.b'), 'melhor lugar')]));
      }
      if (modo === 'sombra' && E.sat && !E.sat.vistos && E.obs.some(function (x) { return x.sat; })) l.push(h('span', 'Toque nos vizinhos mais altos e informe os pisos.'));
      bSat.classList.toggle('novo', !E.medido && !E.sat);
      legenda.replaceChildren.apply(legenda, l);
      marcas();
    }
    function porModo(m) {
      modo = m;
      if (m !== 'sombra') toca(null);
      modosBox.replaceChildren(opcoes([['sombra', 'Sombras'], ['perda', 'Perda no ano'], ['lugar', 'Melhor lugar']], modo, porModo, 'O que mostrar no desenho'));
      tempo.hidden = m !== 'sombra'; fala.hidden = m === 'sombra';
      fala.textContent = m === 'perda' ? 'Cada módulo mostra quanto perde no ano por causa das sombras. Os mais escuros são os que mais perdem.' : 'Quanto mais claro o telhado, mais sol no ano. O bloco azul é onde o mesmo sistema gera mais.';
      if (cena) { pintura(); relogio(); }
    }

    let astro = null;
    function relogio() {
      const c = E.local, d = lim(Math.round(dia), 1, 365), ao = modo === 'sombra';
      if (!cena) return;
      iHora.value = hora; iDia.value = d; oHora.textContent = hm(hora); oDia.textContent = dataDe(d);
      datas.forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.d === d)); });
      const s = g3 ? g3.sol({ loc: c, dia: d, hora: hora, vivo: ao }) : M.sol(c, d, hora);
      astro = ao ? s : null;
      if (ao) {
        const q = M.nascerPor(c, d), k = s.alt > 0 && mods.length ? M.instante(mods, cena.sol, cena.fil, s).filter(function (x) { return x > 0.02; }).length : 0;
        agora.replaceChildren(h('span', h('b', dataDe(d) + ', ' + hm(hora)), h('br'), s.alt <= 0 ? 'Sol abaixo do horizonte (nasce ' + hm(q.nascer) + ', põe ' + hm(q.por) + ')'
          : ['Sol a ' + num(s.alt) + '° de altura', h('br'), k ? k + ' de ' + mods_(mods.length) + ' com sombra' : 'Nenhum módulo com sombra']));
      } else agora.replaceChildren(h('span', h('b', 'Ano inteiro'), h('br'), [c.cidade, c.uf].filter(Boolean).join('/') + ', 365 dias'));
      if (!g3) bussola();
    }
    /** O céu visto de cima, girando com a câmera: os trajetos do sol, a casa e os pontos cardeais (só números, nada digitado). */
    function bussola() {
      if (!cena) return;
      const c = E.local, giro = g3 ? g3.rumo() : 0, d = lim(Math.round(dia), 1, 365);
      const P = function (az, alt) { const a = az * RAD - giro, q = 40 * (90 - alt) / 90; return [(q * Math.sin(a)).toFixed(1), (-q * Math.cos(a)).toFixed(1)]; };
      const linha = function (k, cor, e) {
        const q = M.nascerPor(c, k), l = [];
        for (let i = 0; i <= 24; i++) { const s = M.sol(c, k, q.nascer + (q.por - q.nascer) * i / 24); l.push(P(s.az, Math.max(0, s.alt)).join()); }
        return '<polyline points="' + l.join(' ') + '" fill="none" stroke="' + cor + '" stroke-width="' + e + '"/>';
      };
      const sol = astro && astro.alt > 0 ? P(astro.az, astro.alt) : null;
      ceu.innerHTML = '<circle r="59" fill="rgba(15,31,77,.82)"/><circle r="40" fill="rgba(255,255,255,.10)" stroke="rgba(255,255,255,.45)"/>' +
        '<g transform="rotate(' + (E.tel.az - giro / RAD).toFixed(1) + ')"><rect x="-13" y="-11" width="26" height="22" fill="rgba(255,255,255,.22)" stroke="#fff"/><path d="M-13 0H13" stroke="#fff"/></g>' +
        linha(172, 'rgba(255,255,255,.6)', 1) + linha(355, 'rgba(255,255,255,.6)', 1) + (astro ? linha(d, '#F6A81C', 2) : '') +
        (sol ? '<circle cx="' + sol[0] + '" cy="' + sol[1] + '" r="6" fill="#FFD23F" stroke="#0F1F4D" stroke-width="1.5"/>' : '') +
        [['N', 0], ['L', 90], ['S', 180], ['O', 270]].map(function (x) { const q = P(x[1], -26); return '<text x="' + q[0] + '" y="' + q[1] + '" fill="' + (x[0] === 'N' ? '#F6A81C' : '#fff') + '">' + x[0] + '</text>'; }).join('');
    }

    /** Animação do dia ou do ano. */
    function toca(q) {
      tocando = tocando === q ? null : q;
      tDia.textContent = tocando === 'dia' ? '❚❚' : '▶'; tAno.textContent = tocando === 'ano' ? '❚❚' : '▶';
      if (!tocando) { dia = lim(Math.round(dia), 1, 365); return; }
      const eu = tocando;
      let t0 = performance.now();
      const passo = function (t) {
        if (tocando !== eu || !vivo()) return;
        const dt = lim((t - t0) / 1000, 0, 0.1); t0 = t;
        if (eu === 'dia') { const s = M.nascerPor(E.local, lim(Math.round(dia), 1, 365)); hora += dt * 1.5; if (hora > s.por + 0.2 || hora < s.nascer - 0.3) hora = s.nascer - 0.1; }
        else { dia += dt * 40; if (dia >= 365.5) dia = 1; }
        relogio(); requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    }

    /* ------------------------------------------------------------ toque no desenho: escolher, arrastar, pôr e tirar módulos */

    const dedos = new Set();
    let toque = null, arr = null, quadroArr = 0, abriu = false;
    const acha = function (i) { return E.obs.find(function (o) { return o.id === i; }); };
    function desce(ev) {
      if (!g3 || ev.target !== tela3) return;
      dedos.add(ev.pointerId);
      if (dedos.size > 1) { arr = null; toque = null; g3.girar(true); return; }
      toque = { x: ev.clientX, y: ev.clientY, t: performance.now() };
      if (editando) return;
      const a = g3.alvo(ev), o = a.obs && acha(a.obs);
      if (!o || o.sat || !(ev.pointerType === 'mouse' || a.obs === sel)) return;     // no toque, primeiro escolhe; depois arrasta. O vizinho do satélite não sai do lugar
      g3.girar(false);
      const t = M.noTerreno(cena.T, o.u, o.v), y = T.noTelhado(o.tipo) ? M.alturaEm(cena.T, cena.ag, t.x, t.z) : 0, q = g3.noPlano(ev, y);
      arr = { o: o, y: y, dx: q ? t.x - q.x : 0, dz: q ? t.z - q.z : 0, foi: false };
      try { tela3.setPointerCapture(ev.pointerId); } catch (e) { /* sem captura */ }
    }
    function move(ev) {
      if (!arr || !toque) return;
      if (!arr.foi) { if (Math.hypot(ev.clientX - toque.x, ev.clientY - toque.y) < 5) return; guardar(); arr.foi = true; sel = arr.o.id; }
      const q = g3.noPlano(ev, arr.y);
      if (!q || quadroArr) return;
      quadroArr = requestAnimationFrame(function () {
        quadroArr = 0;
        if (!arr || !vivo()) return;
        const a = M.naCasa(cena.T, q.x + arr.dx, q.z + arr.dz);
        arr.o.u = Math.round(a.u * 20) / 20; arr.o.v = Math.round(a.v * 20) / 20; T.dentro(arr.o, E.tel);
        mudou({ casa: false, painel: false, leve: true });
      });
    }
    function solta(ev) {
      dedos.delete(ev.pointerId);
      const a = arr, t = toque;
      arr = null; toque = null;
      if (g3) g3.girar(true);
      if (a && a.foi) { mudou({ casa: false }); return; }
      if (!t || !g3 || ev.type !== 'pointerup' || ev.target !== tela3 || Math.hypot(ev.clientX - t.x, ev.clientY - t.y) > 7 || performance.now() - t.t > 500) return;
      const q = g3.alvo(ev, editando);
      if (editando) { if (q.pos != null) alternar(q.pos); return; }
      escolher(q.obs || null); abriu = ev.pointerType !== 'mouse' && !!q.obs;
    }
    /** O quadro abre no soltar do dedo, e o navegador ainda entrega o clique a quem estiver ali: sem isto, o toque apertaria um botão dele. */
    function semClique(ev) { if (abriu && ev.cancelable) ev.preventDefault(); abriu = false; }
    function alternar(i) {
      const s = new Set(ids);
      if (s.has(i)) s.delete(i); else if (s.size < T.MAX) s.add(i); else { UI.toast('O estudo vai até ' + T.MAX + ' módulos.', 'erro'); return; }
      trocar(function () { E.arr = 'mao'; E.chaves = Array.from(s).map(function (k) { return T.chave(cena.pos[k]); }); n = s.size; }, { casa: false });
    }
    function escolher(q) {
      if (!q && !sel) return;                          // toque no vazio, com nada escolhido
      sel = q;
      if (q && editando) editar(false, true);
      if (g3) g3.obstaculos(cena, E.obs, sel);
      if (q) aba = 'obst';
      mostrarEditor(); if (aba === 'obst') painel();
    }
    function editar(v, calado) {
      editando = v; bEditar.setAttribute('aria-pressed', String(v)); bEditar.textContent = v ? 'Pronto' : 'Editar';
      if (v && modo === 'lugar') porModo('sombra');
      if (v && sel) { sel = null; if (g3) g3.obstaculos(cena, E.obs, null); }
      marcas(); if (!calado) { mostrarEditor(); if (aba === 'modulos' || aba === 'obst') painel(); }
    }
    /** Quadro sobre o desenho: as medidas do obstáculo escolhido ou a instrução de pôr e tirar módulos. */
    function mostrarEditor() { montarEditor(); if (g3 && !arr) g3.margem(editor.hidden ? 0 : editor.offsetHeight); }   // arrastando, a cena não pula
    function montarEditor() {
      const o = acha(sel);
      editor.hidden = !o && !editando; legenda.style.display = bSat.style.display = editor.hidden ? '' : 'none'; bEditar.style.display = o ? 'none' : '';      // o quadro ocupa o lugar deles
      if (editando) { editor.replaceChildren(h('div.topo', h('b', 'Toque no telhado para pôr ou tirar módulos'), h('span', mods_(ids.length)))); return; }
      if (!o) return;
      const mais = function (m, s) {
        return h('button', { type: 'button', 'aria-label': (s > 0 ? 'Aumentar ' : 'Diminuir ') + m[1].toLowerCase(), onclick: function () { trocar(function () { o[m[0]] = Math.round(lim(o[m[0]] + s * m[4], m[2], m[3]) * 100) / 100; }, { casa: false }); } }, s > 0 ? '+' : '−');
      };
      editor.replaceChildren(h('div.topo', h('b', T.nome(o)), h('button.sai', { type: 'button', onclick: function () { tirar(o); } }, 'Retirar'), h('button', { type: 'button', onclick: function () { escolher(null); } }, 'Pronto')),
        h('div.linha', T.MEDIDAS[o.tipo].slice(0, o.sat ? 1 : 2).map(function (m) { return h('div', mais(m, -1), h('span', m[1], h('b', U.fmtSmart(o[m[0]], 2) + ' m')), mais(m, 1)); })), o.sat ? h('div.t3d-pisos', { role: 'group', 'aria-label': 'Altura pelo número de pavimentos' }, [[1, 'Térreo'], [2, '2 pisos'], [3, '3 pisos'], [4, '4 pisos']].map(function (x) {
          const a = x[0] === 1 ? terreo() : 3 * x[0] + 0.5;
          return h('button', { type: 'button', 'aria-pressed': String(Math.abs(o.alt - a) < 0.01), onclick: function () { trocar(function () { o.alt = a; if (E.sat) E.sat.vistos = true; }, { casa: false }); } }, x[1]);
        })) : null, h('small', o.sat ? 'Informe a altura do vizinho.' + (E.tel.beiral > 0 ? ' Até a altura do seu beiral, ele não faz sombra.' : '') : 'Arraste no desenho para mudar de lugar.'));
    }
    function tirar(o) { sel = null; trocar(function () { E.obs = E.obs.filter(function (x) { return x !== o; }); }, { casa: false }); }

    /* ------------------------------------------------------------ painel de medidas */

    let serie = 0;
    const notaQtd = h('p.t3d-peq');
    /** Medida com número e régua. o: {r (rótulo), v, a, b (limites), s (passo), u (unidade), m (fim da régua), extra(v), casa, muda(v)}. */
    function campo(o) {
      const fid = 't3d-' + (++serie), mostra = function (v) { return U.fmtSmart(v, 2); };
      let v = o.v;
      const txt = h('input', { id: fid, type: 'text', inputmode: 'decimal', autocomplete: 'off' }), ex = o.extra ? h('span.t3d-extra', o.extra(v)) : null;
      const r = h('input', { type: 'range', min: o.a, max: Math.min(o.b, Math.max(o.m || o.b, Math.ceil(v * 1.25))), step: o.s, value: v, 'aria-label': o.r });
      const poe = function (x, leve) { v = x; if (ex) ex.textContent = o.extra(v); aplicar(function () { o.muda(v); }, o.casa, leve); };
      txt.value = mostra(v);
      r.addEventListener('input', function () { const x = +r.value; txt.value = mostra(x); poe(x, true); });
      r.addEventListener('change', function () { poe(+r.value, false); });
      txt.addEventListener('change', function () {
        const x = U.num(txt.value);
        if (!isFinite(x)) { txt.value = mostra(v); return; }
        const q = lim(x, o.a, o.b);
        if (q > +r.max) r.max = Math.min(o.b, Math.ceil(q * 1.25));
        r.value = q; txt.value = mostra(q);
        if (q !== x) UI.toast(o.r + ': de ' + mostra(o.a) + ' a ' + mostra(o.b) + ' ' + (o.u || '') + '.', 'erro');
        if (q !== v) poe(q, false);
      });
      return h('div.t3d-campo', h('label', { for: fid }, o.r), ex, h('div.grupo-input', txt, h('span.sufixo', o.u || 'm')), r);
    }
    /** Posição do obstáculo em relação ao meio da casa: distância, lado e régua (para a direita, vai para a direita de quem olha a frente). */
    function posicao(o, k) {
      const fid = 't3d-' + (++serie), lado = k === 'u', no = T.noTelhado(o.tipo), t = E.tel, meio = lado ? (t.tipo === 'quatro' ? Math.max(t.comp, t.larg) : t.comp) / 2 : t.larg / 2, lm = no ? meio : T.LONGE;
      const txt = h('input', { id: fid, type: 'text', inputmode: 'decimal', autocomplete: 'off' });
      const qual = h('select', { 'aria-label': lado ? 'Lado' : 'Frente ou fundo' }, (lado ? [[1, 'à esquerda'], [-1, 'à direita']] : [[1, 'à frente'], [-1, 'atrás']]).map(function (x) { return h('option', { value: x[0] }, x[1]); }));
      const r = h('input', { type: 'range', min: -Math.min(lm, Math.max(24, meio + 10, Math.abs(o[k]) * 1.25)), max: Math.min(lm, Math.max(24, meio + 10, Math.abs(o[k]) * 1.25)), step: 0.1, 'aria-label': lado ? 'Posição para o lado' : 'Posição para a frente' });
      const mostra = function () { txt.value = U.fmtSmart(Math.abs(o[k]), 2); qual.value = o[k] < 0 ? '-1' : '1'; r.value = lado ? -o[k] : o[k]; };
      const poe = function (x, leve) { aplicar(function () { o[k] = Math.round(x * 100) / 100; T.dentro(o, E.tel); }, false, leve); mostra(); };
      r.addEventListener('input', function () { poe(lado ? -r.value : +r.value, true); });
      r.addEventListener('change', function () { poe(lado ? -r.value : +r.value, false); });
      txt.addEventListener('change', function () { const x = U.num(txt.value); if (isFinite(x)) poe(lim(Math.abs(x), 0, lm) * qual.value, false); else mostra(); });
      qual.addEventListener('change', function () { poe(Math.abs(o[k]) * qual.value, false); });
      mostra();
      return h('div.t3d-campo.pos', h('label', { for: fid }, lado ? 'Distância do meio da casa para o lado' : 'Distância do meio da casa para a frente ou o fundo'), h('div.t3d-pos', h('div.grupo-input', txt, h('span.sufixo', 'm')), qual), r);
    }
    const rot = function (t) { return h('span.t3d-rot', t); };

    function painel() {
      const t = E.tel, tl = [], L = T.LIMITES, sup = M.emSuporte(t);
      const med = function (k, r, s, m, ex) { return campo({ r: r, v: t[k], a: L[k][0], b: L[k][1], s: s, m: m, extra: ex, u: k === 'az' || k === 'inc' ? '°' : 'm', muda: function (v) { if (k === 'az' && E.sat) App.Satelite.virar(t, E.obs, v); else t[k] = v; if (k === 'comp' || k === 'larg') E.medido = true; if (k === 'beiral' && E.sat && !E.sat.vistos) E.obs.forEach(function (o) { if (o.sat) o.alt = terreo(); }); if (k !== 'az' && k !== 'inc') E.obs.forEach(function (o) { T.dentro(o, t); }); } }); };
      abasBox.replaceChildren.apply(abasBox, [['telhado', 'Telhado'], ['modulos', 'Módulos'], ['obst', 'Obstáculos'], ['local', 'Local']].map(function (x) {
        return h('button', { type: 'button', role: 'tab', 'aria-selected': String(aba === x[0]), onclick: function () { aba = x[0]; painel(); } }, x[1]);
      }));
      if (aba === 'telhado') {
        tl.push(E.sat && E.sat.contorno ? h('div.t3d-satbox', h('p', h('b', 'Casa escolhida no satélite. '), 'Comprimento, largura e direção vieram do contorno.'), h('div.acoes', botao('Girar a cumeeira', cumeeira, '.pequeno'), botao('Escolher outra casa', satelite, '.pequeno')))
          : h('div.t3d-satbox', botao(E.sat ? 'Escolher outra casa' : 'Pegar do satélite', satelite, E.sat ? '.pequeno' : '.primario'), h('p', E.sat ? 'Este ponto não tem contorno: digite as medidas e compare com a foto.' : 'Toque na casa, e o comprimento, a largura e a direção entram sozinhos.')));
        tl.push(rot('Tipo'), opcoes(T.TIPOS, t.tipo, function (v) {
          trocar(function () {
            const era = t.tipo; t.tipo = v;
            if (v === 'laje' && !(t.platibanda > 0)) t.platibanda = 0.6;
            if (v === 'solo') t.beiral = 0; else if (era === 'solo') t.beiral = 3;
            E.obs.forEach(function (o) { T.dentro(o, t); });
          });
        }, 'Tipo de telhado'));
        tl.push(med('az', sup ? 'Para onde os módulos olham' : 'Para onde a água principal olha', 5, 359, function (v) { return M.rumo(v); }));
        if (sup) {
          const m = E.mont;
          tl.push(campo({ r: 'Inclinação dos suportes', v: m.incLaje, a: L.incLaje[0], b: L.incLaje[1], s: 1, u: '°', casa: false, muda: function (v) { m.incLaje = v; } }));
          tl.push(campo({ r: 'Distância entre as fileiras', v: m.passo, a: 0, b: L.passo[1], s: 0.1, m: 8, casa: false, extra: function (v) { return v ? 'de frente a frente' : 'automática'; }, muda: function (v) { m.passo = v; } }));
          if (t.tipo === 'laje') tl.push(med('platibanda', 'Altura da mureta (platibanda)', 0.1, 2));
        } else tl.push(med('inc', 'Inclinação do telhado', 1, 45, function (v) { return num(100 * Math.tan(v * RAD)) + '%'; }));
        const de = { solo: ' da área', laje: ' da laje' }[t.tipo] || ', com os beirais';
        tl.push(med('comp', 'Comprimento' + de, 0.1, 30), med('larg', 'Largura' + de, 0.1, 24));
        if (t.tipo !== 'solo') tl.push(med('beiral', t.tipo === 'laje' ? 'Altura da laje' : 'Altura do beiral', 0.1, 10));
      } else if (aba === 'modulos') {
        const q = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Quantidade de módulos' }), cab = Math.min(T.MAX, cena.pos.length);
        const poe = function (v) { v = lim(Math.round(v), 1, Math.max(1, cab)); trocar(function () { if (E.arr === 'mao') E.chaves = T.ajustar(cena, ids, v).map(function (i) { return T.chave(cena.pos[i]); }); n = v; }, { casa: false }); };
        q.value = ids.length;
        q.addEventListener('change', function () { const v = U.num(q.value); if (v > cab) UI.toast('Cabem ' + mods_(cab) + ' neste telhado.', 'erro'); if (v > 0) poe(v); else q.value = ids.length; });
        tl.push(rot('Quantidade'), h('div.t3d-passo', h('button', { type: 'button', 'aria-label': 'Menos um módulo', onclick: function () { poe(ids.length - 1); } }, '−'), q, h('button', { type: 'button', 'aria-label': 'Mais um módulo', onclick: function () { poe(ids.length + 1); } }, '+')),
          notaQtd);
        tl.push(rot('Lugar no telhado'), opcoes([['bloco', 'No meio'], ['melhor', 'Melhor lugar']].concat(E.arr === 'mao' ? [['mao', 'Escolhido']] : []), E.arr, porLugar, 'Lugar no telhado'),
          botao(editando ? 'Terminar a escolha' : 'Escolher no desenho', function () { editar(!editando); palco.scrollIntoView({ block: 'nearest' }); }, '.pequeno'));
        tl.push(rot('Montagem'), opcoes([[false, 'Em pé'], [true, 'Deitado']], E.mont.paisagem, function (v) { trocar(function () { E.mont.paisagem = v; if (E.arr === 'mao') E.arr = 'bloco'; }, { casa: false }); }, 'Montagem'));
        tl.push(h('dl.t3d-ficha', h('dt', 'Módulo'), h('dd', C.nomeEquip(base.modulo) + ', ' + U.fmt(mod.comp, 2) + ' × ' + U.fmt(mod.larg, 2) + ' m'), h('dt', 'Inversor'), h('dd', micro ? 'Microinversor' : base.hibridoAtivo ? 'Híbrido, em string' : 'String')),
          h('p.t3d-peq', (mod.estimado ? 'O cadastro do módulo não tem o comprimento e a largura: usei as medidas comuns de ' + num(mod.wp) + ' W. ' : '') + 'O módulo e o inversor são os da proposta.'));
      } else if (aba === 'obst') {
        const o = acha(sel);
        tl.push(rot('Incluir'), h('div.t3d-mais', Object.keys(T.NOMES).map(function (k) {
          return h('button', { type: 'button', onclick: function () { trocar(function () { const x = T.dentro(T.novoObstaculo(k, E.tel), E.tel); E.obs.push(x); sel = x.id; editar(false, true); }, { casa: false }); } }, '+ ' + T.NOMES[k]);
        })));
        if (o) {
          tl.push(h('h4', T.nome(o)));
          T.MEDIDAS[o.tipo].forEach(function (m) { tl.push(campo({ r: m[1], v: o[m[0]], a: m[2], b: m[3], s: m[4], m: Math.min(m[3], { alt: 20, copa: 12, larg: 30, prof: 30 }[m[0]] || m[3]), casa: false, muda: function (v) { o[m[0]] = v; } })); });
          tl.push(posicao(o, 'u'), posicao(o, 'v'), h('div.acoes', botao('Retirar', function () { tirar(o); }, '.pequeno.perigo'), botao('Pronto', function () { escolher(null); }, '.pequeno')));
        } else if (E.obs.length) {
          tl.push(h('ul.t3d-lista', E.obs.slice().sort(function (a, b) { return !!a.sat - !!b.sat || b.alt - a.alt; }).map(function (x) { const d = T.lado(x, E.tel); return h('li', h('button', { type: 'button', onclick: function () { escolher(x.id); } }, h('span', T.nome(x) + (d ? ' ' + d : '')), h('b', U.fmtSmart(x.alt, 1) + ' m'))); })));
        } else tl.push(h('p.t3d-peq', 'Inclua o que faz sombra no telhado: árvores, prédio ao lado, caixa-d\'água, chaminé e poste. Sem isso, a perda sai menor que a real.'));
      } else tl.push.apply(tl, painelLocal());
      painelBox.replaceChildren.apply(painelBox, tl);
      bDesfazer.disabled = !pilha.length;
    }

    function painelLocal() {
      const c = E.local, d = function (k) { const q = M.nascerPor(c, k); return hm(q.nascer) + ' às ' + hm(q.por); }, nasa = c.fonte === 'nasa';
      const anual = soma(plano === 'horizontal' ? refs.horizontal : refs.ref) / 365, dif = anual > 0 ? base.hsp / anual - 1 : 0;
      const txt = h('input', { type: 'text', placeholder: 'Link do Google Maps ou latitude, longitude', 'aria-label': 'Localização da obra' });
      const usa = function () { const q = App.Coordenadas.lerLatLon(txt.value); if (!q) { UI.toast('Não entendi essa localização. Cole o link do Google Maps ou digite latitude e longitude.', 'erro'); return; } mudarLocal({ lat: q.lat, lon: q.lon, origem: 'digitada' }); };
      txt.addEventListener('keydown', function (e) { if (e.key === 'Enter') usa(); });
      const origem = { cep: 'do CEP do cliente', cidade: 'centro da cidade', estado: 'capital do estado (aproximada)', digitada: 'informada', gps: 'do GPS', satelite: 'da foto de satélite' }[c.origem] || '';
      return [
        c.aviso ? h('p.nota.aviso', c.aviso) : null,
        h('dl.t3d-ficha', h('dt', 'Cidade'), h('dd', [c.cidade, c.uf].filter(Boolean).join('/')), h('dt', 'Latitude e longitude'), h('dd', U.fmt(c.lat, 3) + '; ' + U.fmt(c.lon, 3) + (origem ? ' (' + origem + ')' : '')),
          h('dt', 'Sol no plano horizontal'), h('dd', U.fmt(soma(refs.horizontal) / 365, 2) + ' kWh/m² por dia'), h('dt', 'HSP da proposta'), h('dd', U.fmt(base.hsp, 2) + (nasa ? '; NASA no mesmo plano: ' + U.fmt(anual, 2) : '')),
          h('dt', 'Sol em 21 de junho'), h('dd', d(172)), h('dt', 'Sol em 21 de dezembro'), h('dd', d(355))),
        nasa && Math.abs(dif) > 0.12 ? h('p.nota.aviso', 'O HSP da proposta está ' + pct(Math.abs(dif), 0) + (dif > 0 ? ' acima' : ' abaixo') + ' do que a NASA mede neste ponto. Confira a localidade no cadastro.') : null,
        rot('Mudar o ponto da obra'), h('div.t3d-ponto', txt, botao('Usar', usa)),
        h('div.acoes', botao('Escolher na foto', satelite, '.pequeno'), botao('Usar o GPS deste aparelho', async function (ev) {
          const b = ev.currentTarget; b.disabled = true;
          try { const q = await App.Coordenadas.posicaoAtual(); if (vivo()) await mudarLocal({ lat: q.lat, lon: q.lon, origem: 'gps' }); } catch (e) { UI.toast(e.message, 'erro'); }
          b.disabled = false;
        }, '.pequeno'), nasa ? null : botao('Buscar de novo na NASA', function () { mudarLocal({ lat: c.lat, lon: c.lon, origem: c.origem }); }, '.pequeno')),
        h('p.t3d-peq', 'O sol é a média mensal de 2001 a 2025 da NASA neste ponto. Só a coordenada arredondada é enviada.')
      ].filter(Boolean);
    }
    const localizar = function (ponto) { return T.localizar({ ponto: ponto || null, cidade: loc ? loc.cidade : base.cidade, uf: loc ? loc.uf : '', cliente: cli, base: { hsp: base.hsp, fatores: base.fatores, plano: plano } }); };
    const metros = function (a, b) { return Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * RAD)) * 111195; };
    async function mudarLocal(ponto) {
      const l = await localizar(ponto), outra = E.sat && metros(E.sat, l) > 100;      // a casa escolhida no satélite era de outro lugar
      if (!vivo()) return;
      trocar(function () {
        E.local = l; refs = M.referencia(l);
        if (outra) { E.sat = null; E.obs = E.obs.filter(function (o) { return !o.sat; }); if (E.medido === 'satelite') E.medido = false; }
      });
      UI.toast(l.aviso || 'Sol do novo ponto aplicado.' + (outra ? ' Escolha a casa deste lugar no satélite.' : ''), l.aviso ? 'info' : 'ok');
    }
    function porLugar(v) {
      if (v === 'mao') return;
      trocar(function () { n = Math.max(1, E.arr === 'mao' ? ids.length : n); E.chaves = v === 'melhor' && partes[1] ? partes[1].melhor.map(function (i) { return T.chave(cena.pos[i]); }) : null; E.arr = v; }, { casa: false });
    }

    /* ------------------------------------------------------------ números, dica e gráficos */

    function numeros() {
      if (!K) { [nPerda, nAno, nMes].forEach(function (x) { x.textContent = '—'; }); [nPerdaSub, nAnoSub, nMesSub].forEach(function (x) { x.textContent = ''; }); barraTxt.textContent = 'Nenhum módulo no telhado'; bUsar.disabled = true; return; }
      const g = escala() * K.pr, ele = K.perda - K.perdaLuz;
      nPerda.textContent = pct(K.perda);
      nPerdaSub.textContent = K.perda < 0.0005 ? 'nenhuma sombra nos módulos' : pct(K.perdaLuz) + ' da luz' + (ele > 0.0005 ? ', mais ' + pct(ele) + (micro ? ' do desvio nos diodos do módulo' : ' porque um módulo sombreado segura a string') : '');
      nAno.textContent = num(g) + ' kWh'; nAnoSub.textContent = U.fmt(kwp(), 2) + ' kWp, ' + num(g / kwp()) + ' kWh por kWp';
      nMes.textContent = num(g / 12) + ' kWh'; nMesSub.textContent = mods_(ids.length) + ' de ' + num(mod.wp) + ' W';
      barraTxt.replaceChildren(h('b', num(g / 12) + ' kWh por mês'), h('small', pct(K.perda) + ' de perda por sombra'));
      if (!depois) { bUsar.disabled = false; bUsar.textContent = 'Usar na proposta'; }
    }

    function dica() {
      const l = [], peq = function (t) { return h('p.t3d-peq', t); };
      const falta = function (t, d, a, f, b, g) {
        return h('div', h('p', h('b', t), d), h('div.acoes', botao(a, function () { aba = f; painel(); abasBox.scrollIntoView({ block: 'start' }); }, '.pequeno'), botao(b, function () { trocar(g, { casa: false }); }, '.pequeno')));
      };
      const baixos = E.obs.filter(function (x) { return x.sat; }).length;
      const f = [!E.medido ? h('div', h('p', h('b', 'Medidas de exemplo. '), E.sat ? 'Digite o comprimento e a largura do telhado.' : 'Pegue da foto de satélite ou digite o comprimento e a largura do telhado.'), h('div.acoes', E.sat ? null : botao('Pegar do satélite', satelite, '.primario.pequeno'),
          botao('Digitar', function () { aba = 'telhado'; painel(); abasBox.scrollIntoView({ block: 'start' }); }, '.pequeno'), botao('São estas mesmo', function () { trocar(function () { E.medido = true; }, { casa: false }); }, '.pequeno'))) : null,
        E.sat && baixos && !E.sat.vistos ? falta('Vizinhos sem altura. ', (baixos === 1 ? 'O vizinho entrou como casa térrea' : 'Os ' + baixos + ' vizinhos entraram como casas térreas') + (E.tel.beiral > 0 ? ', sem fazer sombra no telhado' : '') + '. Toque nos mais altos, no desenho, e informe os pisos.', 'Ver a lista', 'obst', baixos === 1 ? 'É baixo' : 'São todos baixos', function () { E.sat.vistos = true; }) : null,
        !E.obs.length && !E.semObst ? falta('Nenhum obstáculo. ', 'Inclua árvores, prédios, caixa-d\'água e postes que fazem sombra.', 'Incluir', 'obst', 'Não há nenhum', function () { E.semObst = true; }) : null].filter(Boolean);
      if (f.length) l.push(h('div.nota.aviso', f));
      if (E.medido === 'satelite') l.push(h('div.nota', h('div', h('p', 'Medidas tiradas do satélite: confira na visita.'), h('div.acoes', botao('Já conferi', function () { trocar(function () { E.medido = true; }, { casa: false }); }, '.pequeno')))));
      if (!ids.length) l.push(h('h3', 'Nenhum módulo no telhado'), peq(cena.pos.length ? 'Toque em Editar no desenho para colocar.' : 'Nenhum módulo cabe nestas medidas.'));
      else if (!partes[1]) l.push(h('h3', 'Procurando o melhor lugar…'));
      else {
        const a = escala() * K.pr, b = escala() * K.prSemSombra * K.outra;
        if (cena.pos.length > M.MAXPOS) l.push(h('h3', 'Telhado grande demais para a busca'), peq('O melhor lugar é procurado em telhados de até ' + num(M.MAXPOS) + ' posições. Escolha os lugares no desenho.'));
        else if (E.arr === 'melhor') l.push(h('h3', 'Módulos no melhor lugar'), h('p', a > b * 1.002 ? '+ ' + num(a - b) + ' kWh por ano em relação ao bloco no meio do telhado, que perderia ' + pct(K.perdaOutra) + ' com a sombra.' : 'O bloco no meio do telhado renderia o mesmo.'),
          h('div.acoes', botao('Voltar ao meio do telhado', function () { porLugar('bloco'); }, '.pequeno')));
        else if (b > a * 1.01) l.push(h('h3', K.perdaOutra < K.perda ? 'Em outro lugar do telhado, a perda cai para ' + pct(K.perdaOutra) : 'Há um lugar melhor no telhado'), h('p', '+ ' + num(b - a) + ' kWh por ano com o mesmo equipamento.'),
          h('div.acoes', botao('Usar o melhor lugar', function () { porLugar('melhor'); }, '.primario.pequeno'), botao('Ver no telhado', function () { porModo('lugar'); palco.scrollIntoView({ block: 'nearest' }); }, '.pequeno')));
        else l.push(h('h3', 'Os módulos já estão no melhor lugar'), peq('Mudar a posição renderia menos de 1% a mais.'));
        if (!micro && K.perda - K.perdaOutroInversor > 0.01) l.push(peq('Com microinversor, nos lugares atuais, a perda seria de ' + pct(K.perdaOutroInversor) + '.'));
      }
      if (E.arr !== 'mao' && n > cena.pos.length && cena.pos.length) l.push(peq('Cabem só ' + mods_(cena.pos.length) + ' neste telhado.'));
      dicaBox.replaceChildren.apply(dicaBox, l);
    }

    function graficos() {
      if (!K) { [degraus, meses, grade].forEach(function (x) { x.replaceChildren(); }); [leituraMes, leituraHora, textoPR].forEach(function (x) { x.textContent = ''; }); tabela.replaceChildren(); escalaHora.replaceChildren(); return; }
      const e = escala(), v = [['Na proposta, sem o 3D', e * K.prBase, '', '.cinza'], ['No telhado, sem sombra', e * K.prSemSombra * K.livre, K.prSemSombra * K.livre / K.prBase - 1, '.cinza'], ['Com as sombras', e * K.pr, -K.perda, '']];
      const topo = Math.max.apply(null, v.map(function (x) { return x[1]; }).concat(1));
      degraus.replaceChildren.apply(degraus, v.map(function (x) {
        return h('div' + x[3], h('span', x[0], x[2] === '' || Math.abs(x[2]) < 0.0005 ? null : h('small', ' (' + (x[2] > 0 ? '+' : '−') + pct(Math.abs(x[2])) + ')')), h('b', num(x[1]) + ' kWh'), h('i', { style: 'width:' + (100 * x[1] / topo).toFixed(1) + '%' }));
      }));
      const pr = 'O PR de ' + U.fmtSmart(100 * K.prBase, 1) + '% da proposta ';
      textoPR.textContent = K.sombraPR > 0 ? pr + 'já contava ' + U.fmtSmart(100 * K.sombraPR, 1) + '% de sombra. Com o estudo, esse desconto sai e entram a inclinação, a orientação e a sombra deste telhado.'
        : pr + 'continua. Com o estudo, entram sobre ele a inclinação, a orientação e a sombra deste telhado.';
      // mês a mês
      const w = base.fatores, ms = MES.map(function (_, i) { const k = e / 12 * K.prSemSombra * w[i]; return { l: k * K.livres[i], g: k * K.meses[i] }; }), mt = Math.max.apply(null, ms.map(function (m) { return m.l; }).concat(1));
      if (mesSel == null) { mesSel = 0; ms.forEach(function (m, i) { if (m.l - m.g > ms[mesSel].l - ms[mesSel].g) mesSel = i; }); }
      meses.replaceChildren.apply(meses, ms.map(function (m, i) {
        return h('button', { type: 'button', 'aria-pressed': String(i === mesSel), 'aria-label': MESN[i] + ': ' + num(m.g) + ' kWh, perda de ' + num(m.l - m.g) + ' kWh', onclick: function () { mesSel = i; graficos(); } },
          h('i.p', { style: 'height:' + (100 * Math.max(0, m.l - m.g) / mt).toFixed(1) + '%' }), h('i.g', { style: 'height:' + (98 * m.g / mt).toFixed(1) + '%' }));
      }));
      const s = ms[mesSel];
      leituraMes.replaceChildren(h('b', MESN[mesSel] + ': '), 'gera ' + num(s.g) + ' kWh; a sombra tira ' + num(s.l - s.g) + ' kWh (' + pct(s.l ? 1 - s.g / s.l : 0, 0) + ').');
      tabela.replaceChildren(h('thead', h('tr', ['Mês', 'Sem sombra (kWh)', 'Com sombra (kWh)', 'Perda'].map(function (x) { return h('th', x); }))),
        h('tbody', ms.map(function (m, i) { return h('tr', h('td', MESN[i]), h('td', num(m.l)), h('td', num(m.g)), h('td', pct(m.l ? 1 - m.g / m.l : 0))); })));
      // mês × hora
      if (K.perda < 0.0005) { grade.replaceChildren(); escalaHora.replaceChildren(); leituraHora.textContent = 'Nenhuma sombra nos módulos ao longo do ano.'; return; }
      const q = micro ? 2 : 1, val = function (m, x) { const i = (m * 24 + x) * 3; return R.mh[i] > R.total.livre * 0.0004 ? Math.max(0, 1 - R.mh[i + q] / R.mh[i]) : null; };
      let mx = 0.2, pior = null, pe = -1;
      for (let m = 0; m < 12; m++) for (let x = 4; x < 21; x++) { const y = val(m, x); if (y == null) continue; mx = Math.max(mx, y); const z = R.mh[(m * 24 + x) * 3] * y; if (z > pe) { pe = z; pior = [m, x]; } }
      if (!celSel || val(celSel[0], celSel[1]) == null) celSel = pior;
      const cel = [h('span')].concat(MES.map(function (m) { return h('span', m[0].toUpperCase()); }));
      for (let x = 4; x < 21; x++) {
        const l = MES.map(function (_, m) { return val(m, x); });
        if (l.every(function (y) { return y == null; })) continue;
        cel.push(h('span.h', x + 'h'));
        l.forEach(function (y, m) {
          cel.push(y == null ? h('span.vazio', { 'aria-hidden': 'true' }) : h('button', { type: 'button', style: 'background:' + X.css(X.rampa(TOM, y / mx)), 'aria-pressed': String(!!celSel && celSel[0] === m && celSel[1] === x),
            'aria-label': MESN[m] + ', ' + x + 'h: ' + pct(y, 0), onclick: function () { celSel = [m, x]; graficos(); } }));
        });
      }
      grade.replaceChildren.apply(grade, cel);
      escalaHora.replaceChildren('0%', h('i', { style: 'background:' + X.faixa(TOM) }), pct(mx, 0) + ' de perda');
      if (celSel) leituraHora.replaceChildren(h('b', MESN[celSel[0]] + ', das ' + celSel[1] + 'h às ' + (celSel[1] + 1) + 'h: '), 'a sombra tira ' + pct(val(celSel[0], celSel[1]), 0) + ' da geração.');
      else leituraHora.textContent = '';
    }
    const TOM = [[255, 241, 216], [240, 150, 70], [162, 58, 8]];

    function culpados() {
      if (!K) { culpadosBox.replaceChildren(); return; }
      if (!partes[1]) { culpadosBox.replaceChildren(h('li.t3d-peq', 'Calculando…')); return; }
      const c = T.culpados({ res: res, obs: E.obs }, micro), g = escala() * K.pr, topo = Math.max.apply(null, c.obst.map(function (x) { return x.frac; }).concat(c.proprio, 1e-6));
      const linha = function (q, nome, f) {
        return h('li', h('button', { type: 'button', disabled: !q, onclick: function () { escolher(q); palco.scrollIntoView({ block: 'nearest' }); } }, h('span', nome), h('b', f * g < 1 ? 'sem efeito' : num(f * g) + ' kWh por ano'),
          h('span.trilho', h('i', { style: 'width:' + lim(100 * f / topo, 0, 100).toFixed(1) + '%' }))));
      };
      const sem = c.obst.filter(function (x) { return acha(x.id).sat && x.frac * g < 1; });      // vizinhos sem efeito: uma linha só
      const l = c.obst.filter(function (x) { return sem.indexOf(x) < 0; }).map(function (x) { const o = acha(x.id), d = T.lado(o, E.tel); return linha(x.id, T.nome(o) + (d ? ' ' + d : ''), x.frac); });
      if (sem.length) l.push(h('li.t3d-peq', { style: 'padding:9px 2px' }, sem.length === 1 ? '1 vizinho não faz sombra no telhado.' : sem.length + ' vizinhos não fazem sombra no telhado.'));
      if (c.proprio > 0.003) l.push(linha(null, M.emSuporte(E.tel) ? (E.tel.tipo === 'laje' && E.tel.platibanda > 0 ? 'Mureta e fileiras de módulos' : 'Fileiras de módulos') : 'O próprio telhado', c.proprio));
      culpadosBox.replaceChildren.apply(culpadosBox, l.length ? l : [h('li.t3d-peq', 'Nenhum obstáculo. Inclua em Obstáculos.')]);
    }

    metodo.append.apply(metodo, [
      ['Sol: ', 'a posição do sol neste ponto, nos 365 dias do ano, a cada 30 minutos.'],
      ['Irradiação: ', 'média mensal de 25 anos (2001 a 2025) da NASA para a coordenada da obra.'],
      ['Sombra: ', M.NX * M.NY + ' pontos em cada módulo, para o sol direto e para a claridade do céu.'],
      ['Efeito elétrico: ', 'módulo de meia célula com 3 diodos. No inversor string, um módulo sombreado limita os outros da mesma string; no microinversor, cada módulo trabalha sozinho.'],
      ['Na proposta: ', 'o HSP cadastrado continua. O estudo dá, mês a mês, a parte dele que os módulos aproveitam neste telhado.'],
      ['Limites: ', 'obstáculos com formas simples, sem morros distantes nem sujeira. O resultado depende das medidas tiradas no local.']
    ].map(function (x) { return h('li', h('b', x[0]), x[1]); }));

    /* ------------------------------------------------------------ satélite */

    /** Altura dos vizinhos que vêm do satélite: casa térrea, sem passar do beiral (até ele, não há sombra no telhado). */
    const terreo = function () { return E.tel.beiral > 0 ? Math.min(3, E.tel.beiral) : 3; };
    let chao = null, chaoDe = '';                          // a foto sob a casa, já pronta, e de que casa ela é
    /** A foto sob a casa escolhida, como chão do desenho (com o crédito embaixo); null = o terreno desenhado. A que falta buscar entra depois. */
    function chaoFoto() {
      const k = E.sat ? E.sat.lat + ',' + E.sat.lon : '';
      if (k !== chaoDe) {
        chaoDe = k; chao = null;
        if (k) App.Satelite.chao(E.sat).then(function (f) {
          if (!f || !vivo() || k !== chaoDe) return;
          chao = f;
          if (g3) { casaNoDesenho(); g3.obstaculos(cena, E.obs, sel); marcas(); }
        });
      }
      credito.hidden = !chao; if (chao) credito.textContent = chao.credito;
      return chao;
    }
    /** Abre a foto na casa já escolhida ou no ponto da obra. */
    function satelite() { if (E.local) App.Satelite.escolher({ sat: E.sat, ponto: E.local, cidade: E.local.cidade, tel: E.tel, aoUsar: usarCasa }); }
    /** A casa tocada: medidas, direção, vizinhos e o ponto da obra. */
    async function usarCasa(r) {
      const c = E.local, perto = c.fonte === 'nasa' && Math.hypot(c.lat - r.lat, c.lon - r.lon) < 0.05;      // a poucos quilômetros, o sol é o mesmo
      const l = perto ? Object.assign({}, c, { lat: U.round(r.lat, 4), lon: U.round(r.lon, 4), origem: 'satelite' }) : await localizar({ lat: r.lat, lon: r.lon, origem: 'satelite' });
      if (!vivo()) return;
      if (perto) delete l.aviso;
      sel = null; editar(false, true); aba = 'telhado'; chaoDe = '';
      trocar(function () {
        const L = T.LIMITES, antes = { tel: U.clone(E.tel), sat: E.sat }, sat = { lat: r.lat, lon: r.lon, contorno: r.contorno, vistos: !!E.sat && E.sat.vistos && metros(E.sat, r) < 15 };
        if (r.contorno) { E.tel.comp = lim(r.comp, L.comp[0], L.comp[1]); E.tel.larg = lim(r.larg, L.larg[0], L.larg[1]); E.tel.az = r.az; E.medido = 'satelite'; }
        else if (E.medido === 'satelite') E.medido = false;                                                  // as medidas eram de outra casa
        E.obs = App.Satelite.trocarCasa(antes, { tel: E.tel, sat: sat }, E.obs, r.vizinhos(E.tel, terreo()));
        E.sat = sat; E.local = l; refs = M.referencia(l);
      });
      if (g3) g3.vista('frente', 1.75);                      // de mais longe: a casa no quarteirão
      palco.closest('.t3d-mesa').scrollIntoView({ block: 'start' });
    }
    /** A cumeeira no outro lado da casa: trocam comprimento e largura, e a água principal vai para o lado mais perto do norte. */
    function cumeeira() {
      trocar(function () {
        const t = E.tel, c = t.comp, norte = function (a) { return Math.abs(((a - (E.local.lat > 0 ? 180 : 0) + 540) % 360) - 180); }, a = (t.az + 90) % 360, b = (t.az + 270) % 360;
        App.Satelite.virar(t, E.obs, norte(a) <= norte(b) ? a : b); t.comp = t.larg; t.larg = c;
      });
    }

    /* ------------------------------------------------------------ na proposta */

    function estudo() {
      return { v: 1, tel: U.clone(E.tel), obs: U.clone(E.obs), mont: U.clone(E.mont), arr: E.arr, chaves: mods.map(T.chave), medido: E.medido || false, sat: E.sat || null, semObst: !!E.semObst, semPagina: semPagina, local: U.clone(E.local), res: res, clienteId: p.clienteId || null, localidadeId: p.localidadeId || null };
    }
    /** A proposta calculada com o estudo atual. */
    function resultado() { return calcular({ telhado3d: estudo(), sombraModo: 'calculo', nModulos: ids.length }); }
    function efeito() {
      const l = [h('h3', 'Na proposta')];
      if (!K || !fino) l.push(h('p.t3d-peq', K ? 'Calculando…' : 'Coloque os módulos no telhado.'));
      else {
        const r = resultado(), falta = r.nModulosSugerido, ec = function (x) { return x.fin && x.fin.anos && x.fin.anos[0] ? U.num(x.fin.anos[0].economiaMes) : NaN; }, de = ec(hoje), para = ec(r);
        notaQtd.textContent = U.fmt(kwp(), 2) + ' kWp. A proposta tem ' + mods_(nProposta) + '.' + (falta > 0 && falta !== ids.length ? ' Para o consumo informado, com esta sombra, ' + (falta === 1 ? 'seria ' : 'seriam ') + falta + '.' : '');
        const linha = function (t, a, b) { return h('div', h('span', t), h('b', a === b ? b : [h('s', a), ' → ', b])); };
        l.push(h('div.t3d-efeito', ids.length !== hoje.nModulos ? linha('Módulos', String(hoje.nModulos), String(ids.length)) : null, linha('Geração por mês', num(hoje.geracaoMensal), num(r.geracaoMensal) + ' kWh'),
          !base.offgridAtivo && isFinite(de) && isFinite(para) ? linha('Economia por mês no 1º ano', U.brl(de), U.brl(para)) : null));
      }
      const c = h('input', { type: 'checkbox', checked: !semPagina, onchange: function () { semPagina = !c.checked; lembrar(); efeito(); } });
      l.push(h('div.campo.check', h('label', c, h('span', 'Mostrar a página "As sombras no seu telhado" na proposta'))));
      l.push(h('p.t3d-peq', !semPagina && !completo() ? 'Confirme antes ' + (!E.medido ? 'as medidas do telhado: elas ainda são as de exemplo.' : 'se nada faz sombra no telhado: nenhum obstáculo foi incluído.') : 'A perda por sombra entra na geração e na economia mesmo sem a página.'));
      naProposta.replaceChildren.apply(naProposta, l);
    }

    /** O cliente veria medidas de exemplo ou um telhado sem nada em volta: pergunta antes. Devolve true (mostrar), false (sem a página) ou null (voltar). */
    function conferirPagina() {
      return new Promise(function (ok) {
        let r = null;
        UI.modal({
          titulo: 'Mostrar a página das sombras ao cliente?', aoFechar: function () { ok(r); },
          corpo: h('div.t3d-confere', !E.medido ? h('p', 'As medidas do telhado ainda são as de exemplo: ' + U.fmtSmart(E.tel.comp, 1) + ' × ' + U.fmtSmart(E.tel.larg, 1) + ' m.') : null,
            !E.obs.length && !E.semObst ? h('p', 'Nenhum obstáculo foi incluído: árvore, prédio, caixa-d\'água ou poste.') : null, h('p', 'A perda entra na conta com ou sem a página.')),
          acoes: [{ label: 'Voltar e completar' }, { label: 'Usar sem a página', onClick: function () { r = false; } },
            { label: 'Está certo, mostrar', primario: true, onClick: function () { E.medido = E.medido || true; E.semObst = E.semObst || !E.obs.length; r = true; } }]
        });
      });
    }

    async function usarNaProposta() {
      if (!ids.length || depois) return;
      if (!fino) { depois = usarNaProposta; bUsar.disabled = true; bUsar.textContent = 'Calculando…'; return; }
      if (ids.length !== hoje.nModulos) {
        const ok = await UI.confirmar('A proposta passa de ' + hoje.nModulos + ' para ' + mods_(ids.length) + ' (' + U.fmt(kwp(), 2) + ' kWp). Confira o kit e o preço depois.', 'Usar ' + mods_(ids.length));
        if (!ok || !vivo()) { numeros(); return; }
      }
      let mostra = !semPagina;
      if (mostra && !completo()) {
        mostra = await conferirPagina();
        if (!vivo()) return;
        if (mostra === null) { numeros(); dicaBox.scrollIntoView({ block: 'center' }); return; }
      }
      const est = estudo();
      if (!mostra && !semPagina) est.semPagina = 'agora';       // só desta vez: com o estudo completo, a página volta
      T.pendente = { id: id, telhado3d: est, sombraModo: mostra ? 'pagina' : 'calculo', nModulos: ids.length };
      rascunhar(); usado = true;       // o rascunho só sai deste aparelho quando a proposta for salva
      UI.ir(volta);
    }
    let usado = false, saindo = false;
    // sair pelo menu ou pelo voltar do aparelho com o estudo mudado: pergunta, para ele não ficar fora da proposta sem ninguém notar
    UI.guarda = function () {
      if (usado || saindo) return true;
      if (document.querySelector('dialog[open]')) return false;      // voltar com a foto do satélite ou uma pergunta aberta: continua no 3D
      if (!ids.length || !inicial || assinatura() === inicial) return true;
      const destino = location.hash;
      UI.modal({
        titulo: 'Usar o estudo na proposta?', corpo: h('p', 'O que você fez no Telhado 3D ainda não está na proposta ' + p.numero + '.'),
        acoes: [{ label: 'Sair sem usar', onClick: function () { saindo = true; UI.ir(destino); } }, { label: 'Usar na proposta', primario: true, onClick: function () { setTimeout(usarNaProposta, 0); } }]
      });
      return false;
    };

    /* ------------------------------------------------------------ início e fim */

    function fechar() {
      observador.disconnect(); tocando = null; clearTimeout(relogioFino);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', solta); window.removeEventListener('pointercancel', solta);
      calc.fechar();
      if (g3) { g3.fechar(); g3 = null; }
      if (!usado && inicial && assinatura() !== inicial) { rascunhar(saindo); UI.toast('O estudo ficou guardado neste aparelho, fora da proposta. Abra o Telhado 3D para continuar.', 'info', 6000); }
    }
    const observador = new MutationObserver(function () { if (!vivo()) fechar(); });
    observador.observe(cont, { childList: true });
    palco.addEventListener('pointerdown', desce, true); palco.addEventListener('touchend', semClique, { passive: false });
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', solta); window.addEventListener('pointercancel', solta);

    async function desenho() {
      aviso.replaceChildren('Carregando o 3D…');
      try {
        await X.carregar();
        if (!vivo()) return;
        g3 = X.criar({ tela: tela3, palco: palco, aoMover: bussola });
        aviso.replaceChildren();
        casaNoDesenho(); g3.obstaculos(cena, E.obs, sel); g3.modulos(cena, ids); pintura(); relogio();
      } catch (e) {
        g3 = null;
        const rede = !window.THREE;
        aviso.replaceChildren(h('p', (rede ? e.message : 'O desenho em 3D não abriu neste aparelho.') + ' Os números e os gráficos continuam valendo.'), rede ? botao('Tentar de novo', desenho) : '');
      }
    }

    porModo('sombra');
    (async function () {
      const l = E.local, mesma = l && Array.isArray(l.ghi) && l.ghi.length === 12 && (!loc || (U.slug(l.cidade || '') === U.slug(loc.cidade || '') && l.uf === loc.uf));
      if (!mesma || l.fonte !== 'nasa') { const q = await localizar(mesma ? { lat: l.lat, lon: l.lon, origem: l.origem } : null); if (!vivo()) return; E.local = q; }
      refs = M.referencia(E.local); dia = T.solsticio(E.local.lat);
      if (ras && ras.e) {
        avisos.appendChild(h('div.nota', h('p', 'Este é o estudo que você deixou aberto em ' + quando(ras.em) + '. Ele ainda não está na proposta.'),
          botao(deste ? 'Abrir o que está na proposta' : 'Começar de novo', function () { const x = E.local; guardar(); abrir(daProposta()); if (!E.local || !E.local.ghi) E.local = x; else refs = M.referencia(E.local); sel = null; avisos.replaceChildren(); mudou(); inicial = assinatura(); }, '.pequeno')));
      } else if (p.telhado3d && !deste) avisos.appendChild(h('div.nota.aviso', 'O estudo gravado nesta proposta é de outro cliente. Este começa do zero.'));
      if (E.local.aviso) avisos.appendChild(h('div.nota.aviso', E.local.aviso));
      mudou();
      // com rascunho, a comparação é com o que está na proposta: assim ele só some quando for usado ou descartado
      inicial = ras && ras.e ? '-' : assinatura();
      desenho();
    })();
  }
})(window.App);
