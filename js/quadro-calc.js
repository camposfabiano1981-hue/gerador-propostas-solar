/*
 * Quadros elétricos de distribuição: dimensionamento dos circuitos e do alimentador pela ABNT NBR 5410, no formato do
 * quadro de cargas do AltoQi. Cada circuito: cargas (qtd × W), esquema (F+N+T, F+F+T, F+F+N+T, 3F+T, 3F+N+T), fases,
 * fator de potência, comprimento e número de circuitos agrupados no mesmo eletroduto.
 *  - corrente de projeto Ip = P / (V × FP) (trifásico: P / (√3 × V × FP)); corrigida In' = Ip / (FCT × FCA);
 *  - seção: a menor a partir da mínima (1,5 mm² iluminação, 2,5 mm² força — tab. 47) com Ic ≥ In', disjuntor ≤ Iz e queda de
 *    tensão dentro dos limites (circuito e total com o alimentador — 6.2.7);
 *  - disjuntor: minidisjuntor DIN (NBR NM 60898 / IEC 60898-1, até 125 A) com curva B (3–5 In), C (5–10 In) ou D (10–20 In); acima de
 *    125 A (ou se escolhido), disjuntor em caixa moldada (NBR IEC 60947-2), especificado pelas correntes térmica (Ir) e magnética (Im)
 *    nas tipologias de mercado — TMF (fixos), TMD (térmico ajustável 0,7–1 In, magnético fixo 10 In), TMA (térmico e magnético
 *    ajustáveis, Im 5–10 In) e eletrônico (Ir 0,4–1 In, Isd 1,5–10 Ir); a coordenação é Ip ≤ Ir ≤ Iz (Ir = In no minidisjuntor);
 *  - seccionamento automático no esquema TN: a corrente de falta fase-PE mínima no fim do circuito (método convencional,
 *    Ik = 0,8 U0 S / (ρ (1 + m) L)) deve alcançar o disparo magnético (curva: limite superior; caixa moldada: Im + 20%); se não alcança,
 *    a seção cresce — salvo nos circuitos com DR, que fazem essa proteção;
 *  - DR (IDR 30 mA) como no AltoQi: por circuito (corrente comercial ≥ a do disjuntor) ou por grupo de circuitos — automático
 *    (circuitos com DR nas mesmas fases) ou manual (grupos escolhidos) —, com a corrente ≥ a maior soma das correntes de projeto
 *    por fase dos circuitos do grupo e ≥ o maior disjuntor deles; e, a critério do projetista, o DR geral a montante, no barramento
 *    principal, com a corrente ≥ a do quadro e a do disjuntor geral (acima de 125 A, relé DR com transformador toroidal), seletivo
 *    (tipo S, NBR NM 61008) e de 300 mA quando há DR nos circuitos;
 *  - alimentador: corrente demandada da fase mais carregada (potência instalada × fator de demanda), seção, neutro, PE (tab. 58),
 *    disjuntor geral e eletroduto (taxa de ocupação de 40%);
 *  - DPS de cada fase e do neutro (TN-S), módulos DIN ocupados, tamanho do quadro e lista de materiais;
 *  - circuitos reserva pela tabela 59 da NBR 5410 (até 6 circuitos efetivos: 2; 7 a 12: 3; 13 a 30: 4; acima de 30: 0,15 N), com a
 *    potência prevista das reservas considerada no alimentador (nota da tabela).
 * Projeto com mais de um quadro (QDG, QD-1, QD-2…): cada quadro é alimentado pelo padrão de entrada ou por outro quadro; no quadro
 * de origem ele entra como circuito (tipo "quadro") com a potência instalada e as fases do quadro alimentado e o cabo, o disjuntor e
 * a queda do seu alimentador; a queda de tensão total dos circuitos conta desde a origem (padrão de entrada).
 * Sem DOM: usado pela tela, pelos desenhos (unifilar, multifilar e quadro de cargas) e pelos testes.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const SECOES = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300];
  // capacidade de condução (A), cobre, 30 °C — NBR 5410 tab. 36 (PVC 70 °C) e 37 (EPR/XLPE 90 °C): [2, 3] condutores carregados
  const IC = {
    PVC: {
      B1: [[17.5, 15.5], [24, 21], [32, 28], [41, 36], [57, 50], [76, 68], [101, 89], [125, 110], [151, 134], [192, 171], [232, 207], [269, 239], [309, 275], [353, 314], [415, 370], [477, 426]],
      D: [[22, 18], [29, 24], [38, 31], [47, 39], [63, 52], [81, 67], [104, 86], [125, 103], [148, 122], [183, 151], [216, 179], [246, 203], [278, 230], [312, 258], [361, 297], [408, 336]]
    },
    EPR: {
      B1: [[23, 20], [31, 28], [42, 37], [54, 48], [75, 66], [100, 88], [133, 117], [164, 144], [198, 175], [253, 222], [306, 269], [354, 312], [407, 358], [464, 408], [546, 481], [628, 553]],
      D: [[26, 22], [34, 29], [44, 37], [56, 46], [73, 61], [95, 79], [121, 101], [146, 122], [173, 144], [213, 178], [252, 211], [287, 240], [324, 271], [363, 304], [419, 351], [474, 396]]
    }
  };
  // fator de correção de temperatura ambiente (tab. 40), PVC e EPR/XLPE
  const FCT = {
    PVC: { 10: 1.22, 15: 1.17, 20: 1.12, 25: 1.06, 30: 1.0, 35: 0.94, 40: 0.87, 45: 0.79, 50: 0.71, 55: 0.61, 60: 0.5 },
    EPR: { 10: 1.15, 15: 1.12, 20: 1.08, 25: 1.04, 30: 1.0, 35: 0.96, 40: 0.91, 45: 0.87, 50: 0.82, 55: 0.76, 60: 0.71 }
  };
  // fator de agrupamento: circuitos no mesmo eletroduto (tab. 42, item 1)
  const FCA = [1, 1.0, 0.8, 0.7, 0.65, 0.6, 0.57, 0.54, 0.52, 0.5, 0.5, 0.5, 0.45, 0.45, 0.45, 0.45, 0.41];
  // minidisjuntores DIN (até 125 A) e disparadores de caixa moldada (In) mais comuns no mercado
  const MINI = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125];
  const CAIXA = [16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630, 800, 1000, 1250, 1600];
  const DISJUNTORES = MINI.concat(CAIXA).filter(function (d, i, a) { return a.indexOf(d) === i; }).sort(function (a, b) { return a - b; });
  // curvas do minidisjuntor: faixa do disparo instantâneo em múltiplos de In
  const CURVAS = { B: [3, 5], C: [5, 10], D: [10, 20] };
  // disparadores da caixa moldada: ajustes do térmico (× In) e do magnético (× In; no eletrônico, Isd × Ir)
  const DISPARADORES = {
    TMF: { t: 'TMF — térmico e magnético fixos', ir: [1], im: [10] },
    TMD: { t: 'TMD — térmico ajustável, magnético fixo', ir: [0.7, 0.8, 0.9, 1], im: [10] },
    TMA: { t: 'TMA — térmico e magnético ajustáveis', ir: [0.7, 0.8, 0.9, 1], im: [5, 6, 7, 8, 9, 10] },
    ELT: { t: 'Eletrônico (LSI)', ir: [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1], im: [1.5, 2, 3, 4, 5, 6, 8, 10], deIr: true }
  };
  const TOL_IM = 1.2;   // tolerância do disparo magnético da caixa moldada (+20%)
  // resistividade na temperatura máxima de serviço (1,25 e 1,28 × ρ a 20 °C), para a corrente de falta (método convencional)
  const RHO_FALTA = { PVC: 0.0225, EPR: 0.023 };
  const IDR = [25, 40, 63, 80, 100, 125];
  const SENS_DR = [30, 100, 300, 500];   // sensibilidade IΔn (mA): 30 mA protege pessoas; 100–500 mA, patrimônio e seletividade
  // esquema dos DR dos circuitos (AltoQi: Proteção IDR do quadro)
  const MODOS_DR = [
    { id: 'circuito', t: 'Por circuito (um IDR por circuito)' },
    { id: 'auto', t: 'Por grupo de circuitos — automático (mesmas fases)' },
    { id: 'manual', t: 'Por grupo de circuitos — manual (G1, G2…)' }
  ];
  const RHO = 0.0206; // resistividade do cobre a 70 °C (Ω·mm²/m), a mesma das pranchas fotovoltaicas
  // diâmetro externo aproximado dos cabos unipolares (mm): 450/750 V PVC e 0,6/1 kV EPR — conferir no catálogo do fabricante
  const DIAM_CABO = {
    PVC: { 1.5: 3.0, 2.5: 3.6, 4: 4.2, 6: 4.8, 10: 6.1, 16: 7.4, 25: 9.2, 35: 10.5, 50: 12.6, 70: 14.5, 95: 16.7, 120: 18.7, 150: 20.8, 185: 23.2, 240: 26.4, 300: 29.5 },
    EPR: { 1.5: 5.4, 2.5: 5.9, 4: 6.6, 6: 7.2, 10: 8.4, 16: 9.5, 25: 11.4, 35: 12.7, 50: 14.6, 70: 16.6, 95: 18.9, 120: 20.8, 150: 23.0, 185: 25.6, 240: 28.9, 300: 32.0 }
  };
  // eletroduto rígido roscável: diâmetro interno (mm)
  const ELETRODUTOS = [['1/2"', 16.4], ['3/4"', 21.3], ['1"', 27.0], ['1.1/4"', 35.4], ['1.1/2"', 41.4], ['2"', 52.7], ['2.1/2"', 66.1], ['3"', 77.9], ['4"', 101.6]];
  const QUADROS_DIN = [12, 18, 24, 36, 48, 56, 70, 84, 96, 120, 144];

  const ESQUEMAS = [
    { id: 'F+N+T', nf: 1, n: true, desc: 'Fase + neutro + terra' },
    { id: 'F+F+T', nf: 2, n: false, desc: 'Duas fases + terra' },
    { id: 'F+F+N+T', nf: 2, n: true, desc: 'Duas fases + neutro + terra' },
    { id: '3F+T', nf: 3, n: false, desc: 'Três fases + terra' },
    { id: '3F+N+T', nf: 3, n: true, desc: 'Três fases + neutro + terra' }
  ];
  const TIPOS = [
    { id: 'ilum', t: 'Iluminação', curto: 'Iluminação', secMin: 1.5, fp: 0.95, dr: false },
    { id: 'tug', t: 'Tomadas de uso geral (TUG)', curto: 'TUG', secMin: 2.5, fp: 1.0, dr: true },
    { id: 'tue', t: 'Uso específico (TUE)', curto: 'TUE', secMin: 2.5, fp: 1.0, dr: false },
    { id: 'motor', t: 'Motor / compressor', curto: 'Motor', secMin: 2.5, fp: 0.85, dr: false },
    { id: 'reserva', t: 'Reserva', curto: 'Reserva', secMin: 2.5, fp: 1.0, dr: false },
    { id: 'quadro', t: 'Quadro alimentado', curto: 'Quadro', secMin: 2.5, fp: 1.0, dr: false, interno: true }
  ];
  const ESQ_QUADRO = { tri: '3F+N+T', bi: 'F+F+N+T', mono: 'F+N+T' };
  const TENSOES = { '127/220': { fn: 127, ff: 220 }, '220/380': { fn: 220, ff: 380 } };
  const FASES = ['R', 'S', 'T'];

  function num(v, def) {
    if (typeof v === 'number') return isFinite(v) ? v : (def == null ? 0 : def);
    const s = String(v == null ? '' : v).trim().replace(/\s/g, '');
    if (!s) return def == null ? 0 : def;
    const n = Number(/,\d+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.'));
    return isFinite(n) ? n : (def == null ? 0 : def);
  }
  function esquema(id) { return ESQUEMAS.find(function (e) { return e.id === id; }) || ESQUEMAS[0]; }
  function tipo(id) { return TIPOS.find(function (t) { return t.id === id; }) || TIPOS[0]; }
  function tensao(q) { return TENSOES[q && q.tensao] || TENSOES['127/220']; }
  function fasesDisponiveis(q) { return q && q.ligacao === 'mono' ? ['R'] : q && q.ligacao === 'bi' ? ['R', 'S'] : FASES.slice(); }
  function isol(m) { return /epr|xlpe|hepr/i.test(m || '') ? 'EPR' : 'PVC'; }
  function metodo(m) { return /^d/i.test(m || '') ? 'D' : 'B1'; }
  function fct(temp, iso) {
    const t = FCT[iso]; const k = Math.min(60, Math.max(10, Math.round(num(temp, 30) / 5) * 5));
    return t[k] || 1;
  }
  function fca(n) { n = Math.max(1, Math.round(num(n, 1))); return n < FCA.length ? FCA[n] : FCA[FCA.length - 1]; }
  function ic(s, carregados, iso, met) {
    const i = SECOES.indexOf(s);
    return i < 0 ? 0 : IC[iso][met][i][carregados >= 3 ? 1 : 0];
  }
  function disjuntor(ip, min) { return DISJUNTORES.find(function (d) { return d >= ip && d >= (min || 0); }) || DISJUNTORES[DISJUNTORES.length - 1]; }

  /**
   * Disjuntor para a corrente de projeto ib. o: {tipo 'auto' | 'mini' | 'cm', curva, disparador, corrente (In fixado), irF (ajuste
   * térmico × In), imF (ajuste magnético), min (menor In), ikMin (corrente de falta mínima, para o ajuste magnético automático)}.
   * Devolve {tipo, In, ir (corrente que protege o cabo), im (disparo magnético), ia (disparo garantido), curva | disparador, irF, imF}.
   */
  function escolherDisjuntor(ib, o) {
    o = o || {};
    const inMan = num(o.corrente, 0), min = num(o.min, 0);
    let tipo = o.tipo === 'mini' || o.tipo === 'cm' ? o.tipo : 'auto';
    if (o.curva === 'CM') tipo = 'cm';
    if (tipo === 'auto') tipo = Math.max(inMan, ib, min) > 125 ? 'cm' : 'mini';
    if (tipo === 'mini' && Math.max(inMan, ib) > 125) tipo = 'cm';
    if (tipo === 'mini') {
      const In = inMan || MINI.find(function (d) { return d >= ib - 1e-9 && d >= min; }) || 125;
      const curva = CURVAS[o.curva] ? o.curva : 'C';
      const ia = CURVAS[curva][1] * In;
      return { tipo: 'mini', In: In, ir: In, irF: 1, im: ia, imF: CURVAS[curva][1], ia: ia, curva: curva, disparador: '', norma: 'NBR NM 60898' };
    }
    const dsp = DISPARADORES[o.disparador] ? o.disparador : 'TMD';
    const D = DISPARADORES[dsp];
    const In = inMan || CAIXA.find(function (d) { return d >= ib - 1e-9 && d >= min; }) || CAIXA[CAIXA.length - 1];
    let irF = num(o.irF, 0);
    if (irF > 0) irF = Math.min(1, Math.max(D.ir[0], irF));
    else irF = D.ir.find(function (f) { return f * In >= ib - 1e-9; }) || 1;
    const ir = irF * In;
    let imF = num(o.imF, 0);
    if (imF > 0) imF = Math.min(D.im[D.im.length - 1], Math.max(D.im[0], imF));
    else {
      // automático: o maior ajuste (melhor seletividade) que ainda dispara com a corrente de falta mínima
      const ops = D.im.slice().sort(function (a, b) { return b - a; });
      imF = ops[0];
      if (o.ikMin > 0 && isFinite(o.ikMin)) imF = ops.find(function (m) { return TOL_IM * m * (D.deIr ? ir : In) <= o.ikMin; }) || ops[ops.length - 1];
    }
    const im = imF * (D.deIr ? ir : In);
    return { tipo: 'cm', In: In, ir: ir, irF: irF, im: im, imF: imF, ia: TOL_IM * im, curva: '', disparador: dsp, norma: 'NBR IEC 60947-2' };
  }

  /** Corrente de falta fase-PE mínima no fim do circuito (TN, método convencional): Ik = 0,8 U0 S / (ρ (1 + m) L). */
  function ikMinimo(u0, s, pe, L, iso) {
    if (!(L > 0)) return Infinity;
    const fR = s >= 240 ? 1.25 : s >= 185 ? 1.2 : s >= 150 ? 1.15 : 1;
    return 0.8 * u0 * s / ((RHO_FALTA[iso] || RHO_FALTA.PVC) * fR * (1 + s / pe) * L);
  }
  /** Comprimento máximo protegido pelo disparo magnético (Lmax = 0,8 U0 S / (ρ (1 + m) Ia)). */
  function lmax(u0, s, pe, ia, iso) {
    const fR = s >= 240 ? 1.25 : s >= 185 ? 1.2 : s >= 150 ? 1.15 : 1;
    return 0.8 * u0 * s / ((RHO_FALTA[iso] || RHO_FALTA.PVC) * fR * (1 + s / pe) * ia);
  }

  function fmtN(v) { return String(Math.round(v * 100) / 100).replace('.', ','); }
  function fmtMil(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  /** Especificação do disjuntor (lista de materiais e resumo). */
  function textoDisj(d, polos, icc, curto) {
    if (!d) return '';
    if (d.tipo === 'cm') {
      const aj = 'Ir ' + fmtN(d.irF) + '×In = ' + fmtMil(d.ir) + ' A; Im ' + fmtN(d.imF) + '×' + (d.disparador === 'ELT' ? 'Ir' : 'In') + ' = ' + fmtMil(d.im) + ' A';
      return curto ? 'Caixa moldada ' + polos + 'P ' + d.In + ' A ' + d.disparador + ' (' + aj + ') - Icu ' + icc + ' kA'
        : 'Disjuntor em caixa moldada ' + polos + 'P ' + d.In + ' A, disparador ' + DISPARADORES[d.disparador].t + ' (' + aj + ') - Icu ' + icc + ' kA';
    }
    return curto ? 'Minidisjuntor ' + polos + 'P ' + d.In + ' A curva ' + d.curva + ' - Icn ' + icc + ' kA'
      : 'Disjuntor termomagnético (minidisjuntor DIN) ' + polos + 'P ' + d.In + ' A curva ' + d.curva + ' - Icn ' + icc + ' kA';
  }
  function idr(dj) { return IDR.find(function (v) { return v >= dj; }) || IDR[IDR.length - 1]; }
  /** PE pela tab. 58: S ≤ 16 → S; 16 < S ≤ 35 → 16; S > 35 → S/2 (seção comercial acima). */
  function secaoPE(s) {
    if (s <= 16) return s;
    if (s <= 35) return 16;
    return SECOES.find(function (x) { return x >= s / 2; }) || s;
  }
  function fmtSec(s) { return String(s).replace('.', ','); }

  /** "12x36 + 2x18", "4 x 100; 600", "1500" → [{qtd, w}] e a potência total. */
  function lerCargas(txt) {
    const itens = [];
    String(txt == null ? '' : txt).split(/[+;\n]+/).forEach(function (parte) {
      const p = parte.trim().toLowerCase().replace(/w$/, '').trim();
      if (!p) return;
      const m = p.match(/^(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)$/);
      if (m) itens.push({ qtd: num(m[1]), w: num(m[2]) });
      else if (/^\d+(?:[.,]\d+)?$/.test(p)) itens.push({ qtd: 1, w: num(p) });
    });
    return { itens: itens, p: itens.reduce(function (a, i) { return a + i.qtd * i.w; }, 0), valido: !String(txt || '').trim() || itens.length > 0 };
  }

  /** Eletroduto pelo conjunto de cabos [{s, iso}] (40% com 3 ou mais, 31% com 2, 53% com 1), a partir do mínimo adotado. */
  function eletroduto(cabos, minimo) {
    const area = cabos.reduce(function (a, c) { const d = DIAM_CABO[c.iso || 'PVC'][c.s] || 3.6; return a + Math.PI * d * d / 4; }, 0);
    const taxa = cabos.length >= 3 ? 0.40 : cabos.length === 2 ? 0.31 : 0.53;
    const i0 = Math.max(0, ELETRODUTOS.findIndex(function (x) { return x[0] === minimo; }));
    const e = ELETRODUTOS.slice(i0).find(function (x) { return Math.PI * x[1] * x[1] / 4 * taxa >= area; });
    return e ? e[0] : ELETRODUTOS[ELETRODUTOS.length - 1][0];
  }

  /** Espaço mínimo de reserva (em circuitos) pela tabela 59 da NBR 5410, para N circuitos efetivamente disponíveis. */
  function reservasExigidas(n) { return n <= 6 ? 2 : n <= 12 ? 3 : n <= 30 ? 4 : Math.ceil(0.15 * n - 1e-9); }

  /** Inclui os circuitos reserva que faltam (monofásicos, nas fases menos usadas pelas reservas). Devolve quantos incluiu. */
  function completarReservas(q) {
    if (!Array.isArray(q.circuitos)) q.circuitos = [];
    const efetivos = q.circuitos.filter(function (c) { return c.tipo !== 'reserva'; }).length;
    const falta = reservasExigidas(efetivos) - q.circuitos.filter(function (c) { return c.tipo === 'reserva'; }).length;
    const disp = fasesDisponiveis(q);
    for (let k = 0; k < falta; k++) {
      q.circuitos.push({ desc: 'Reserva', tipo: 'reserva', esquema: 'F+N+T', fases: disp[k % disp.length], cargas: '', fp: 1, comprimento: 10, agrupamento: 1, dr: false, secao: '', disjuntor: '' });
    }
    return Math.max(0, falta);
  }

  /** Condutores de um circuito na ordem do diagrama: fases, neutro e terra. */
  function condutores(c) {
    const e = esquema(c.esquema);
    return String(c.fases || '').split('').concat(e.n ? ['N'] : [], ['PE']);
  }

  /** Atribui as fases dos circuitos (exceto trifásicos) para equilibrar a carga: maiores primeiro, na fase/par menos carregado. */
  function balancear(q, opc) {
    const disp = fasesDisponiveis(q);
    const filhos = (opc && opc.filhos) || {};
    const carga = {}; disp.forEach(function (f) { carga[f] = 0; });
    const circ = (q.circuitos || []).map(function (c, i) {
      if (c.tipo === 'quadro') return { c: c, i: i, p: filhos[c.quadroId] ? filhos[c.quadroId].vaInst : 0 };
      return { c: c, i: i, p: lerCargas(c.cargas).p / (num(c.fp, tipo(c.tipo).fp) || 1) };
    });
    circ.filter(function (x) { return esquema(x.c.esquema).nf === 3; }).forEach(function (x) {
      x.c.fases = disp.length === 3 ? 'RST' : disp.join('');
      disp.forEach(function (f) { carga[f] += x.p / disp.length; });
    });
    circ.filter(function (x) { return esquema(x.c.esquema).nf < 3; }).sort(function (a, b) { return b.p - a.p || a.i - b.i; }).forEach(function (x) {
      const nf = Math.min(esquema(x.c.esquema).nf, disp.length);
      const ops = nf === 1 ? disp.map(function (f) { return [f]; })
        : disp.length === 3 ? [['R', 'S'], ['S', 'T'], ['T', 'R']] : [disp.slice(0, 2)];
      // a opção que deixa as fases mais iguais (menor soma dos quadrados das cargas)
      let melhor = null, nota = Infinity;
      ops.forEach(function (op) {
        const t = Object.assign({}, carga); op.forEach(function (f) { t[f] += x.p / op.length; });
        const v = disp.reduce(function (a, f) { return a + t[f] * t[f]; }, 0);
        if (v < nota * (1 - 1e-12)) { nota = v; melhor = op; }
      });
      x.c.fases = melhor.join('');
      melhor.forEach(function (f) { carga[f] += x.p / melhor.length; });
    });
    return q;
  }

  /** Fases válidas do circuito (as gravadas, se coerentes com o esquema e a ligação; senão as primeiras disponíveis). */
  function fasesCircuito(c, q) {
    const e = esquema(c.esquema), disp = fasesDisponiveis(q);
    const fs = String(c.fases || '').toUpperCase().split('').filter(function (f, i, a) { return disp.indexOf(f) >= 0 && a.indexOf(f) === i; });
    if (fs.length === e.nf) return fs.join('');
    return disp.slice(0, e.nf).join('');
  }

  /**
   * Dimensiona o quadro. Devolve {linhas, tot (W por fase), va (VA por fase), inst, dem, demVA, fd, iProj, alim, dg, dps, idr,
   * modulos, caixa, materiais, avisos}.
   */
  function dimensionar(q, opc) {
    q = q || {};
    opc = opc || {};
    const filhos = opc.filhos || {}, quadros = opc.quadros || {};
    const dvAcima = num(opc.dvAcima, 0);
    const V = tensao(q), disp = fasesDisponiveis(q);
    const isoC = isol(q.isolacaoCircuitos || 'PVC'), metC = metodo(q.metodo || 'B1');
    const ft = fct(q.temperatura, isoC);
    const dvMaxC = num(q.dvCircuito, 2), dvMaxT = num(q.dvTotal, 4);
    const fd = Math.min(1, Math.max(0.1, num(q.fd, 0.7)));
    const djMin = num(q.disjuntorMin, 10), condMin = q.condutoMin || '3/4"';
    const tn = !/^TT/i.test(q.aterramento || 'TN-S');
    const drG = q.drGeral || {}, drGeralAtivo = !!drG.ativo;
    const drModo = MODOS_DR.some(function (m) { return m.id === q.drModo; }) ? q.drModo : 'circuito';
    const avisos = [];
    const tot = { R: 0, S: 0, T: 0 }, va = { R: 0, S: 0, T: 0 }, vaRes = { R: 0, S: 0, T: 0 };

    // alimentador primeiro precisa das cargas: potências por fase
    const base = (q.circuitos || []).map(function (c, i) {
      if (c.tipo === 'quadro') return baseQuadro(c, i);
      const tp = tipo(c.tipo), e = esquema(c.esquema);
      const cg = lerCargas(c.cargas);
      if (!cg.valido) avisos.push({ nivel: 'erro', txt: 'Circuito ' + (i + 1) + ': cargas em formato inválido (use "12x36 + 2x18" ou a potência em W).' });
      if (e.nf > disp.length) avisos.push({ nivel: 'erro', txt: 'Circuito ' + (i + 1) + ': esquema ' + e.id + ' não cabe na ligação ' + (q.ligacao || 'tri') + '.' });
      const fs = fasesCircuito(c, q);
      const fp = Math.min(1, Math.max(0.5, num(c.fp, tp.fp)));
      const p = tp.id === 'reserva' ? 0 : cg.p;
      fs.split('').forEach(function (f) { tot[f] += p / fs.length; va[f] += p / fp / fs.length; if (tp.id === 'reserva') vaRes[f] += cg.p / fs.length; });
      return { c: c, i: i, tp: tp, e: e, cg: cg, fs: fs, fp: fp, p: p, prev: tp.id === 'reserva' ? cg.p : 0 };
    });
    /** Quadro alimentado por este: potência instalada e cargas por fase do próprio quadro, nas fases escolhidas aqui. */
    function baseQuadro(c, i) {
      const fq = quadros[c.quadroId], fr = filhos[c.quadroId];
      if (!fq || !fr) {
        avisos.push({ nivel: 'erro', txt: 'Circuito ' + (i + 1) + ': quadro alimentado não encontrado.' });
        return { c: c, i: i, tp: tipo('reserva'), e: esquema('F+N+T'), cg: lerCargas(''), fs: fasesCircuito({ esquema: 'F+N+T', fases: c.fases }, q), fp: 1, p: 0, orfao: true };
      }
      const e = esquema(ESQ_QUADRO[fq.ligacao] || '3F+N+T');
      if (e.nf > disp.length) avisos.push({ nivel: 'erro', txt: 'Circuito ' + (i + 1) + ': ' + fq.nome + ' é ' + (fq.ligacao === 'tri' ? 'trifásico' : 'bifásico') + ' e não cabe na ligação deste quadro.' });
      const fs = fasesCircuito({ esquema: e.id, fases: c.fases }, q);
      const fsF = fr.fases;
      fs.split('').forEach(function (f, k) {
        const fo = fsF.length === fs.length ? [fsF[k]] : fsF;
        fo.forEach(function (x) { tot[f] += fr.tot[x] / (fsF.length === fs.length ? 1 : fs.length); va[f] += fr.va[x] / (fsF.length === fs.length ? 1 : fs.length); });
      });
      return { c: c, i: i, tp: tipo('quadro'), e: e, cg: lerCargas(''), fs: fs, fp: fr.vaInst > 0 ? fr.inst / fr.vaInst : 1, p: fr.inst, fq: fq, fr: fr };
    }
    const inst = tot.R + tot.S + tot.T;
    const vaInst = va.R + va.S + va.T;
    const dem = inst * fd, demVA = vaInst * fd;

    // ---- alimentador
    const A = q.alimentador || {};
    const isoA = isol(A.isolacao || 'EPR'), metA = metodo(A.metodo || 'B1');
    const ftA = fct(q.temperatura, isoA);
    const carregA = q.ligacao === 'mono' ? 2 : 3;
    const kA = q.ligacao === 'tri' ? Math.sqrt(3) : 2;
    const vA = q.ligacao === 'mono' ? V.fn : V.ff;
    // corrente do alimentador: demandada da fase mais carregada, com a potência prevista das reservas (NBR 5410, nota da tab. 59)
    const vaA = { R: va.R + vaRes.R, S: va.S + vaRes.S, T: va.T + vaRes.T };
    const iA = q.ligacao === 'tri' ? Math.max.apply(null, disp.map(function (f) { return vaA[f]; })) * fd / V.fn
      : q.ligacao === 'bi' ? Math.max(vaA.R, vaA.S) * fd / V.fn : (vaA.R + vaA.S + vaA.T) * fd / V.fn;
    const LA = num(A.comprimento, 15);
    const faA = fca(A.agrupamento);
    const dvMaxA = Math.max(0.5, dvMaxT - dvMaxC - dvAcima);
    const QG = q.dg || {};
    const dgMan = num(QG.corrente, 0);
    let sA = null, djA = null, izA = 0, dvA = 0, icA = 0, ikA = Infinity;
    const sManA = num(A.secao, 0);
    /** Seção do alimentador para o disjuntor geral dado (ou o da corrente demandada). */
    function dimAlim(djFixo) {
      for (let k = 0; k < SECOES.length; k++) {
        const s = SECOES[k];
        if (sManA && s < sManA) continue;
        icA = ic(s, carregA, isoA, metA);
        const iz = icA * ftA * faA;
        const ik = ikMinimo(V.fn, s, secaoPE(s), LA, isoA);
        const dj = escolherDisjuntor(iA, { tipo: QG.tipo, curva: QG.curva, disparador: QG.disparador, irF: QG.ir, imF: QG.im, corrente: djFixo, ikMin: ik });
        const dv = kA * RHO * LA * iA / (s * (q.ligacao === 'tri' ? V.ff : vA)) * 100;
        sA = s; djA = dj; izA = iz; dvA = dv; ikA = ik;
        if (sManA || (iz >= iA && dj.ir <= iz && dv <= dvMaxA && (!tn || dj.ia <= ik))) break;
      }
    }
    dimAlim(dgMan);

    // ---- circuitos terminais
    const linhas = base.map(function (b) {
      if (b.fr) return linhaQuadro(b);
      const c = b.c, tp = b.tp, e = b.e;
      const nf = b.fs.length;
      const v = nf === 1 ? V.fn : V.ff;
      const tri = nf === 3;
      const res = tp.id === 'reserva';
      const ip = b.p > 0 ? (tri ? b.p / (Math.sqrt(3) * V.ff * b.fp) : b.p / (v * b.fp)) : 0;
      const fa = fca(c.agrupamento);
      const inl = ip / (ft * fa);
      const carreg = tri || (nf === 2 && e.n) ? 3 : 2;
      const k = tri ? Math.sqrt(3) : 2;
      const L = num(c.comprimento, 10);
      const secMin = Math.max(tp.secMin, num(c.secaoMin, 0));
      const sMan = num(c.secao, 0);
      const djMan = num(c.disjuntor, 0);
      const curvaC = c.curva || (tp.id === 'motor' ? 'D' : 'C');
      const drProprio = !res && !!c.dr;
      const comDr = drProprio || (!res && drGeralAtivo);   // seccionamento automático pelo DR do circuito, do grupo ou geral
      let s = null, iz = 0, dj = null, dv = 0, icv = 0, ik = Infinity;
      for (let kk = 0; kk < SECOES.length; kk++) {
        const ss = SECOES[kk];
        if (ss < (sMan || secMin)) continue;
        icv = ic(ss, carreg, isoC, metC);
        iz = icv * ft * fa;
        ik = ikMinimo(V.fn, ss, secaoPE(ss), L, isoC);
        dj = escolherDisjuntor(res ? 0 : ip, { curva: curvaC, disparador: c.disparador, corrente: djMan || (res ? (nf === 1 ? 16 : 25) : 0), min: djMin, ikMin: ik });
        dv = ip > 0 ? k * RHO * L * ip / (ss * (tri ? V.ff : v)) * 100 : 0;
        s = ss;
        if (sMan || res || (icv >= inl && dj.ir <= iz && dv <= dvMaxC && dv + dvA + dvAcima <= dvMaxT && (!tn || comDr || dj.ia <= ik))) break;
      }
      const n = b.i + 1;
      const okIk = res || !tn || dj.ia <= ik;
      if (!res && dj.ir > iz) avisos.push({ nivel: 'erro', txt: 'Circuito ' + n + ': disjuntor de ' + dj.ir + ' A acima da capacidade do cabo (' + iz.toFixed(1) + ' A).' });
      if (!res && dj.ir < ip) avisos.push({ nivel: 'erro', txt: 'Circuito ' + n + ': disjuntor de ' + dj.ir + ' A abaixo da corrente de projeto (' + ip.toFixed(1) + ' A).' });
      if (!okIk && !comDr) avisos.push({ nivel: 'erro', txt: 'Circuito ' + n + ': a corrente de falta mínima no fim do circuito (' + Math.round(ik) + ' A) não alcança o disparo magnético do disjuntor (' + Math.round(dj.ia) + ' A); comprimento máximo ' + lmax(V.fn, s, secaoPE(s), dj.ia, isoC).toFixed(0) + ' m — use DR, curva B, seção maior ou circuito mais curto.' });
      if (!okIk && comDr) avisos.push({ nivel: 'info', txt: 'Circuito ' + n + ': a falta mínima (' + Math.round(ik) + ' A) não alcança o disparo magnético (' + Math.round(dj.ia) + ' A); o seccionamento automático fica com o DR.' });
      if (!res && dv > dvMaxC + 1e-9) avisos.push({ nivel: 'aviso', txt: 'Circuito ' + n + ': queda de tensão de ' + dv.toFixed(2) + '% acima de ' + dvMaxC + '%.' });
      if (!res && b.p <= 0) avisos.push({ nivel: 'aviso', txt: 'Circuito ' + n + ': sem carga informada.' });
      if (!res && s > secMin && !sMan) avisos.push({ nivel: 'info', txt: 'Circuito ' + n + ': seção aumentada para ' + fmtSec(s) + ' mm² (capacidade de condução, queda de tensão ou corrente de falta mínima).' });
      const pe = secaoPE(s);
      const cabos = [];
      for (let kk = 0; kk < nf + (e.n ? 1 : 0); kk++) cabos.push({ s: s, iso: isoC });
      cabos.push({ s: pe, iso: isoC });
      // contagem do quadro de cargas: iluminação e tomadas por potência unitária
      const ilum = {}, tom = {};
      let tue = 0;
      b.cg.itens.forEach(function (it) {
        if (tp.id === 'ilum') ilum[it.w] = (ilum[it.w] || 0) + it.qtd;
        else if (tp.id === 'tug') tom[it.w] = (tom[it.w] || 0) + it.qtd;
        else tue += it.qtd * it.w;
      });
      return {
        n: n, desc: String(c.desc || '').trim() || (res ? 'Reserva' : 'Circuito ' + n), tipo: tp.id, esquema: e.id, nf: nf, neutro: e.n,
        fases: b.fs, fp: b.fp, p: b.p, va: b.p > 0 ? b.p / b.fp : 0, v: tri ? V.ff : v, ip: ip, fct: ft, fca: fa, inl: inl,
        s: s, sec: fmtSec(s), pe: pe, ic: icv, iz: iz, dj: dj.In, disj: dj, curva: dj.curva, ikMin: ik, okIk: okIk, lmax: res ? 0 : lmax(V.fn, s, pe, dj.ia, isoC),
        polos: nf, icc: num(q.iccCircuitos, 3), dr: drProprio, drIndiv: drProprio, drGrupo: null, grupoDr: drProprio ? String(c.grupoDr || '').trim() : '',
        idr: drProprio ? idr(dj.In) : 0, protDr: comDr, dv: dv, dvt: dv + dvA + dvAcima, L: L, iso: isoC,
        reserva: res, prev: b.prev || 0, metodo: metC, conduto: String(c.conduto || '').trim() || eletroduto(cabos, condMin), ilum: ilum, tom: tom, tue: tue,
        fw: (function () { const o = { R: 0, S: 0, T: 0 }; b.fs.split('').forEach(function (f) { o[f] += b.p / nf; }); return o; })()
      };
    });
    /** Linha do quadro alimentado: cabo, disjuntor e queda do alimentador calculados no próprio quadro. */
    function linhaQuadro(b) {
      const fq = b.fq, fr = b.fr, A2 = fr.alim, n = b.i + 1, nf = b.fs.length;
      const fw = { R: 0, S: 0, T: 0 };
      b.fs.split('').forEach(function (f, k) { fw[f] = fr.fases.length === nf ? fr.tot[fr.fases[k]] : fr.inst / nf; });
      return {
        n: n, desc: fq.nome + (fq.descricao ? ' - ' + fq.descricao : ''), tipo: 'quadro', quadroId: fq.id, quadroNome: fq.nome, esquema: b.e.id, nf: nf, neutro: true,
        fases: b.fs, fp: b.fp, p: b.p, va: fr.vaInst, v: nf === 1 ? V.fn : V.ff, ip: A2.i, fct: A2.ft, fca: A2.fa, inl: A2.inl,
        s: A2.s, sec: fmtSec(A2.s), pe: A2.pe, ic: A2.ic, iz: A2.iz, dj: fr.dg.corrente, disj: fr.dg, curva: fr.dg.curva, polos: nf, icc: fr.dg.icc,
        ikMin: A2.ikMin, okIk: fr.dg.okIk, lmax: fr.dg.lmax,
        dr: false, drIndiv: false, drGrupo: null, grupoDr: '', idr: 0, protDr: false, dv: A2.dv, dvt: A2.dv + dvA + dvAcima, L: A2.L, iso: A2.iso, reserva: false, metodo: A2.metodo, conduto: A2.conduto,
        ilum: {}, tom: {}, tue: 0, fw: fw, alimTexto: A2.texto, isolacaoTxt: A2.isolacaoTxt
      };
    }

    // seletividade: o disjuntor geral fica acima do maior disjuntor dos circuitos (a seção do alimentador acompanha)
    const maiorDj = linhas.reduce(function (a, l) { return l.reserva ? a : Math.max(a, l.dj); }, 0);
    if (!dgMan && djA.In <= maiorDj) {
      const djSel = DISJUNTORES.find(function (d) { return d > maiorDj; }) || DISJUNTORES[DISJUNTORES.length - 1];
      dimAlim(djSel);
      avisos.push({ nivel: 'info', txt: 'Disjuntor geral elevado para ' + djA.In + ' A, acima do maior disjuntor dos circuitos (' + maiorDj + ' A), para a seletividade.' });
      linhas.forEach(function (l) { l.dvt = l.dv + dvA + dvAcima; });
    } else if (dgMan && dgMan <= maiorDj) {
      avisos.push({ nivel: 'aviso', txt: 'Disjuntor geral de ' + dgMan + ' A não é maior que o maior disjuntor dos circuitos (' + maiorDj + ' A): sem seletividade.' });
    }
    if (djA.ir > izA) avisos.push({ nivel: 'erro', txt: 'Alimentador: disjuntor geral ' + (djA.tipo === 'cm' ? 'ajustado em Ir ' + djA.ir + ' A' : 'de ' + djA.In + ' A') + ' acima da capacidade do cabo (' + izA.toFixed(0) + ' A).' });
    if (djA.ir < iA) avisos.push({ nivel: 'erro', txt: 'Disjuntor geral ' + (djA.tipo === 'cm' ? '(Ir ' + djA.ir + ' A)' : 'de ' + djA.In + ' A') + ' abaixo da corrente demandada (' + iA.toFixed(1) + ' A).' });
    if (tn && djA.ia > ikA) avisos.push({ nivel: 'erro', txt: 'Alimentador: a corrente de falta mínima no quadro (' + Math.round(ikA) + ' A) não alcança o disparo magnético do disjuntor geral (' + Math.round(djA.ia) + ' A) — ajuste o magnético (TMA/eletrônico), aumente a seção ou use DR.' });
    const nfA = q.ligacao === 'mono' ? 1 : q.ligacao === 'bi' ? 2 : 3;
    const peA = secaoPE(sA);
    const caboA = [];
    for (let k = 0; k < nfA + 1; k++) caboA.push({ s: sA, iso: isoA });
    caboA.push({ s: peA, iso: isoA });
    const alim = {
      i: iA, s: sA, n: sA, pe: peA, nf: nfA, iz: izA, ic: icA, ft: ftA, fa: faA, inl: iA / (ftA * faA), dv: dvA, L: LA, iso: isoA, metodo: metA,
      isolacaoTxt: isoA === 'EPR' ? 'EPR 90°C 0,6/1kV' : 'PVC 70°C 450/750V',
      conduto: String(A.conduto || '').trim() || eletroduto(caboA, condMin),
      fiacao: nfA + '#' + fmtSec(sA) + '(' + fmtSec(sA) + ')' + fmtSec(peA) + 'mm²',
      texto: (nfA === 1 ? '' : nfA) + 'F#' + fmtSec(sA) + ' + N#' + fmtSec(sA) + ' + PE#' + fmtSec(peA) + ' mm²'
    };
    const dg = Object.assign({}, djA, { corrente: djA.In, polos: nfA, icc: num(QG.icc, 10), curva: djA.curva, ikMin: ikA, okIk: !tn || djA.ia <= ikA, lmax: lmax(V.fn, sA, peA, djA.ia, isoA) });
    alim.ikMin = ikA;

    // desequilíbrio entre fases (instalada)
    const vals = disp.map(function (f) { return tot[f]; });
    const mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals);
    const deseq = mx > 0 && disp.length > 1 ? (mx - mn) / mx * 100 : 0;
    if (deseq > 20) avisos.push({ nivel: 'aviso', txt: 'Desequilíbrio de ' + deseq.toFixed(1) + '% entre as fases: use "Balancear fases".' });

    // ---- circuitos reserva (NBR 5410, tab. 59)
    const nEfetivos = linhas.filter(function (l) { return !l.reserva; }).length, nReservas = linhas.length - nEfetivos;
    const reservas = { efetivos: nEfetivos, previstas: nReservas, exigidas: reservasExigidas(nEfetivos), potencia: linhas.reduce(function (a, l) { return a + (l.prev || 0); }, 0) };
    if (nReservas < reservas.exigidas) avisos.push({ nivel: 'aviso', txt: 'Reservas: ' + nEfetivos + ' circuitos efetivos exigem ' + reservas.exigidas + ' reservas (NBR 5410, tab. 59); há ' + nReservas + ' — use "Completar reservas".' });

    // ---- DR por grupo de circuitos e DR geral (AltoQi: Proteção IDR do quadro)
    const gruposDr = gruposDeDr(linhas, drModo, avisos);
    const drGeral = drGeralAtivo ? dimensionarDrGeral(drG, iA, dg, nfA, linhas, avisos) : null;
    // ordem do unifilar (AltoQi): os circuitos sem grupo e, no fim, cada grupo protegido reunido
    const ordemDesenho = linhas.map(function (l, i) { return l.drGrupo ? -1 : i; }).filter(function (i) { return i >= 0; });
    gruposDr.forEach(function (gr) { gr.linhas.forEach(function (l) { ordemDesenho.push(linhas.indexOf(l)); }); });

    // ---- DPS, DR, módulos e quadro
    const dpsAtivo = !q.dps || q.dps.ativo !== false;
    const nDps = dpsAtivo ? nfA + 1 : 0;
    const dps = { ativo: dpsAtivo, qtd: nDps, classe: (q.dps && q.dps.classe) || 'II', uc: num(q.dps && q.dps.uc, 275), imax: num(q.dps && q.dps.imax, 20) };
    const nIdr = linhas.filter(function (l) { return l.drIndiv; });
    const extras = num(q.modulosExtras, 0);
    const modulos = (dg.tipo === 'mini' ? nfA : 0) + nDps + extras + linhas.reduce(function (a, l) { return a + (l.disj && l.disj.tipo === 'cm' ? 0 : l.polos); }, 0) +
      nIdr.reduce(function (a, l) { return a + (l.nf + (l.neutro ? 1 : 0) <= 2 ? 2 : 4); }, 0) +
      gruposDr.reduce(function (a, gr) { return a + (gr.rele ? 0 : gr.polos); }, 0) + (drGeral && !drGeral.rele ? drGeral.polos : 0);
    const reserva = Math.max(0, num(q.reservaModulos, 20));
    const caixa = QUADROS_DIN.find(function (m) { return m >= modulos * (1 + reserva / 100); }) || QUADROS_DIN[QUADROS_DIN.length - 1];

    return {
      linhas: linhas, tot: tot, va: va, inst: inst, vaInst: vaInst, dem: dem, demVA: demVA, fd: fd, deseq: deseq,
      iProj: iA, alim: alim, dg: dg, dps: dps, modulos: modulos, caixa: caixa, tensao: V, fases: disp, avisos: avisos, dvAcima: dvAcima, tn: tn, reservas: reservas,
      drModo: drModo, gruposDr: gruposDr, drGeral: drGeral, ordemDesenho: ordemDesenho,
      materiais: materiais(q, linhas, dg, dps, caixa, gruposDr, drGeral)
    };
  }

  /** Polos do IDR: bipolar (fase + neutro ou duas fases) ou tetrapolar (3 fases + neutro). */
  function polosDr(nFases, neutro) { return nFases + (neutro ? 1 : 0) <= 2 ? 2 : 4; }

  /**
   * Grupos de DR (AltoQi "Por grupo de circuitos"): no automático, os circuitos com DR nas mesmas fases (e com ou sem neutro) dividem um
   * IDR, abrindo outro grupo quando o IDR passaria de 125 A (circuito sozinho fica com o seu próprio IDR); no manual, os grupos
   * escolhidos (G1, G2…; sem grupo = IDR do próprio circuito). A corrente do IDR é ≥ a maior soma das correntes de projeto por fase dos
   * circuitos do grupo e ≥ o maior disjuntor deles.
   */
  function gruposDeDr(linhas, modo, avisos) {
    const cand = linhas.filter(function (l) { return l.dr && !l.reserva && l.tipo !== 'quadro'; });
    const brutos = [];
    if (modo === 'auto') {
      const porChave = {};
      cand.forEach(function (l) {
        const k = l.fases + (l.neutro ? '+N' : '');
        let gs = porChave[k];
        if (!gs) { gs = porChave[k] = [[]]; brutos.push(gs); }
        let atual = gs[gs.length - 1];
        if (atual.length && correnteGrupo(atual.concat([l])).req > IDR[IDR.length - 1]) { atual = []; gs.push(atual); }
        atual.push(l);
      });
      const lista = [];
      brutos.forEach(function (gs) { gs.forEach(function (m) { if (m.length > 1) lista.push(m); }); });
      lista.sort(function (a, b) { return a[0].n - b[0].n; });
      return lista.map(function (m, i) { return montarGrupo('G' + (i + 1), m, avisos); });
    }
    if (modo === 'manual') {
      const porNome = {}, ordem = [];
      cand.forEach(function (l) {
        const k = l.grupoDr.toUpperCase().replace(/^G?/, 'G');
        if (!l.grupoDr) return;
        if (!porNome[k]) { porNome[k] = []; ordem.push(k); }
        porNome[k].push(l);
      });
      ordem.sort(function (a, b) { return a.localeCompare(b, 'pt', { numeric: true }); });
      return ordem.map(function (k) { return montarGrupo(k, porNome[k], avisos); });
    }
    return [];
  }
  function correnteGrupo(membros) {
    const fase = { R: 0, S: 0, T: 0 };
    membros.forEach(function (l) { l.fases.split('').forEach(function (f) { fase[f] += l.ip; }); });
    const maxFase = Math.max(fase.R, fase.S, fase.T), maxDj = Math.max.apply(null, membros.map(function (l) { return l.dj; }));
    return { fase: fase, maxFase: maxFase, maxDj: maxDj, req: Math.max(maxFase, maxDj) };
  }
  function montarGrupo(nome, membros, avisos) {
    const c = correnteGrupo(membros);
    const fases = ['R', 'S', 'T'].filter(function (f) { return membros.some(function (l) { return l.fases.indexOf(f) >= 0; }); }).join('');
    const neutro = membros.some(function (l) { return l.neutro; });
    const In = IDR.find(function (v) { return v >= c.req - 1e-9; });
    const gr = { id: nome, nome: nome, linhas: membros, membros: membros.map(function (l) { return l.n; }), fases: fases, neutro: neutro, polos: polosDr(fases.length, neutro),
      iFase: c.fase, maxFase: c.maxFase, maxDj: c.maxDj, req: c.req, In: In || Math.ceil(c.req), rele: !In, sens: 30 };
    if (!In) avisos.push({ nivel: 'erro', txt: 'DR do grupo ' + nome + ': ' + c.req.toFixed(1) + ' A passa do maior IDR (' + IDR[IDR.length - 1] + ' A) — divida o grupo.' });
    membros.forEach(function (l) { l.drGrupo = nome; l.drIndiv = false; l.idr = gr.In; });
    return gr;
  }

  /**
   * DR geral (a montante, no barramento principal): corrente ≥ a do quadro (fase mais carregada) e ≥ a do disjuntor geral (AltoQi);
   * sensibilidade e tipo automáticos — com DR nos circuitos, 300 mA seletivo (tipo S, retardo da NBR NM 61008) para a seletividade;
   * sem eles, 30 mA instantâneo, protegendo todos os circuitos. Acima de 125 A: relé DR com transformador toroidal.
   */
  function dimensionarDrGeral(o, iA, dg, nfA, linhas, avisos) {
    const jus = linhas.some(function (l) { return l.dr; });
    const sens = num(o.sens, 0) || (jus ? 300 : 30);
    const seletivo = o.tipo === 'S' ? true : o.tipo === 'G' ? false : jus;
    const req = Math.max(iA, dg.corrente || 0);
    const man = num(o.corrente, 0);
    const auto = IDR.find(function (v) { return v >= req - 1e-9; });
    const In = man || auto || 0;
    const rele = !In;
    const polos = polosDr(nfA, true);
    const r = { ativo: true, sens: sens, seletivo: seletivo, req: req, In: In, polos: polos, rele: rele, jusante: jus,
      texto: rele ? 'Relé DR com transformador toroidal - ' + sens + ' mA' + (seletivo ? ' (retardo, seletivo)' : '')
        : 'IDR ' + polos + 'P ' + In + ' A - ' + sens + ' mA' + (seletivo ? ' tipo S (seletivo)' : '') };
    if (man && man < req - 1e-9) avisos.push({ nivel: 'erro', txt: 'DR geral de ' + man + ' A abaixo da corrente do quadro / disjuntor geral (' + req.toFixed(1) + ' A).' });
    if (rele) avisos.push({ nivel: 'info', txt: 'DR geral: acima de ' + IDR[IDR.length - 1] + ' A não há IDR DIN — relé diferencial residual com transformador toroidal atuando no disjuntor geral (bobina de abertura) ou bloco DR acoplado.' });
    if (jus && (!seletivo || sens < 90)) avisos.push({ nivel: 'aviso', txt: 'DR geral e DRs dos circuitos sem seletividade: use no geral DR seletivo (tipo S) com sensibilidade de pelo menos 3 × 30 mA (ex.: 300 mA S).' });
    if (!jus && sens > 30) avisos.push({ nivel: 'aviso', txt: 'DR geral de ' + sens + ' mA não substitui o DR de 30 mA exigido pela NBR 5410 (5.1.3.2.2) nos circuitos de banheiros, cozinhas, lavanderias, áreas de serviço, garagens e áreas externas.' });
    return r;
  }

  function materiais(q, linhas, dg, dps, caixa, grupos, drGeral) {
    const lista = [];
    const montagem = q.montagem === 'embutir' ? 'de embutir' : 'de sobrepor';
    const barr = dg.polos === 3 ? 'trifásico' : dg.polos === 2 ? 'bifásico' : 'monofásico';
    const placa = dg.tipo === 'cm' || linhas.some(function (l) { return l.disj && l.disj.tipo === 'cm'; });
    lista.push({ desc: 'Quadro de distribuição ' + montagem + ', barramento ' + barr + ' + N + PE isolados, trilho DIN ' + caixa + ' módulos' + (placa ? ', placa de montagem para disjuntor em caixa moldada' : ''), qtd: '1' });
    lista.push({ desc: textoDisj(dg, dg.polos, dg.icc) + ' (geral)', qtd: '1' });
    const djs = {}, ordem = {};
    linhas.forEach(function (l) {
      const k = textoDisj(l.disj, l.polos, l.icc);
      djs[k] = (djs[k] || 0) + 1; ordem[k] = [l.disj.tipo === 'cm' ? 1 : 0, l.polos, l.dj];
    });
    Object.keys(djs).sort(function (a, b) { const x = ordem[a], y = ordem[b]; return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || a.localeCompare(b); })
      .forEach(function (k) { lista.push({ desc: k, qtd: String(djs[k]) }); });
    if (drGeral) lista.push({ desc: drGeral.rele ? drGeral.texto + ' (DR geral)' : 'Interruptor diferencial residual (IDR) ' + drGeral.polos + 'P ' + drGeral.In + ' A - ' + drGeral.sens + ' mA' + (drGeral.seletivo ? ' tipo S' : '') + ' (DR geral)', qtd: '1' });
    const drs = {};
    const soma = function (k) { drs[k] = (drs[k] || 0) + 1; };
    linhas.filter(function (l) { return l.drIndiv; }).forEach(function (l) { soma(polosDr(l.nf, l.neutro) + 'P ' + l.idr + ' A - 30 mA'); });
    (grupos || []).forEach(function (gr) { soma(gr.polos + 'P ' + gr.In + ' A - 30 mA'); });
    Object.keys(drs).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10) || parseInt(a.split(' ')[1], 10) - parseInt(b.split(' ')[1], 10); })
      .forEach(function (k) { lista.push({ desc: 'Interruptor diferencial residual (IDR) ' + k, qtd: String(drs[k]) }); });
    if (dps.ativo) lista.push({ desc: 'DPS classe ' + dps.classe + ' ' + dps.uc + ' V - ' + dps.imax + ' kA (' + (dps.qtd - 1 === 3 ? 'R, S, T' : dps.qtd - 1 === 2 ? 'R, S' : 'R') + ' e N)', qtd: String(dps.qtd) });
    String(q.itensExtras || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (s) {
      const m = s.match(/^(\d+)\s*[x×-]\s*(.+)$/);
      lista.push(m ? { desc: m[2], qtd: m[1] } : { desc: s, qtd: '1' });
    });
    lista.push({ desc: 'Barramento pente, barra de neutro e barra de terra', qtd: '1 cj' });
    return lista;
  }

  /** Quadro novo: um QDG trifásico 127/220 V com circuitos de exemplo editáveis. */
  function novo() {
    return {
      nome: 'QDG', descricao: 'Quadro de distribuição geral', clienteId: '', obra: '', endereco: '', data: '',
      tensao: '127/220', ligacao: 'tri', aterramento: 'TN-S', cores: { R: 'Preto', S: 'Vermelho', T: 'Marrom', N: 'Azul-claro', PE: 'Verde-amarelo' }, temperatura: 30, metodo: 'B1', isolacaoCircuitos: 'PVC',
      fd: 0.7, dvCircuito: 2, dvTotal: 4, iccCircuitos: 3, disjuntorMin: 10, condutoMin: '3/4"', montagem: 'sobrepor', reservaModulos: 20, modulosExtras: 0, itensExtras: '',
      alimentador: { comprimento: 15, secao: '', isolacao: 'EPR', metodo: 'B1', conduto: '', agrupamento: 1 },
      dg: { corrente: '', icc: 10, curva: 'C', tipo: 'auto', disparador: 'TMD', ir: '', im: '' },
      dps: { ativo: true, classe: 'II', uc: 275, imax: 20 },
      drGeral: { ativo: false, sens: '', tipo: '', corrente: '' }, drModo: 'circuito',
      circuitos: [
        { desc: 'Iluminação', tipo: 'ilum', esquema: 'F+N+T', fases: '', cargas: '8x18', fp: 0.95, comprimento: 15, agrupamento: 1, dr: false },
        { desc: 'Tomadas de uso geral', tipo: 'tug', esquema: 'F+N+T', fases: '', cargas: '6x100', fp: 1, comprimento: 15, agrupamento: 1, dr: true },
        { desc: 'Reserva', tipo: 'reserva', esquema: 'F+N+T', fases: '', cargas: '', fp: 1, comprimento: 10, agrupamento: 1, dr: false },
        { desc: 'Reserva', tipo: 'reserva', esquema: 'F+N+T', fases: '', cargas: '', fp: 1, comprimento: 10, agrupamento: 1, dr: false }
      ]
    };
  }

  /* ------------------------------------------------------------ projeto com mais de um quadro */

  // dados da obra (comuns a todos os quadros) e dados de cada quadro
  const GLOBAIS = ['clienteId', 'obra', 'endereco', 'data', 'tensao', 'aterramento', 'cores', 'temperatura', 'metodo', 'isolacaoCircuitos',
    'dvCircuito', 'dvTotal', 'iccCircuitos', 'disjuntorMin', 'condutoMin', 'desenhista'];
  const DO_QUADRO = ['nome', 'descricao', 'origem', 'ligacao', 'fd', 'montagem', 'reservaModulos', 'modulosExtras', 'itensExtras', 'alimentador', 'dg', 'dps', 'drGeral', 'drModo', 'circuitos'];

  function uid() { return 'q' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }
  function copia(o) { return JSON.parse(JSON.stringify(o)); }

  /** Quadro novo (só os dados do quadro). */
  function novoQuadro(nome, descricao) {
    const b = novo(), q = { id: uid() };
    DO_QUADRO.forEach(function (k) { if (b[k] !== undefined) q[k] = copia(b[k]); });
    q.nome = nome || 'QD-1'; q.descricao = descricao == null ? 'Quadro de distribuição' : descricao; q.origem = '';
    return q;
  }

  /** Projeto novo: dados da obra e um QDG. */
  function novoProjeto() {
    const b = novo(), p = {};
    GLOBAIS.forEach(function (k) { if (b[k] !== undefined) p[k] = copia(b[k]); });
    p.quadros = [novoQuadro('QDG', 'Quadro de distribuição geral')];
    return p;
  }

  /** Dados do quadro com os da obra (o objeto que dimensionar() e os desenhos usam); os circuitos são os mesmos (não copiados). */
  function mesclar(p, q) {
    const o = {};
    GLOBAIS.forEach(function (k) { if (p[k] !== undefined) o[k] = p[k]; });
    return Object.assign(o, q);
  }

  /** Esquema e fases das linhas dos quadros alimentados, conforme a origem de cada quadro; inclui as que faltam e tira as que sobram. */
  function sincronizar(p) {
    const porId = {};
    p.quadros.forEach(function (q) { porId[q.id] = q; });
    p.quadros.forEach(function (q) {
      if (q.origem && (!porId[q.origem] || q.origem === q.id)) q.origem = '';
    });
    // sem ciclos: subindo pela origem não se volta ao próprio quadro
    p.quadros.forEach(function (q) {
      let x = q.origem, n = 0;
      while (x && n++ < 64) { if (x === q.id) { q.origem = ''; break; } x = porId[x] ? porId[x].origem : ''; }
    });
    p.quadros.forEach(function (q) {
      if (!Array.isArray(q.circuitos)) q.circuitos = [];
      q.circuitos = q.circuitos.filter(function (c) { return c.tipo !== 'quadro' || (porId[c.quadroId] && porId[c.quadroId].origem === q.id); });
    });
    p.quadros.forEach(function (f) {
      if (!f.origem) return;
      const pai = porId[f.origem];
      let c = pai.circuitos.find(function (x) { return x.tipo === 'quadro' && x.quadroId === f.id; });
      if (!c) { c = { tipo: 'quadro', quadroId: f.id, fases: '' }; pai.circuitos.push(c); }
      c.esquema = ESQ_QUADRO[f.ligacao] || '3F+N+T';
      c.desc = f.nome;
    });
    return p;
  }

  /** Registro antigo (um quadro só, dados no próprio registro) vira projeto; completa os campos que faltam. */
  function normalizar(p) {
    if (!p) return novoProjeto();
    const b = novo();
    if (!Array.isArray(p.quadros)) {
      const q = {};
      DO_QUADRO.forEach(function (k) { if (p[k] !== undefined) { q[k] = p[k]; delete p[k]; } });
      q.id = uid(); q.origem = '';
      p.quadros = [q];
    }
    GLOBAIS.forEach(function (k) { if (p[k] === undefined && b[k] !== undefined) p[k] = copia(b[k]); });
    p.quadros.forEach(function (q) {
      if (!q.id) q.id = uid();
      DO_QUADRO.forEach(function (k) {
        if (q[k] === undefined) q[k] = k === 'circuitos' ? [] : k === 'origem' ? '' : copia(b[k]);
        else if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) Object.keys(b[k]).forEach(function (j) { if (q[k][j] === undefined) q[k][j] = b[k][j]; });
      });
    });
    return sincronizar(p);
  }

  /** Quadros abaixo de um (os que ele alimenta, direta ou indiretamente). */
  function descendentes(p, id) {
    const out = [];
    const busca = function (x) { p.quadros.forEach(function (q) { if (q.origem === x && out.indexOf(q.id) < 0) { out.push(q.id); busca(q.id); } }); };
    busca(id);
    return out;
  }

  /**
   * Dimensiona todos os quadros: primeiro os alimentados (as cargas sobem para a origem), depois a queda de tensão acumulada desce
   * da origem (repetido até estabilizar). Devolve {porQuadro: {id: resultado}, ordem (da origem para os alimentados), pai, quadros}.
   */
  function dimensionarProjeto(p) {
    normalizar(p);
    const Q = {}, pai = {};
    p.quadros.forEach(function (q) { Q[q.id] = mesclar(p, q); pai[q.id] = q.origem || ''; });
    const prof = function (id) { let n = 0, x = pai[id]; while (x && n < 64) { n++; x = pai[x]; } return n; };
    const ids = p.quadros.map(function (q) { return q.id; });
    const deBaixo = ids.slice().sort(function (a, b) { return prof(b) - prof(a) || ids.indexOf(a) - ids.indexOf(b); });
    let res = {}, dvAcima = {};
    for (let it = 0; it <= p.quadros.length + 1; it++) {
      res = {};
      deBaixo.forEach(function (id) { res[id] = dimensionar(Q[id], { filhos: res, quadros: Q, dvAcima: dvAcima[id] || 0 }); });
      const novoDv = {};
      deBaixo.slice().reverse().forEach(function (id) { novoDv[id] = pai[id] ? (novoDv[pai[id]] || 0) + res[pai[id]].alim.dv : 0; });
      const mudou = ids.some(function (id) { return Math.abs((dvAcima[id] || 0) - novoDv[id]) > 1e-9; });
      dvAcima = novoDv;
      if (!mudou) break;
    }
    ids.forEach(function (id) {
      if (!pai[id]) { res[id].origem = null; return; }
      const l = res[pai[id]].linhas.find(function (x) { return x.quadroId === id; });
      res[id].origem = { id: pai[id], nome: Q[pai[id]].nome, n: l ? l.n : null };
    });
    const ordem = ids.slice().sort(function (a, b) { return prof(a) - prof(b) || ids.indexOf(a) - ids.indexOf(b); });
    return { porQuadro: res, ordem: ordem, pai: pai, quadros: Q };
  }

  /** Balanceia as fases de um quadro do projeto (os quadros alimentados entram com a potência deles). */
  function balancearQuadro(p, id) {
    const r = dimensionarProjeto(p);
    const q = p.quadros.find(function (x) { return x.id === id; });
    if (q) balancear(mesclar(p, q), { filhos: r.porQuadro });
    return p;
  }

  App.QuadroCalc = {
    SECOES: SECOES, DISJUNTORES: DISJUNTORES, MINI: MINI, CAIXA: CAIXA, CURVAS: CURVAS, DISPARADORES: DISPARADORES, ESQUEMAS: ESQUEMAS, TIPOS: TIPOS, TENSOES: TENSOES, ELETRODUTOS: ELETRODUTOS,
    IDR: IDR, SENS_DR: SENS_DR, MODOS_DR: MODOS_DR,
    num: num, lerCargas: lerCargas, esquema: esquema, tipo: tipo, fasesDisponiveis: fasesDisponiveis, fasesCircuito: fasesCircuito,
    condutores: condutores, balancear: balancear, dimensionar: dimensionar, eletroduto: eletroduto, secaoPE: secaoPE, idr: idr,
    disjuntor: disjuntor, reservasExigidas: reservasExigidas, completarReservas: completarReservas, escolherDisjuntor: escolherDisjuntor, ikMinimo: ikMinimo, lmax: lmax, textoDisj: textoDisj, fca: fca, fct: fct, ic: ic, fmtSec: fmtSec, novo: novo,
    GLOBAIS: GLOBAIS, DO_QUADRO: DO_QUADRO, ESQ_QUADRO: ESQ_QUADRO, novoQuadro: novoQuadro, novoProjeto: novoProjeto, mesclar: mesclar,
    sincronizar: sincronizar, normalizar: normalizar, descendentes: descendentes, dimensionarProjeto: dimensionarProjeto, balancearQuadro: balancearQuadro
  };
})(window.App);
