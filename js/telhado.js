/*
 * Estudo do telhado da proposta (App.Telhado): o telhado, os obstáculos e a posição dos módulos informados na tela Telhado 3D, o sol da
 * localização e o resultado que entra no cálculo e na página "As sombras no seu telhado". Sem DOM (a conta é a de App.Sombra).
 *  - sol: média mensal de 2001 a 2025 da NASA (POWER) na coordenada, buscada pela internet (só a coordenada arredondada é enviada) e
 *    guardada no aparelho; 12 cidades já vêm no app e, sem internet, vale a irradiação cadastrada na localidade;
 *  - geração: o HSP, o perfil do ano e o PR continuam os da proposta. O estudo dá, mês a mês, a razão entre o sol que os módulos
 *    aproveitam (inclinação, orientação, sombra e efeito elétrico) e o do plano em que o HSP foi medido. A parte de sombra que o PR já
 *    incluía (premissa "Sombra já incluída no PR") sai dele, para não descontar duas vezes.
 * Na proposta: p.telhado3d (o estudo) e p.sombraModo ('nao' | 'calculo': desconta na geração | 'pagina': desconta e mostra a página, o
 * padrão). p.telhado3d.semPagina: a página está desligada por escolha (true) ou só até o estudo ficar completo ('agora').
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, S = App.Sombra;
  const T = {};
  const MAX = 640;   // módulos por estudo
  T.MAX = MAX;

  /* ------------------------------------------------------------ telhado e obstáculos */

  T.TIPOS = [['duas', 'Duas águas'], ['quatro', 'Quatro águas'], ['uma', 'Uma água'], ['laje', 'Laje'], ['solo', 'Solo']];
  T.NOMES = { arvore: 'Árvore', caixa: 'Caixa-d\'água', predio: 'Prédio vizinho', chamine: 'Chaminé', poste: 'Poste' };
  /** Medidas de cada obstáculo: [campo, rótulo, mínimo, máximo, passo], em metros. */
  T.MEDIDAS = {
    arvore: [['alt', 'Altura', 1, 40, 0.5], ['copa', 'Copa', 0.6, 25, 0.5]],
    caixa: [['diam', 'Diâmetro', 0.5, 6, 0.1], ['alt', 'Altura', 0.3, 6, 0.1], ['base', 'Base', 0, 10, 0.1]],
    predio: [['alt', 'Altura', 1, 100, 0.5], ['larg', 'Largura', 1, 80, 0.5], ['prof', 'Fundo', 1, 80, 0.5]],
    chamine: [['alt', 'Altura', 0.2, 6, 0.1], ['lado', 'Lado', 0.1, 4, 0.1]],
    poste: [['alt', 'Altura', 2, 30, 0.5]]
  };
  /** Limites das medidas do telhado: [mínimo, máximo]. */
  T.LIMITES = { comp: [2, 150], larg: [2, 100], beiral: [0, 40], inc: [1, 60], az: [0, 359], platibanda: [0, 4], incLaje: [3, 45], passo: [0, 15] };
  T.LONGE = 80;      // distância máxima de um obstáculo ao centro da casa, em metros

  const lim = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  const n2 = function (x) { return Math.round(x * 100) / 100; };
  const soma = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };

  /** Nome do obstáculo nas listas: os que vieram do satélite são "Vizinho" (casa ou prédio). */
  T.nome = function (o) { return o.sat ? 'Vizinho' : T.NOMES[o.tipo]; };

  /** Obstáculos apoiados no telhado (a posição fica dentro da casa). */
  T.noTelhado = function (tipo) { return tipo === 'caixa' || tipo === 'chamine'; };

  /** Um obstáculo novo, com medidas comuns, ao lado da casa (árvore, poste e prédio) ou sobre o telhado. */
  T.novoObstaculo = function (tipo, tel) {
    const c = tel.comp / 2, l = tel.larg / 2;
    const o = {
      arvore: { u: -1, v: l + 3.5, alt: 6, copa: 4, dens: 0.9 }, caixa: { u: -c * 0.4, v: 0, diam: 1.3, alt: 1, base: 0.8 },
      predio: { u: c + 6.5, v: 0, larg: 6, prof: 8, alt: 6 }, chamine: { u: 0, v: l * 0.4, lado: 0.6, alt: 1.2 }, poste: { u: -c * 0.6, v: l + 6, alt: 9 }
    }[tipo];
    return o ? Object.assign({ id: 'o' + U.uid(), tipo: tipo }, o, { u: n2(o.u), v: n2(o.v) }) : null;
  };

  /**
   * Medidas do módulo em metros. Do cadastro (comprimento e largura em mm) ou, sem elas, a medida comum da faixa de potência
   * (estimado: true).
   */
  T.modulo = function (m) {
    const wp = U.numOr(m && m.potencia, 0), a = U.numOr(m && m.comprimento, 0) / 1000, b = U.numOr(m && m.largura, 0) / 1000;
    if (Math.max(a, b) >= 0.8 && Math.max(a, b) <= 3 && Math.min(a, b) >= 0.4) return { wp: wp, comp: Math.max(a, b), larg: Math.min(a, b), estimado: false };
    const t = [[690, 2.384, 1.303], [600, 2.382, 1.134], [540, 2.278, 1.134], [480, 2.094, 1.134], [400, 1.762, 1.134], [340, 1.755, 1.038], [0, 1.65, 0.992]]
      .find(function (x) { return wp >= x[0]; });
    return { wp: wp, comp: t[1], larg: t[2], estimado: true };
  };

  /** Cobertura do desenho, pelo tipo de telhado da proposta. */
  T.cobertura = function (telhado) {
    return { 'Fibrocimento': 'fibro', 'Metálico': 'metal', 'Carport': 'metal', 'Shingle': 'shingle' }[telhado] || 'ceramica';
  };

  /** Um estudo novo: telhado do tipo da proposta, com medidas de exemplo em que os módulos cabem com folga na água principal, e nenhum obstáculo. */
  T.padrao = function (p, o) {
    const tipo = p.telhado === 'Laje' ? 'laje' : p.telhado === 'Solo' ? 'solo' : p.telhado === 'Carport' ? 'uma' : 'duas';
    const inc = { 'Fibrocimento': 10, 'Metálico': 6, 'Carport': 5, 'Shingle': 20 }[p.telhado] || 17;
    const e = {
      v: 1, tel: { tipo: tipo, comp: 12, larg: 10, beiral: tipo === 'solo' ? 0 : 3, inc: inc, az: o.local && o.local.lat > 0 ? 180 : 0, platibanda: tipo === 'laje' ? 0.6 : 0 },
      obs: [], mont: { paisagem: false, incLaje: 10, passo: 0 }, arr: 'bloco', chaves: null, medido: false, local: o.local || null
    };
    const cabem = function () { const l = T.montar(e, o.mod).pos; return l.filter(function (x) { return x.agua === 0; }).length; };
    for (let k = 0; k < 24 && cabem() < 1.2 * (o.n || 1); k++) { e.tel.comp = n2(e.tel.comp * 1.12); e.tel.larg = n2(e.tel.larg * 1.12); }
    e.tel.comp = Math.round(e.tel.comp * 2) / 2; e.tel.larg = Math.round(e.tel.larg * 2) / 2;
    return e;
  };

  /** Estudo guardado → estudo completo e dentro dos limites (o que faltar ou não for número vem do padrão). */
  T.normalizar = function (e, pad) {
    const num = function (v, d, k) { const x = U.numOr(v, d), l = T.LIMITES[k]; return l ? lim(x, l[0], l[1]) : x; };
    const q = Object.assign({}, pad, e || {}), t = Object.assign({}, pad.tel, (e && e.tel) || {}), m = Object.assign({}, pad.mont, (e && e.mont) || {});
    if (!T.TIPOS.some(function (x) { return x[0] === t.tipo; })) t.tipo = pad.tel.tipo;
    ['comp', 'larg', 'beiral', 'inc', 'platibanda'].forEach(function (k) { t[k] = num(t[k], pad.tel[k], k); });
    t.az = ((num(t.az, pad.tel.az) % 360) + 360) % 360;
    q.tel = t;
    q.mont = { paisagem: !!m.paisagem, incLaje: num(m.incLaje, 10, 'incLaje'), passo: num(m.passo, 0, 'passo') };
    q.obs = (Array.isArray(q.obs) ? q.obs : []).filter(function (o) { return o && T.NOMES[o.tipo]; }).map(function (o) {
      const x = Object.assign(T.novoObstaculo(o.tipo, t), o);
      T.MEDIDAS[o.tipo].forEach(function (d) { x[d[0]] = lim(U.numOr(x[d[0]], d[2]), d[2], d[3]); });
      if (x.giro != null) x.giro = lim(U.numOr(x.giro, 0), -45, 45);
      return T.dentro(x, t);
    });
    if (['bloco', 'melhor', 'mao'].indexOf(q.arr) < 0) q.arr = 'bloco';
    if (!Array.isArray(q.chaves)) q.chaves = null;
    const s = q.sat;                                       // a casa escolhida na foto de satélite (App.Satelite)
    q.sat = s && isFinite(s.lat) && isFinite(s.lon) ? { lat: +s.lat, lon: +s.lon, contorno: !!s.contorno, vistos: !!s.vistos } : null;
    return q;
  };

  /** Mantém o obstáculo no lugar possível: sobre o telhado (caixa-d'água e chaminé) ou até T.LONGE metros da casa. */
  T.dentro = function (o, tel) {
    const c = T.noTelhado(o.tipo) ? (tel.tipo === 'quatro' ? Math.max(tel.comp, tel.larg) : tel.comp) / 2 : T.LONGE, l = T.noTelhado(o.tipo) ? tel.larg / 2 : T.LONGE;
    o.u = n2(lim(U.numOr(o.u, 0), -c, c)); o.v = n2(lim(U.numOr(o.v, 0), -l, l));
    return o;
  };

  /* ------------------------------------------------------------ disposição dos módulos */

  const chave = function (p) { return p.agua + ':' + p.fila + ':' + p.col; };
  T.chave = chave;

  /** O telhado pronto para a conta e para o desenho: águas, sólidos que fazem sombra e posições possíveis dos módulos. */
  T.montar = function (e, mod) {
    const M = { comp: mod.comp, larg: mod.larg, paisagem: !!e.mont.paisagem, incLaje: e.mont.incLaje, passoLaje: e.mont.passo || 0, lat: e.local ? e.local.lat : -20 };
    if (M.passoLaje) M.passoLaje = Math.max(M.passoLaje, (M.paisagem ? M.larg : M.comp) * Math.cos(M.incLaje * Math.PI / 180) + 0.02);
    const ag = S.aguas(e.tel), sol = S.solidos(e.obs, e.tel, ag);
    return { T: e.tel, M: M, c: e.local, ag: ag, sol: sol, pos: S.posicoes(e.tel, ag, M, sol), fil: S.emSuporte(e.tel) };
  };

  /** Os módulos no telhado para a disposição do estudo: o bloco no meio, o melhor lugar já achado ou os escolhidos um a um. */
  T.escolher = function (e, cena, n) {
    n = Math.min(n, cena.pos.length, MAX);
    if (e.arr !== 'bloco' && e.chaves) {
      const q = new Set(e.chaves), v = cena.pos.filter(function (p) { return q.has(chave(p)); }).map(function (p) { return p.i; }).slice(0, MAX);
      if (v.length === n) return v;
      if (e.arr === 'mao' && v.length) return T.ajustar(cena, v, n);
    }
    return S.emBloco(cena.pos, n);
  };

  /** Acrescenta ou tira módulos junto do conjunto atual, até chegar a n. */
  T.ajustar = function (cena, ids, n) {
    const p = cena.pos, l = ids.slice();
    const d = function (a, b) { return Math.hypot(a.c[0] - b.c[0], a.c[2] - b.c[2]) + (a.agua === b.agua ? 0 : 50); };
    const longe = function (i) { return l.reduce(function (a, k) { return a + d(p[i], p[k]); }, 0); };
    while (l.length > n) { let pior = 0; l.forEach(function (i, k) { if (longe(i) > longe(l[pior])) pior = k; }); l.splice(pior, 1); }
    while (l.length < n) {
      let m = -1, dm = Infinity;
      p.forEach(function (x) { if (l.indexOf(x.i) >= 0) return; const q = longe(x.i); if (q < dm) { dm = q; m = x.i; } });
      if (m < 0) break;
      l.push(m);
    }
    return l.sort(function (a, b) { return a - b; });
  };

  /* ------------------------------------------------------------ localização e sol */

  // sede do município: latitude, longitude e médias mensais do plano horizontal (global e difusa, kWh/m² por dia) — NASA POWER, 2001–2025
  T.CIDADES = [
    { cidade: 'Corumbá', uf: 'MS', lat: -19.01, lon: -57.65,
      ghi: [6.086, 5.684, 5.618, 5.01, 3.946, 3.638, 3.936, 4.594, 4.867, 5.486, 6.068, 6.141],
      dif: [2.478, 2.314, 2.059, 1.598, 1.328, 1.202, 1.216, 1.483, 1.911, 2.205, 2.305, 2.498] },
    { cidade: 'Campo Grande', uf: 'MS', lat: -20.47, lon: -54.62,
      ghi: [5.993, 5.881, 5.718, 5.056, 4.118, 3.845, 4.153, 4.889, 5.189, 5.601, 6.106, 6.13],
      dif: [2.634, 2.497, 2.067, 1.587, 1.345, 1.156, 1.165, 1.263, 1.72, 2.249, 2.439, 2.701] },
    { cidade: 'Dourados', uf: 'MS', lat: -22.22, lon: -54.81,
      ghi: [6.294, 5.963, 5.698, 4.837, 3.783, 3.434, 3.708, 4.542, 4.992, 5.487, 6.183, 6.341],
      dif: [2.47, 2.396, 1.963, 1.51, 1.315, 1.171, 1.205, 1.31, 1.666, 2.157, 2.307, 2.553] },
    { cidade: 'Três Lagoas', uf: 'MS', lat: -20.78, lon: -51.7,
      ghi: [6.003, 6.075, 5.807, 5.196, 4.288, 3.996, 4.29, 5.036, 5.435, 5.841, 6.221, 6.258],
      dif: [2.684, 2.406, 2.025, 1.574, 1.336, 1.125, 1.108, 1.19, 1.591, 2.212, 2.485, 2.622] },
    { cidade: 'Ponta Porã', uf: 'MS', lat: -22.54, lon: -55.73,
      ghi: [6.288, 5.832, 5.594, 4.729, 3.701, 3.349, 3.605, 4.401, 4.816, 5.367, 6.08, 6.292],
      dif: [2.437, 2.387, 2.019, 1.527, 1.32, 1.184, 1.193, 1.349, 1.709, 2.18, 2.278, 2.542] },
    { cidade: 'Aquidauana', uf: 'MS', lat: -20.47, lon: -55.79,
      ghi: [6.059, 5.914, 5.784, 5.077, 4.047, 3.743, 4.028, 4.739, 5.008, 5.579, 6.197, 6.168],
      dif: [2.632, 2.469, 2.052, 1.564, 1.335, 1.18, 1.19, 1.367, 1.832, 2.292, 2.389, 2.652] },
    { cidade: 'Bonito', uf: 'MS', lat: -21.13, lon: -56.48,
      ghi: [6.259, 5.852, 5.66, 4.888, 3.803, 3.47, 3.72, 4.509, 4.91, 5.504, 6.189, 6.241],
      dif: [2.572, 2.389, 2.01, 1.558, 1.318, 1.187, 1.206, 1.363, 1.771, 2.18, 2.341, 2.586] },
    { cidade: 'Coxim', uf: 'MS', lat: -18.51, lon: -54.76,
      ghi: [5.846, 5.85, 5.829, 5.27, 4.489, 4.276, 4.566, 5.192, 5.383, 5.667, 6.011, 6],
      dif: [2.589, 2.413, 2.128, 1.642, 1.326, 1.138, 1.109, 1.323, 1.806, 2.268, 2.373, 2.612] },
    { cidade: 'Cuiabá', uf: 'MT', lat: -15.6, lon: -56.1,
      ghi: [5.508, 5.46, 5.481, 5.202, 4.617, 4.561, 4.898, 5.418, 5.213, 5.462, 5.725, 5.66],
      dif: [2.621, 2.5, 2.376, 1.913, 1.499, 1.221, 1.152, 1.486, 2.064, 2.395, 2.52, 2.659] },
    { cidade: 'São Paulo', uf: 'SP', lat: -23.55, lon: -46.63,
      ghi: [5.229, 5.44, 4.912, 4.356, 3.522, 3.258, 3.479, 4.151, 4.423, 4.906, 5.233, 5.49],
      dif: [2.646, 2.4, 2.14, 1.733, 1.409, 1.202, 1.135, 1.293, 1.688, 2.188, 2.529, 2.729] },
    { cidade: 'Porto Alegre', uf: 'RS', lat: -30.03, lon: -51.23,
      ghi: [6.531, 5.962, 5.046, 3.93, 2.899, 2.423, 2.637, 3.31, 3.986, 5.041, 6.299, 6.735],
      dif: [2.474, 2.228, 1.896, 1.446, 1.213, 1.051, 1.03, 1.281, 1.605, 2.058, 2.253, 2.405] },
    { cidade: 'Fortaleza', uf: 'CE', lat: -3.73, lon: -38.52,
      ghi: [5.635, 5.417, 5.255, 4.844, 5.125, 5.127, 5.506, 6.239, 6.661, 6.692, 6.493, 6.109],
      dif: [2.551, 2.528, 2.466, 2.353, 2.086, 1.909, 1.853, 1.897, 2.06, 2.263, 2.366, 2.428] }
  ];
  // sem cidade e sem coordenada: a capital do estado, só para a altura do sol
  const CAPITAIS = {
    AC: [-9.97, -67.81], AL: [-9.67, -35.74], AM: [-3.12, -60.02], AP: [0.03, -51.07], BA: [-12.97, -38.5], CE: [-3.72, -38.54], DF: [-15.78, -47.93], ES: [-20.32, -40.34],
    GO: [-16.68, -49.25], MA: [-2.53, -44.3], MG: [-19.92, -43.94], MS: [-20.44, -54.65], MT: [-15.6, -56.1], PA: [-1.46, -48.5], PB: [-7.12, -34.86], PE: [-8.05, -34.88],
    PI: [-5.09, -42.8], PR: [-25.43, -49.27], RJ: [-22.91, -43.17], RN: [-5.79, -35.21], RO: [-8.76, -63.9], RR: [2.82, -60.67], RS: [-30.03, -51.23], SC: [-27.59, -48.55],
    SE: [-10.91, -37.07], SP: [-23.55, -46.63], TO: [-10.18, -48.33]
  };

  /** Fuso da hora oficial (h) pelo estado; no Amazonas, a oeste de 69° vale o do Acre. */
  T.fuso = function (uf, lon) {
    if (uf === 'AC' || (uf === 'AM' && lon < -69)) return -5;
    if (['AM', 'RO', 'RR', 'MT', 'MS'].indexOf(uf) >= 0) return -4;
    return uf ? -3 : lim(Math.round(lon / 15), -5, -3);
  };

  const dist = function (a, b) { return Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)); };
  const mesmo = function (a, b) { return U.slug(a || '').toLowerCase() === U.slug(b || '').toLowerCase(); };

  T.MUNICIPIOS = 'dados/municipios.json';
  let muni = null;
  /** Sede do município pelo nome e pelo estado, na tabela do app (dados/municipios.json, IBGE): {lat, lon} ou null. */
  T.municipio = async function (cidade, uf) {
    const c = T.CIDADES.find(function (x) { return x.uf === uf && mesmo(x.cidade, cidade); });
    if (c) return { lat: c.lat, lon: c.lon };
    if (!muni) {
      const r = await fetch(T.MUNICIPIOS + '?v=' + (App.VERSAO_APP || ''));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      muni = await r.json();
    }
    const q = (muni[uf] || '').split(';').find(function (x) { return mesmo(x.split(',')[0], cidade); });
    if (!q) return null;
    const v = q.split(',');
    return { lat: v[1] / 100, lon: v[2] / 100 };
  };

  T.NASA = 'https://power.larc.nasa.gov/api/temporal/climatology/point';
  const GUARDA = 'telhado3d.sol', MESES_NASA = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function guardado() { try { return JSON.parse(localStorage.getItem(GUARDA)) || {}; } catch (e) { return {}; } }

  /** Médias mensais do plano horizontal na coordenada: da tabela do app (até uns 30 km das 12 cidades), do aparelho ou da NASA. */
  T.buscarSol = async function (lat, lon) {
    const perto = T.CIDADES.find(function (c) { return dist({ lat: lat, lon: lon }, c) < 0.3; });
    if (perto) return { ghi: perto.ghi.slice(), dif: perto.dif.slice(), fonte: 'nasa' };
    const la = lat.toFixed(1), lo = lon.toFixed(1), k = la + ',' + lo, g = guardado();
    if (g[k] && valido(g[k])) return { ghi: g[k].ghi, dif: g[k].dif, fonte: 'nasa' };
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : null;
    let j;
    try {
      const r = await fetch(T.NASA + '?parameters=ALLSKY_SFC_SW_DWN,ALLSKY_SFC_SW_DIFF&community=RE&longitude=' + lo + '&latitude=' + la + '&start=2001&end=2025&format=JSON', { signal: ctl ? ctl.signal : undefined, referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      j = await r.json();
    } finally { if (t) clearTimeout(t); }
    const par = (j && j.properties && j.properties.parameter) || {}, ler = function (n) { return MESES_NASA.map(function (m) { return U.round(Number((par[n] || {})[m]), 3); }); };
    const s = { ghi: ler('ALLSKY_SFC_SW_DWN'), dif: ler('ALLSKY_SFC_SW_DIFF') };
    if (!valido(s)) throw new Error('resposta sem a irradiação');
    try {
      const ks = Object.keys(g); if (ks.length >= 60) delete g[ks[0]];
      g[k] = s; localStorage.setItem(GUARDA, JSON.stringify(g));
    } catch (e) { /* sem armazenamento */ }
    return Object.assign({ fonte: 'nasa' }, s);
  };
  function valido(s) {
    return ['ghi', 'dif'].every(function (k) { return Array.isArray(s[k]) && s[k].length === 12 && s[k].every(function (x) { return x > 0.05 && x < 12; }); }) &&
      s.ghi.every(function (x, i) { return s.dif[i] < x; });
  }

  /**
   * Sem internet: o plano horizontal a partir do HSP cadastrado na localidade. O HSP é o do plano inclinado pela latitude (ou já o horizontal);
   * a difusa vem da correlação de Erbs. loc: {lat, lon, fuso}; b: {hsp, fatores, plano}.
   */
  T.solDoCadastro = function (loc, b) {
    const m = b.fatores && soma(b.fatores) > 0 ? soma(b.fatores) / 12 : 1;
    const alvo = Array.from({ length: 12 }, function (_, i) { return lim((b.hsp || 5) * (b.fatores ? b.fatores[i] / m : 1), 0.5, 9); });
    let ghi = alvo.slice();
    if (b.plano !== 'horizontal') for (let k = 0; k < 6; k++) {
      const r = S.referencia(Object.assign({}, loc, { ghi: ghi, dif: null }));
      ghi = ghi.map(function (g, i) { return lim(g * alvo[i] * S.DIAS[i] / r.ref[i], 0.4, 9); });
    }
    return { ghi: ghi.map(function (g) { return U.round(g, 3); }), dif: null, fonte: 'cadastro' };
  };

  /** Coordenada de partida: a do cliente (CEP) ou a da cidade da proposta. {lat, lon, cidade, uf, origem} ou null. */
  T.pontoInicial = async function (o) {
    const cli = o.cliente || {}, g = cli.geoCep;
    const nome = { cidade: o.cidade || '', uf: o.uf || '' };
    if (g && isFinite(g.lat) && isFinite(g.lon) && (!cli.cidade || !o.cidade || mesmo(cli.cidade, o.cidade))) return Object.assign({ lat: +g.lat, lon: +g.lon, origem: 'cep' }, nome);
    if (o.cidade && o.uf) { const m = await T.municipio(o.cidade, o.uf); if (m) return Object.assign({ origem: 'cidade' }, m, nome); }
    return null;
  };

  /**
   * O local do estudo, com o sol. o: {ponto: {lat, lon, origem}, cidade, uf, cliente, base: {hsp, fatores, plano}}. Nunca falha: sem a
   * cidade na tabela, vale a capital do estado; sem internet, o HSP cadastrado. aviso: o que ficou aproximado.
   */
  T.localizar = async function (o) {
    let ponto = o.ponto || null, aviso = '';
    if (!ponto) { try { ponto = await T.pontoInicial(o); } catch (e) { ponto = null; } }
    if (!ponto) {
      const c = CAPITAIS[o.uf] || CAPITAIS.MS;
      ponto = { lat: c[0], lon: c[1], origem: 'estado' };
      aviso = 'Posição aproximada pela capital do estado. Informe a localização da obra.';
    }
    const l = { lat: U.round(ponto.lat, 4), lon: U.round(ponto.lon, 4), fuso: T.fuso(o.uf, ponto.lon), cidade: o.cidade || '', uf: o.uf || '', origem: ponto.origem || 'digitada' };
    let sol;
    try { sol = await T.buscarSol(l.lat, l.lon); }
    catch (e) {
      console.warn('irradiação da NASA:', e && e.message);
      sol = T.solDoCadastro(l, o.base || {});
      aviso = (aviso ? aviso + ' ' : '') + 'Sem resposta da NASA: usei o HSP cadastrado na localidade.';
    }
    return Object.assign(l, sol, aviso ? { aviso: aviso } : {});
  };

  /** Dia do ano em que o sol do meio-dia é mais baixo: 21 de junho no hemisfério sul, 21 de dezembro no norte. */
  T.solsticio = function (lat) { return lat > 0 ? 355 : 172; };

  /* ------------------------------------------------------------ a conta */

  /** Pedido para S.trabalho. o: {id, ids, n, micro, por}. */
  T.pedido = function (e, cena, o) {
    return { id: o.id || 0, T: cena.T, M: cena.M, c: { lat: e.local.lat, lon: e.local.lon, fuso: e.local.fuso, ghi: e.local.ghi, dif: e.local.dif }, obs: U.clone(e.obs),
      ids: o.ids, n: o.n || o.ids.length, arr: e.arr, inv: o.micro ? 'micro' : 'string', por: o.por || 0 };
  };

  /** Quem faz a conta: em segundo plano (Web Worker) e, se o navegador não deixar, na própria página. Só o último pedido vale. */
  T.calculadora = function (aoChegar) {
    let w = null, atual = null, espera = null, morta = false;
    const chegou = function (m) {
      if (morta) return;
      if (!espera) aoChegar(m);
      if (m.parte === 3) { atual = null; if (espera) { const p = espera; espera = null; enviar(p); } }
    };
    const enviar = function (p) {
      if (atual) { espera = p; return; }
      atual = p;
      if (w) w.postMessage(p); else setTimeout(function () { if (!morta) S.trabalho(p, chegou); }, 30);
    };
    try {
      const u = URL.createObjectURL(new Blob([S.fonte], { type: 'text/javascript' }));
      w = new Worker(u);
      w.onmessage = function (ev) { chegou(ev.data); };
      w.onerror = function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); w = null; const p = espera || atual; atual = espera = null; if (p) enviar(p); };
    } catch (e) { w = null; }
    return { pedir: enviar, fechar: function () { morta = true; if (w) w.terminate(); w = null; } };
  };

  const MESES = Array.from({ length: 12 }, function (_, i) { return i; });
  const colher = function (r) {
    const o = {};
    ['livre', 'luz', 'string', 'micro'].forEach(function (k) { o[k] = r.mes.map(function (m) { return n2(m[k]); }); });
    return o;
  };

  /**
   * Resultado guardado com a proposta, a partir das partes de S.trabalho (a 2ª e a 3ª podem faltar). Irradiação em kWh/m² por mês, média dos
   * módulos: ref (plano do HSP, inclinado pela latitude), hor (horizontal), livre (no telhado, sem sombra), luz, string e micro.
   * outra: a disposição de comparação (o bloco no meio, para o melhor lugar; o melhor lugar, para as demais).
   */
  T.resumir = function (partes, o) {
    const a = partes[0], b = partes[1] || null;
    const res = Object.assign({ em: o.em || U.todayISO(), n: a.ids.length, wp: o.mod.wp, comp: n2(o.mod.comp), larg: n2(o.mod.larg), por: o.por || 0 },
      { ref: a.base.ref.map(n2), hor: a.base.horizontal.map(n2) }, colher(a.r), { outra: b ? colher(b.outra) : null, obst: [], proprio: null });
    if (b) {
      const g = function (x) { return { s: n2(Math.max(0, x.string - b.base.string)), m: n2(Math.max(0, x.micro - b.base.micro)) }; };
      res.obst = b.obst.map(function (x) { return Object.assign({ id: x.id, hora: T.periodo(x.horas) }, g(x.t)); });
      res.proprio = { s: n2(Math.max(0, b.nua.livre - b.nua.string)), m: n2(Math.max(0, b.nua.livre - b.nua.micro)) };
    }
    return res;
  };

  /** Parte do dia em que a sombra mais tira geração (perda somada por hora do relógio, 0 a 23); '' quando se espalha pelo dia. */
  T.periodo = function (horas) {
    const f = function (a, b) { return soma(horas.slice(a, b)); }, tot = f(0, 24), manha = f(0, 11), tarde = f(14, 24);
    if (!(tot > 0)) return '';
    if (manha >= 0.55 * tot) return f(0, 9) >= 0.6 * manha ? 'no começo da manhã' : 'pela manhã';
    if (tarde >= 0.55 * tot) return f(16, 24) >= 0.6 * tarde ? 'no fim da tarde' : 'à tarde';
    return f(10, 15) >= 0.5 * tot ? 'no meio do dia' : '';
  };

  /**
   * O estudo sobre a base da proposta. b: {micro, fatores (perfil do ano), pr, sombraPR, plano ('inclinado' | 'horizontal')}.
   * fator: sol aproveitado ÷ sol do plano do HSP, média do ano pelo perfil da localidade; livre: o mesmo sem sombra; perda = 1 − fator ÷ livre;
   * prSemSombra: o PR sem a parte de sombra que ele já incluía; pr: rendimento efetivo (prSemSombra × fator); fatores: o novo perfil do ano.
   */
  T.contas = function (res, b) {
    const q = b.micro ? 'micro' : 'string', ref = b.plano === 'horizontal' ? res.hor : res.ref;
    const w = b.fatores && b.fatores.length === 12 && soma(b.fatores) > 0 ? b.fatores : ref, sw = soma(w);
    const razao = function (x) { return MESES.map(function (i) { return ref[i] > 0 ? x[i] / ref[i] : 0; }); };
    const media = function (l) { return MESES.reduce(function (a, i) { return a + w[i] * l[i]; }, 0) / sw; };
    const meses = razao(res[q]), livres = razao(res.livre), f = media(meses), livre = media(livres), luz = media(razao(res.luz)), outro = media(razao(res[b.micro ? 'string' : 'micro']));
    const outra = res.outra ? media(razao(res.outra[q])) : null, livreO = res.outra ? media(razao(res.outra.livre)) : 0;
    const sPR = lim(U.numOr(b.sombraPR, 0), 0, 0.3), prS = Math.min(1, b.pr / (1 - sPR)), perda = function (x) { return livre > 0 ? Math.max(0, 1 - x / livre) : 0; };
    return {
      fator: f, livre: livre, meses: meses, livres: livres, perda: perda(f), perdaLuz: perda(luz), perdaOutroInversor: perda(outro),
      outra: outra, perdaOutra: outra != null && livreO > 0 ? Math.max(0, 1 - outra / livreO) : null,
      prBase: b.pr, sombraPR: sPR, prSemSombra: prS, pr: prS * f, fatores: MESES.map(function (i) { return f > 0 ? w[i] * meses[i] / f : w[i]; })
    };
  };

  /** Energia que cada obstáculo tira por ano, como fração da geração: [{id, tipo, frac, hora}], do maior para o menor; o próprio telhado no fim. */
  T.culpados = function (est, micro) {
    const r = est.res, k = micro ? 'm' : 's', tot = soma(r[micro ? 'micro' : 'string']) || 1;
    return {
      obst: (r.obst || []).map(function (x) { const o = est.obs.find(function (q) { return q.id === x.id; }); return o ? { id: x.id, tipo: o.tipo, frac: x[k] / tot, hora: x.hora } : null; })
        .filter(Boolean).sort(function (a, b) { return b.frac - a.frac; }),
      proprio: r.proprio ? r.proprio[k] / tot : 0
    };
  };

  /* ------------------------------------------------------------ na proposta */

  /**
   * O estudo na proposta: null quando não há estudo ou ele não é usado. Senão, as contas (T.contas) e:
   *  - ignorado: motivo pelo qual o estudo não vale para esta proposta (outro cliente ou outra cidade) — nada muda no cálculo;
   *  - mudou: o que mudou depois do estudo (módulos ou medidas): o desconto continua o do estudo e a página espera a atualização;
   *  - pagina: mostra a página na proposta.
   * o: {micro, fatores, plano, modulo}. A quantidade de módulos é conferida depois de calculada (T.conferir).
   */
  T.naProposta = function (p, prem, o) {
    const est = p.telhado3d;
    if (!est || !est.res || !est.tel || (p.sombraModo !== 'calculo' && p.sombraModo !== 'pagina')) return null;
    const res = est.res;
    if (['ref', 'hor', 'livre', 'luz', 'string', 'micro'].some(function (k) { return !Array.isArray(res[k]) || res[k].length !== 12; })) return null;
    let ignorado = '';
    if (est.clienteId && p.clienteId && est.clienteId !== p.clienteId) ignorado = 'é de outro cliente';
    else if (est.localidadeId && p.localidadeId && est.localidadeId !== p.localidadeId) ignorado = 'é de outra cidade';
    if (ignorado) return { ignorado: ignorado, pagina: false, mudou: [] };
    const c = T.contas(res, { micro: o.micro, fatores: o.fatores, pr: prem.pr, sombraPR: prem.sombraPR, plano: o.plano });
    const mudou = [], m = T.modulo(o.modulo);
    if (Math.abs(m.comp - res.comp) > 0.025 || Math.abs(m.larg - res.larg) > 0.025) mudou.push('foi feito com um módulo de outro tamanho');
    return Object.assign(c, { est: est, ignorado: '', mudou: mudou, pagina: p.sombraModo === 'pagina' && !mudou.length });
  };

  /** Confere a quantidade de módulos da proposta com a do estudo. */
  T.conferir = function (t, n) {
    if (!t || t.ignorado || t.est.res.n === n) return t;
    t.mudou.push('foi feito com ' + t.est.res.n + (t.est.res.n === 1 ? ' módulo' : ' módulos') + ' e a proposta tem ' + n);
    t.pagina = false;
    return t;
  };

  const DE = { arvore: 'da árvore', caixa: 'da caixa-d\'água', predio: 'do prédio vizinho', chamine: 'da chaminé', poste: 'do poste' };
  /** Para que lado da casa fica o obstáculo ("ao norte da casa"); vazio para os que ficam sobre o telhado. */
  T.lado = function (o, tel) {
    if (T.noTelhado(o.tipo)) return '';
    const t = S.noTerreno(tel, o.u, o.v), r = S.rumo(Math.atan2(t.x, -t.z) * 180 / Math.PI);
    return (r === 'norte' || r === 'sul' ? 'ao ' : 'a ') + r + (tel.tipo === 'solo' ? ' dos módulos' : ' da casa');
  };

  /** Frase da proposta sobre a origem da perda, sem termos técnicos. */
  T.frase = function (est, micro) {
    const c = T.culpados(est, micro), m = c.obst[0], o = m && est.obs.find(function (x) { return x.id === m.id; });
    if (m && m.frac >= 0.005) {
      const lado = T.lado(o, est.tel);
      return 'A maior perda vem ' + (o.sat ? 'da construção vizinha' : DE[o.tipo]) + (lado ? ' ' + lado : '') + (m.hora ? ', ' + m.hora : '') + '. ' +
        (o.tipo === 'arvore' ? 'Se ela crescer ou houver obra ao lado, a perda pode mudar.' : 'Se uma árvore crescer ou houver obra ao lado, a perda pode mudar.');
    }
    if (c.proprio >= 0.005) return 'A perda vem ' + (S.emSuporte(est.tel) ? 'da sombra de uma fileira de módulos na outra' + (est.tel.platibanda > 0 && est.tel.tipo === 'laje' ? ' e da mureta da laje' : '') : 'do próprio telhado') + '. Se uma árvore crescer ou houver obra ao lado, ela pode aumentar.';
    return 'O telhado quase não recebe sombra. Se uma árvore crescer ou houver obra ao lado, isso pode mudar.';
  };

  App.Telhado = T;
})(window.App);
