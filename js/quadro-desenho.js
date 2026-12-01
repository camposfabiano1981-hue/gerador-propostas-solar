/*
 * Desenho dos quadros elétricos numa folha A1 (841 × 594 mm), no padrão do AltoQi: quadro de cargas, resumo da demanda,
 * diagrama unifilar (circuitos na horizontal), diagrama multifilar no formato do AltoQi Builder (barramentos R-S-T-N-PE,
 * cada condutor ligado ao seu barramento, DR em série com fase e neutro, PE de cada circuito até a barra PE), notas, lista de
 * materiais do quadro e carimbo. O desenho é uma lista de primitivas em mm (linhas, polilinhas com bulge, círculos, discos,
 * retângulos cheios e textos com altura de maiúscula e alinhamento do AutoCAD), da qual saem a tela (SVG), o PDF e o DXF.
 * Projeto com mais de um quadro: uma folha por quadro (montarProjeto), o PDF com uma página por folha e o DXF com as folhas lado a lado;
 * o quadro alimentado aparece no de origem como circuito em verde, com o símbolo de quadro, e o seu alimentador indica a origem.
 * Com quadros subordinados, a primeira folha é o unifilar geral (montarGeral), como o "com quadros subordinados" do AltoQi: cada
 * quadro alimentado desenhado igual ao de origem, com todos os circuitos, à direita da linha que o alimenta, recursivamente.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const PRETO = '0,0,0', VERM = '220,0,0', ROXO = '128,0,160', VERDE = '0,140,0', CIANO = '0,150,220', AZUL = '0,0,190', BRANCO = '255,255,255';
  const FOLHA = { w: 841, h: 594 };
  const LARG = 0.62; // largura média de um caractere em alturas de maiúscula (Arial/Helvetica)

  function br(v, nd) {
    const n = Number(v) || 0;
    return n.toLocaleString('pt-BR', { minimumFractionDigits: nd || 0, maximumFractionDigits: nd || 0 });
  }
  function dec(v, nd) { return (Number(v) || 0).toFixed(nd).replace('.', ','); }
  function largTexto(s, h) { return String(s).length * h * LARG; }

  /* ------------------------------------------------------------ grupo de primitivas */

  function Grupo() { this.itens = []; this.c = PRETO; this.k = 'QD-GERAL'; }
  Grupo.prototype.cor = function (c) { this.c = c || PRETO; return this; };
  Grupo.prototype.camada = function (k) { this.k = k; return this; };
  Grupo.prototype.add = function (o) { o.c = o.c || this.c; o.k = this.k; this.itens.push(o); return this; };
  Grupo.prototype.ln = function (x1, y1, x2, y2, w) { return this.add({ t: 'p', p: [[x1, y1, 0], [x2, y2, 0]], w: w || 0 }); };
  Grupo.prototype.pl = function (pts, w, fechado) {
    return this.add({ t: 'p', p: pts.map(function (q) { return [q[0], q[1], q[2] || 0]; }), w: w || 0, f: !!fechado });
  };
  Grupo.prototype.ret = function (x0, y0, x1, y1, w) { return this.pl([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], w, true); };
  Grupo.prototype.cheio = function (x0, y0, x1, y1, cor) {
    return this.add({ t: 'f', x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), c: cor || BRANCO });
  };
  Grupo.prototype.circ = function (x, y, r, w) { return this.add({ t: 'c', x: x, y: y, r: r, w: w || 0 }); };
  Grupo.prototype.disco = function (x, y, r) { return this.add({ t: 'd', x: x, y: y, r: r }); };
  Grupo.prototype.txt = function (x, y, s, h, j, rot) {
    if (s == null || s === '') return this;
    return this.add({ t: 'x', x: x, y: y, s: String(s), h: h, j: j || 'BL', r: rot || 0 });
  };
  /** Texto que não passa da largura: diminui a altura até caber. */
  Grupo.prototype.txtCabe = function (x, y, s, h, j, larg) {
    const w = largTexto(s, h) * 1.18;   // folga: maiúsculas e acentos são mais largos que a média
    return this.txt(x, y, s, w > larg && larg > 0 ? h * larg / w : h, j);
  };
  Grupo.prototype.tracejado = function (pts, w, tr, esp) {
    tr = tr || 1.2; esp = esp || 0.7;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!L) continue;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      for (let s = 0; s < L; s += tr + esp) {
        const e = Math.min(L, s + tr);
        this.ln(a[0] + ux * s, a[1] + uy * s, a[0] + ux * e, a[1] + uy * e, w);
      }
    }
    return this;
  };
  Grupo.prototype.tabela = function (x0, y0, cols, linhas, rh, h, alinh) {
    const W = cols.reduce(function (a, b) { return a + b; }, 0);
    this.ret(x0, y0 - rh * linhas.length, x0 + W, y0, 0.25);
    for (let i = 1; i < linhas.length; i++) this.ln(x0, y0 - rh * i, x0 + W, y0 - rh * i);
    let x = x0;
    cols.slice(0, -1).forEach(function (cw) { x += cw; this.ln(x, y0, x, y0 - rh * linhas.length); }, this);
    linhas.forEach(function (row, i) {
      const yc = y0 - rh * i - rh / 2;
      let xx = x0;
      row.forEach(function (v, j) {
        const cw = cols[j], a = alinh ? alinh[j] : 'C';
        if (a === 'L') this.txtCabe(xx + h * 0.5, yc, v, h, 'ML', cw - h);
        else if (a === 'R') this.txtCabe(xx + cw - h * 0.5, yc, v, h, 'MR', cw - h);
        else this.txtCabe(xx + cw / 2, yc, v, h, 'MC', cw - h * 0.6);
        xx += cw;
      }, this);
    }, this);
    return y0 - rh * linhas.length;
  };

  /** Caixa envolvente aproximada (textos pela largura média). */
  function caixa(itens) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const inc = function (x, y) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    itens.forEach(function (o) {
      if (o.t === 'p') o.p.forEach(function (q) { inc(q[0], q[1]); });
      else if (o.t === 'c' || o.t === 'd') { inc(o.x - o.r, o.y - o.r); inc(o.x + o.r, o.y + o.r); } else if (o.t === 'f') { inc(o.x0, o.y0); inc(o.x1, o.y1); } else if (o.t === 'x') {
        const w = largTexto(o.s, o.h), hz = o.j[1], vt = o.j[0];
        if (o.r) { inc(o.x - o.h, o.y - w / 2); inc(o.x + o.h, o.y + w / 2); return; }
        const xa = hz === 'L' ? o.x : hz === 'C' ? o.x - w / 2 : o.x - w;
        const ya = vt === 'B' ? o.y : vt === 'M' ? o.y - o.h / 2 : o.y - o.h;
        inc(xa, ya); inc(xa + w, ya + o.h);
      }
    });
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  }

  /** Coloca o grupo na região [x0, y0, x1, y1] da folha, reduzindo para caber (e ampliando só até smax, se dado). al: 'TL' | 'TC' | 'C'. */
  function encaixar(dest, g, reg, al, smax) {
    const b = caixa(g.itens);
    if (!isFinite(b.x0)) return 1;
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    const s = Math.min(smax || 1, (reg[2] - reg[0]) / bw, (reg[3] - reg[1]) / bh);
    const dx = (al === 'TC' || al === 'C' ? reg[0] + ((reg[2] - reg[0]) - bw * s) / 2 : reg[0]) - b.x0 * s;
    const dy = (al === 'C' ? reg[1] + ((reg[3] - reg[1]) - bh * s) / 2 : reg[3] - bh * s) - b.y0 * s;
    g.itens.forEach(function (o) {
      const t = Object.assign({}, o);
      if (o.t === 'p') { t.p = o.p.map(function (q) { return [q[0] * s + dx, q[1] * s + dy, q[2]]; }); t.w = o.w * s; } else if (o.t === 'f') { t.x0 = o.x0 * s + dx; t.x1 = o.x1 * s + dx; t.y0 = o.y0 * s + dy; t.y1 = o.y1 * s + dy; } else { t.x = o.x * s + dx; t.y = o.y * s + dy; if (o.r != null && o.t !== 'x') t.r = o.r * s; if (o.t === 'x') t.h = o.h * s; if (o.w) t.w = o.w * s; }
      dest.push(t);
    });
    return s;
  }

  function titulo(g, x, y, t, sub) {
    g.txt(x, y, t, 5.0, 'BC');
    const w = String(t).length * 5.0 * 0.8;
    g.ln(x - w / 2, y - 1.5, x + w / 2, y - 1.5, 0.3);
    if (sub) g.txt(x, y - 6.5, sub, 3.0, 'BC');
  }

  /* ------------------------------------------------------------ quadro de cargas */

  function quadroCargas(q, d) {
    const g = new Grupo().camada('QD-QUADRO-CARGAS');
    const L = d.linhas;
    const pIlum = {}, pTom = {};
    L.forEach(function (l) { Object.keys(l.ilum).forEach(function (w) { pIlum[w] = 1; }); Object.keys(l.tom).forEach(function (w) { pTom[w] = 1; }); });
    const wIlum = Object.keys(pIlum).map(Number).sort(function (a, b) { return a - b; });
    const wTom = Object.keys(pTom).map(Number).sort(function (a, b) { return a - b; });
    const fs = d.fases;
    const cols = [], cab = [];
    const col = function (w, t) { cols.push(w); cab.push(t); };
    col(11, 'Circuito'); col(52, 'Descrição'); col(15, 'Esquema'); col(11, 'Método|de inst.'); col(11, 'Tensão|(V)');
    const iIlum = cols.length; wIlum.forEach(function (w) { col(9, String(w)); });
    const iTom = cols.length; wTom.forEach(function (w) { col(9, String(w)); });
    col(13, 'TUE|(W)'); col(15, 'Pot. total|(VA)'); col(15, 'Pot. total|(W)'); col(11, 'Fases');
    fs.forEach(function (f) { col(14, 'Pot. ' + f + '|(W)'); });
    col(9, 'FCT'); col(9, 'FCA'); col(11, "In'|(A)"); col(11, 'Ip|(A)'); col(12, 'Seção|(mm²)'); col(10, 'Ic|(A)'); col(10, 'Icc|(kA)');
    col(14, 'Disj.|(A)'); col(11, 'Curva|/disparo'); col(12, 'Ik mín|(A)'); col(12, 'DR|(A)'); col(13, 'dV parc.|(%)'); col(13, 'dV total|(%)');
    const W = cols.reduce(function (a, b) { return a + b; }, 0);
    const h = 1.8, rh = 5.4, x0 = 0, y0 = 0;
    const f0 = function (v) { return v ? br(v) : '-'; };
    const lin = L.map(function (c) {
      const r = [String(c.n), c.reserva && c.prev ? c.desc + ' (prevista ' + br(c.prev) + ' W)' : c.desc, c.reserva ? '-' : c.esquema, c.metodo, String(c.v)];
      wIlum.forEach(function (w) { r.push(c.ilum[w] ? String(c.ilum[w]) : ''); });
      wTom.forEach(function (w) { r.push(c.tom[w] ? String(c.tom[w]) : ''); });
      r.push(f0(c.tue), f0(c.va), f0(c.p), c.fases);
      fs.forEach(function (f) { r.push(f0(c.fw[f])); });
      r.push(dec(c.fct, 2), dec(c.fca, 2), c.p ? dec(c.inl, 1) : '-', c.p ? dec(c.ip, 1) : '-', c.sec, br(c.ic), String(c.icc),
        c.disj && c.disj.tipo === 'cm' ? c.dj + ' (Ir ' + br(c.disj.ir) + ')' : String(c.dj), c.disj ? (c.disj.tipo === 'cm' ? c.disj.disparador : c.disj.curva) : '',
        c.reserva || !isFinite(c.ikMin) ? '-' : br(c.ikMin),
        c.dr ? String(c.idr) + (c.drGrupo ? ' ' + c.drGrupo : '') : '-', c.p ? dec(c.dv, 2) : '-', c.p ? dec(c.dvt, 2) : '-');
      return r;
    });
    const tot = ['TOTAL', '', '', '', ''];
    wIlum.forEach(function (w) { tot.push(String(L.reduce(function (a, c) { return a + (c.ilum[w] || 0); }, 0))); });
    wTom.forEach(function (w) { tot.push(String(L.reduce(function (a, c) { return a + (c.tom[w] || 0); }, 0))); });
    tot.push(br(L.reduce(function (a, c) { return a + c.tue; }, 0)), br(d.vaInst), br(d.inst), fs.join('+'));
    fs.forEach(function (f) { tot.push(br(d.tot[f])); });
    while (tot.length < cols.length) tot.push('');
    lin.push(tot);
    titulo(g, W / 2, 6, 'QUADRO DE CARGAS (' + (q.nome || 'QD') + ')');
    const yh = y0 - 2 * rh, yb = yh - rh * lin.length;
    g.ret(x0, yb, x0 + W, y0, 0.3);
    g.ln(x0, yh, x0 + W, yh);
    const grupos = [[iIlum, wIlum.length, 'Ilum. (W)'], [iTom, wTom.length, 'Tomadas (W)']];
    const dentroGrupo = function (j) { return grupos.some(function (gr) { return gr[1] && j > gr[0] && j < gr[0] + gr[1]; }); };
    const ehGrupo = function (j) { return grupos.some(function (gr) { return gr[1] && j >= gr[0] && j < gr[0] + gr[1]; }); };
    let x = x0;
    cols.forEach(function (cw, j) {
      if (j) g.ln(x, dentroGrupo(j) ? y0 - rh : y0, x, yb);
      const partes = cab[j].split('|');
      if (ehGrupo(j)) g.txt(x + cw / 2, yh + rh / 2, cab[j], h, 'MC');
      else partes.forEach(function (p, k) { g.txtCabe(x + cw / 2, y0 - rh + (partes.length - 1) * 1.25 - k * 2.5, p, h, 'MC', cw - 0.8); });
      x += cw;
    });
    grupos.forEach(function (gr) {
      if (!gr[1]) return;
      const xa = x0 + cols.slice(0, gr[0]).reduce(function (a, b) { return a + b; }, 0);
      const wg = cols.slice(gr[0], gr[0] + gr[1]).reduce(function (a, b) { return a + b; }, 0);
      g.ln(xa, y0 - rh, xa + wg, y0 - rh);
      g.txtCabe(xa + wg / 2, y0 - rh / 2, gr[2], h, 'MC', wg - 0.8);
    });
    lin.forEach(function (row, i) {
      const yc = yh - rh * i - rh / 2;
      g.ln(x0, yh - rh * (i + 1), x0 + W, yh - rh * (i + 1));
      let xx = x0;
      row.forEach(function (v, j) {
        if (v !== '') {
          if (j === 1) g.txtCabe(xx + 1, yc, v, h, 'ML', cols[j] - 2);
          else g.txtCabe(xx + cols[j] / 2, yc, v, h, 'MC', cols[j] - 0.8);
        }
        xx += cols[j];
      });
    });
    return g;
  }

  function resumo(q, d) {
    const g = new Grupo().camada('QD-QUADRO-CARGAS');
    g.txt(0, 3, 'RESUMO DA DEMANDA', 4.0, 'BL');
    const fs = d.fases;
    const tensao = d.tensao.fn + '/' + d.tensao.ff + ' V';
    const linhas = [
      ['Potência instalada', br(d.inst) + ' W'],
      ['Fator de demanda (FD)', dec(d.fd, 2)],
      ['Potência demandada', br(d.dem) + ' W (' + br(d.demVA) + ' VA)'],
      ['Corrente demandada (fase mais carregada)', dec(d.iProj, 1) + ' A'],
      ['Correntes nas fases (instalada)', fs.map(function (f) { return f + '=' + dec(d.va[f] / d.tensao.fn, 1); }).join('  ') + ' A'],
      ['Desequilíbrio entre fases', dec(d.deseq, 1) + ' %'],
      ['Disjuntor geral', d.dg.tipo === 'cm' ? 'Caixa moldada ' + d.dg.polos + 'P ' + d.dg.corrente + ' A ' + d.dg.disparador + ' - Icu ' + d.dg.icc + ' kA (NBR IEC 60947-2)'
        : 'Minidisjuntor ' + d.dg.polos + 'P ' + d.dg.corrente + ' A curva ' + d.dg.curva + ' - Icn ' + d.dg.icc + ' kA (NBR NM 60898)'],
      ['Ajustes do disjuntor geral', d.dg.tipo === 'cm' ? 'Ir ' + dec(d.dg.irF, 2).replace(/,?0+$/, '') + '×In = ' + br(d.dg.ir) + ' A; Im ' + dec(d.dg.imF, 1).replace(/,0$/, '') + '×' + (d.dg.disparador === 'ELT' ? 'Ir' : 'In') + ' = ' + br(d.dg.im) + ' A'
        : 'Térmico In ' + d.dg.corrente + ' A; magnético curva ' + d.dg.curva + ' (' + App.QuadroCalc.CURVAS[d.dg.curva][0] + '-' + App.QuadroCalc.CURVAS[d.dg.curva][1] + '×In)'],
      ['Falta fase-PE mínima no quadro', isFinite(d.dg.ikMin) ? br(d.dg.ikMin) + ' A' + (d.tn ? (d.dg.okIk ? ' >= disparo ' : ' < disparo ') + br(d.dg.ia) + ' A' : ' (esquema TT: DR)') : '-'],
      ['Alimentador', d.alim.texto + ' - ' + d.alim.isolacaoTxt + ' - ø' + d.alim.conduto],
      ['Queda de tensão no alimentador', dec(d.alim.dv, 2) + ' % (' + br(d.alim.L, 1) + ' m)'],
      ['Tensão / esquema de aterramento', tensao + ' - ' + (q.aterramento || 'TN-S')],
      ['Alimentado por', d.origem ? d.origem.nome + (d.origem.n ? ' (circuito ' + d.origem.n + ')' : '') : 'Padrão de entrada (medição)'],
      ['DR geral (montante)', d.drGeral ? d.drGeral.texto : 'Não'],
      ['DR dos circuitos', (d.gruposDr || []).length ? (d.gruposDr || []).map(function (gr) { return gr.nome + ' ' + gr.polos + 'P ' + gr.In + ' A (' + gr.membros.join(', ') + ')'; }).join('; ')
        : d.linhas.some(function (l) { return l.drIndiv; }) ? 'IDR 30 mA por circuito' : '-'],
      ['Circuitos reserva (NBR 5410, tab. 59)', d.reservas.previstas + ' de ' + d.reservas.exigidas + ' exigidas (' + d.reservas.efetivos + ' circuitos)' +
        (d.reservas.potencia > 0 ? ' - ' + br(d.reservas.potencia) + ' W no alimentador' : '')]
    ];
    g.tabela(0, 0, [66, 74], linhas, 5.4, 1.9, ['L', 'L']);
    return g;
  }

  /**
   * Marca do condutor no eletroduto (NBR 5444): fase — traço cortando a linha; neutro — traço cortando a linha com a bandeira no
   * alto, voltada para a esquerda; retorno — traço só acima da linha; proteção (terra) — "T" apoiado na linha.
   */
  function marcaFio(g, x, y, k, a) {
    a = a || 1.6;
    g.cor(k === 'N' ? CIANO : k === 'T' ? VERDE : PRETO);
    if (k === 'T') { g.ln(x, y, x, y + a, 0.25); g.ln(x - 0.7, y + a, x + 0.7, y + a, 0.25); } else if (k === 'R') g.ln(x, y, x, y + a, 0.25);
    else {
      g.ln(x, y - a, x, y + a, 0.25);
      if (k === 'N') g.ln(x - 0.9, y + a, x, y + a, 0.25);
    }
    g.cor(PRETO);
  }

  function legenda(q) {
    const g = new Grupo().camada('QD-LEGENDA');
    g.txt(0, 3, 'LEGENDA', 4.0, 'BL');
    [['F', 'Condutor fase'], ['N', 'Condutor neutro'], ['T', 'Condutor de proteção (terra / PE)']].forEach(function (p, k) {
      const y = -6 - k * 6;
      g.ln(-0.5, y, 5.5, y); marcaFio(g, 2.5, y, p[0]); g.txt(10, y, p[1], 2.0, 'ML');
    });
    const y0 = -26;
    simbDisj(g, 0, y0, 3); g.txt(10, y0, 'Disjuntor termomagnético (um traço por polo: 1P, 2P, 3P)', 2.0, 'ML');
    simbDR(g, 0.5, y0 - 6.5, 7, 4); g.txt(10, y0 - 6.5, 'Interruptor diferencial residual (IDR): 30 mA nos circuitos e grupos', 2.0, 'ML');
    g.cor(PRETO).disco(4, y0 - 13, 0.5); g.txt(10, y0 - 13, 'Ligação ao barramento', 2.0, 'ML');
    terra(g, 4, y0 - 17.5, 0.9); g.txt(10, y0 - 19.5, 'Aterramento', 2.0, 'ML');
    const t = [(q.aterramento || 'TN-S') + ' - ' + (q.tensao || '127/220') + ' V', 'Método de instalação ' + (q.metodo || 'B1') + ' (eletroduto)',
      'FCT pela temperatura ambiente (' + (q.temperatura || 30) + ' °C); FCA pelo nº de', 'circuitos no mesmo eletroduto (NBR 5410)'];
    t.forEach(function (s, k) { g.txt(0, y0 - 28 - k * 4.6, s, 2.0, 'BL'); });
    return g;
  }

  /** Disjuntor no unifilar: contatos, arco e um traço no alto do arco por polo (1P, 2P, 3P), como no AltoQi. */
  function simbDisj(g, x, y, polos) {
    g.cor(VERM).circ(x + 0.5, y, 0.5).circ(x + 7.5, y, 0.5).pl([[x + 1, y, -0.55], [x + 7, y, 0]], 0.25);
    const n = Math.max(1, Math.min(4, polos || 1));
    for (let k = 0; k < n; k++) { const xt = x + 4 + (k - (n - 1) / 2) * 0.75; g.ln(xt, y + 0.9, xt, y + 2.5, 0.2); }
    g.cor(PRETO);
  }
  /** DR no unifilar (AltoQi): caixa vermelha com "DR", o botão de teste (⊓) em cima, a corrente acima e, se dado, um texto embaixo. */
  function simbDR(g, x, y, w, h, corr, sub) {
    const xc = x + w / 2, yt = y + h / 2, yb = y - h / 2;
    g.cheio(x, yb, x + w, yt, BRANCO);
    g.cor(VERM).ret(x, yb, x + w, yt, 0.25).txt(xc, y, 'DR', 1.5, 'MC')
      .ln(xc - 0.45, yt, xc - 0.45, yt + 1.5, 0.2).ln(xc + 0.45, yt, xc + 0.45, yt + 1.5, 0.2).ln(xc - 0.9, yt + 1.5, xc + 0.9, yt + 1.5, 0.2).cor(PRETO);
    if (corr) g.txt(xc, yt + 2.1, corr, 1.6, 'BC');
    if (sub) g.txt(xc, yb - 0.6, sub, 1.4, 'TC');
  }
  function terra(g, x, y, esc) {
    const s = esc || 1;
    g.ln(x, y, x, y - 3 * s); g.ln(x - 2.5 * s, y - 3 * s, x + 2.5 * s, y - 3 * s); g.ln(x - 1.7 * s, y - 4.2 * s, x + 1.7 * s, y - 4.2 * s); g.ln(x - 0.9 * s, y - 5.4 * s, x + 0.9 * s, y - 5.4 * s);
  }

  /* ------------------------------------------------------------ diagrama unifilar (padrão AltoQi) */

  /** Símbolo de quadro no unifilar (AltoQi): retângulo em pé com a diagonal do canto de cima à esquerda ao de baixo à direita. */
  function simbQuadro(g, x, y) {
    g.ret(x, y - 4, x + 4.5, y + 4, 0.25).ln(x, y + 4, x + 4.5, y - 4, 0.2);
  }
  function QC() { return App.QuadroCalc; }

  /**
   * Rótulos do disjuntor no padrão AltoQi: a capacidade de interrupção antes do símbolo ("3 kA") e, depois, a curva
   * ("Curva C") no minidisjuntor ou o disparador e os ajustes Ir/Im na caixa moldada. x0: início do símbolo; x: depois do símbolo.
   */
  function rotDisj(g, x, xc, y, dj, icc, x0) {
    g.txt(x0 - 0.6, y + 1.0, icc + ' kA', 1.5, 'BR');
    if (dj && dj.tipo === 'cm') {
      g.txt(x, y + 1.2, dj.disparador, 1.5, 'BL');
      g.txt(xc, y - 1.2, 'Ir ' + br(dj.ir) + ' A / Im ' + br(dj.im) + ' A', 1.4, 'TC');
    } else if (dj && dj.curva) g.txt(x, y + 1.2, 'Curva ' + dj.curva, 1.5, 'BL');
  }

  /*
   * Unifilar no padrão do AltoQi Builder. O contorno tracejado do quadro envolve o disjuntor geral, o DPS, o barramento e os
   * disjuntores (e DR) dos circuitos; o nome do quadro fica em verde acima do contorno e as potências (W e VA) dentro, no canto
   * de cima. Fora do contorno, em cada circuito: as marcas dos condutores com a seção, o cabo e o eletroduto embaixo da linha, a
   * potência e as fases no fim e o número com a descrição. Posições em relação ao barramento (xb):
   */
  const UN = { dg: -40, dps: -20, drg: -14, cx0: -50, cx1: 41, dj: 12, dr: 31, marca: 46, cabo: 60, fim: 152, dx: 140, gdr: 1.5, gsub: 9, gdj: 16 };
  // grupo de DR (AltoQi): o DR sai do barramento (gdr) para um barramento secundário (gsub), de onde saem os disjuntores do grupo (gdj)

  /** Ordem das linhas no unifilar: os circuitos sem grupo de DR e, no fim, cada grupo reunido (como no AltoQi). */
  function ordemUnifilar(d) { return d.ordemDesenho || d.linhas.map(function (_, i) { return i; }); }

  function cabo(iso) { return iso === 'EPR' ? 'Unipolar - EPR (90°C)' : 'Unipolar - PVC (70°C)'; }
  function marcas(c) {
    const ks = [];
    for (let k = 0; k < c.nf; k++) ks.push('F');
    if (c.neutro) ks.push('N');
    ks.push('T');
    return ks;
  }

  /**
   * Começo da linha de um circuito no barramento (xb) — ou, no grupo de DR, no barramento secundário do grupo —: ligação, disjuntor,
   * DR do próprio circuito e as marcas dos condutores com a seção.
   */
  function inicioCircuito(g, c, xb, y) {
    const x0 = c.drGrupo ? xb + UN.gsub : xb, xd = c.drGrupo ? xb + UN.gdj : xb + UN.dj;
    g.disco(x0, y, 0.5); g.ln(x0, y, xd, y); simbDisj(g, xd, y, c.polos);
    g.txt(xd + 4, y + 3.2, c.dj + ' A', 1.8, 'BC'); rotDisj(g, xd + 8.5, xd + 4, y, c.disj, c.icc, xd);
    let x = xd + 8;
    if (c.drIndiv) {
      g.ln(x, y, xb + UN.dr, y); simbDR(g, xb + UN.dr, y, 7, 4, c.idr + ' A');
      x = xb + UN.dr + 7;
    }
    if (!c.reserva) {
      const ks = marcas(c), xm = xb + UN.marca;
      ks.forEach(function (k, j) { marcaFio(g, xm + j * 2.2, y, k); });
      g.txt(xm + (ks.length - 1) * 1.1, y - 2.6, c.sec, 1.6, 'TC');
    }
    return x;
  }

  /** Linha completa do circuito (sem quadros subordinados): termina na descrição ou, no quadro alimentado, no símbolo do quadro. */
  function linhaCircuito(g, c, xb, y) {
    const x = inicioCircuito(g, c, xb, y);
    g.ln(x, y, xb + UN.fim, y);
    if (!c.reserva) {
      g.txt(xb + UN.cabo, y - 1.0, cabo(c.iso), 1.7, 'TL');
      if (c.tipo === 'quadro') g.txt(xb + UN.cabo, y - 3.6, 'ø' + c.conduto + '(PVC)', 1.6, 'TL');
    }
    g.txt(xb + UN.fim - 1, y + 0.8, '(' + br(c.p) + ' W)', 1.7, 'BR'); g.txt(xb + UN.fim - 1, y - 0.8, c.fases, 1.6, 'TR');
    if (c.tipo === 'quadro') {
      simbQuadro(g, xb + UN.fim + 1, y);
      g.cor(VERDE).txt(xb + UN.fim + 8, y, c.n + ' - ' + c.desc.toUpperCase(), 1.9, 'ML').cor(PRETO);
    } else g.txt(xb + UN.fim + 2, y, c.n + ' (' + c.desc.toUpperCase() + ')', 1.9, 'ML');
  }

  /** Cabo do alimentador entre a origem e o quadro (marcas, seção, fases e, embaixo, o cabo e o eletroduto), como no AltoQi. */
  function caboAlimentador(g, xm, y, nf, sec, fases, isoTxt, conduto, xt) {
    const ks = [];
    for (let k = 0; k < nf; k++) ks.push('F');
    ks.push('N', 'T');
    ks.forEach(function (k, j) { marcaFio(g, xm + j * 2.2, y, k); });
    g.txt(xm + (ks.length - 1) * 1.1, y - 2.6, sec, 1.6, 'TC');
    g.txt(xm + (ks.length - 1) * 2.2 + 1.6, y + 0.8, fases, 1.6, 'BL');
    g.txt(xt, y - 5.0, 'Unipolar - Cobre - ' + isoTxt, 1.6, 'TL');
    g.txt(xt, y - 7.6, 'ø' + conduto + '(PVC)', 1.6, 'TL');
  }

  /**
   * Corpo do quadro: contorno (cx: {topo, base}), disjuntor geral e DPS na entrada (yA), barramento com o aterramento e as linhas dos
   * circuitos (ys). sub(c, y, i): desenha a continuação da linha de um quadro alimentado (unifilar com quadros subordinados).
   */
  function corpoQuadro(g, q, d, xb, yA, ys, cx, sub) {
    const L = d.linhas;
    g.tracejado([[xb + UN.cx0, cx.base], [xb + UN.cx1, cx.base], [xb + UN.cx1, cx.topo], [xb + UN.cx0, cx.topo], [xb + UN.cx0, cx.base]], 0.3, 2.5, 1.2);
    g.cor(VERDE).txt(xb + UN.cx0 + 1, cx.topo + 1.5, (q.nome || 'QD') + (q.descricao ? ' (' + q.descricao + ')' : ''), 2.4, 'BL').cor(PRETO);
    g.txt(xb + UN.cx0 + 1.5, cx.topo - 1.2, '(' + br(d.inst) + ' W)', 1.7, 'TL');
    g.txt(xb + UN.cx0 + 1.5, cx.topo - 3.6, '(' + br(d.vaInst) + ' VA)', 1.7, 'TL');
    // disjuntor geral, DPS e (a critério do projetista) o DR geral a montante, depois do DPS
    const xg = xb + UN.dg;
    simbDisj(g, xg, yA, d.dg.polos);
    g.txt(xg + 4, yA + 3.2, d.dg.corrente + ' A', 1.8, 'BC'); rotDisj(g, xg + 8.5, xg + 4, yA, d.dg, d.dg.icc, xg);
    if (d.drGeral) {
      const G = d.drGeral;
      g.ln(xg + 8, yA, xb + UN.drg, yA);
      simbDR(g, xb + UN.drg, yA, 5.5, 6, G.rele ? 'Relé DR' : G.In + ' A', G.sens + ' mA' + (G.seletivo ? ' - S' : ''));
      g.ln(xb + UN.drg + 5.5, yA, xb, yA);
    } else g.ln(xg + 8, yA, xb, yA);
    g.disco(xb, yA, 0.5);
    if (d.dps.ativo) {
      const xd = xb + UN.dps;
      g.ln(xd, yA, xd, yA - 12); g.ret(xd - 2, yA - 18, xd + 2, yA - 12, 0.25); g.pl([[xd, yA - 13], [xd - 1, yA - 14.5], [xd + 1, yA - 15.5], [xd, yA - 17]], 0.2);
      g.ln(xd, yA - 18, xd, yA - 23); terra(g, xd, yA - 23, 1);
      g.txt(xd - 3, yA - 14.5, 'DPS ' + d.dps.qtd + 'x' + d.dps.uc + 'V - ' + d.dps.imax + 'kA', 1.7, 'MR'); g.txt(xd - 3, yA - 17.5, '#10 mm²', 1.7, 'MR');
    }
    // barramento (do primeiro circuito ao aterramento)
    const ord = ordemUnifilar(d);
    const yTopoB = Math.max(yA, ys.length ? ys[0] : yA) + 7;
    g.ln(xb, yTopoB, xb, cx.base + 4, 0.6);
    terra(g, xb, cx.base + 4, 0.9);
    // grupos de DR: do barramento, o DR (no meio do grupo) e o barramento secundário com os disjuntores do grupo
    (d.gruposDr || []).forEach(function (gr) {
      const yg = ord.map(function (i, k) { return gr.linhas.indexOf(L[i]) >= 0 ? ys[k] : null; }).filter(function (y) { return y != null; });
      if (!yg.length) return;
      const n = yg.length, yd = n === 1 ? yg[0] : (yg[Math.floor(n / 2) - 1] + yg[Math.floor(n / 2)]) / 2;
      g.disco(xb, yd, 0.5); g.ln(xb, yd, xb + UN.gdr, yd);
      simbDR(g, xb + UN.gdr, yd, 5.5, 6, gr.In + ' A', gr.nome);
      g.ln(xb + UN.gdr + 5.5, yd, xb + UN.gsub, yd);
      if (n > 1) g.ln(xb + UN.gsub, yg[0], xb + UN.gsub, yg[n - 1], 0.35);
    });
    ord.forEach(function (i, k) {
      const c = L[i];
      if (sub && c.tipo === 'quadro' && sub(c, ys[k], k)) return;
      linhaCircuito(g, c, xb, ys[k]);
    });
  }

  /** Origem do alimentador (à esquerda): o símbolo do quadro de origem (ou MED) com o nome em verde, o disjuntor do circuito no quadro de origem e o cabo. */
  function entrada(g, q, d, xb, yA) {
    const A = d.alim, x0 = xb - 113;
    simbQuadro(g, x0, yA);
    g.cor(VERDE).txt(x0 + 2.25, yA + 5.2, d.origem ? d.origem.nome : 'MED', 2.4, 'BC').cor(PRETO);
    g.txt(x0, yA + 15.5, d.origem ? 'Alimentado pelo ' + d.origem.nome + (d.origem.n ? ' (circuito ' + d.origem.n + ')' : '') : 'Alimentado pelo padrão de entrada', 2.0, 'BL');
    g.txt(x0, yA + 12, A.texto, 1.8, 'BL');
    if (d.origem) {
      // o disjuntor que protege o alimentador fica no quadro de origem (o mesmo do circuito de lá), logo depois do símbolo
      const xd = x0 + 12;
      g.ln(x0 + 4.5, yA, xd, yA); simbDisj(g, xd, yA, d.dg.polos);
      g.txt(xd + 4, yA + 3.2, d.dg.corrente + ' A', 1.8, 'BC'); rotDisj(g, xd + 8.5, xd + 4, yA, d.dg, d.dg.icc, xd);
      g.ln(xd + 8, yA, xb + UN.dg, yA);
    } else g.ln(x0 + 4.5, yA, xb + UN.dg, yA);
    caboAlimentador(g, x0 + 30, yA, A.nf, QC().fmtSec(A.s), d.fases.join('+'), A.isolacaoTxt, A.conduto, x0 + 21);
  }

  /** Unifilar de um quadro (sem quadros subordinados: o quadro alimentado termina no símbolo, como no AltoQi). */
  function unifilar(q, d) {
    const g = new Grupo().camada('QD-UNIFILAR');
    const n = d.linhas.length, passo = 12.6, yA = 412, xb = 115;
    titulo(g, 210, 456, 'DIAGRAMA UNIFILAR - ' + (q.nome || 'QD'), 'SEM ESCALA');
    const ys = ordemUnifilar(d).map(function (i, k) { return 433 - k * passo; });
    const base = Math.min(433 - (n - 1) * passo - 10, d.dps.ativo ? yA - 31 : yA - 10);
    entrada(g, q, d, xb, yA);
    corpoQuadro(g, q, d, xb, yA, ys, { topo: 444, base: base });
    return g;
  }

  /* ------------------------------------------------------------ unifilar geral (com quadros subordinados) */

  /**
   * Medidas do bloco de um quadro no unifilar geral, em distâncias para baixo a partir do alto do bloco: as linhas dos circuitos (o
   * quadro alimentado ocupa a altura do seu próprio bloco, com a linha na entrada dele), a entrada do disjuntor geral (meio do
   * barramento), o contorno e a altura total.
   */
  function medirBloco(id, r, P, pilha) {
    const d = r.porQuadro[id];
    pilha = (pilha || []).concat([id]);
    let t = 0;
    const ys = [], filhos = [];
    ordemUnifilar(d).forEach(function (i) {
      const c = d.linhas[i];
      const f = c.tipo === 'quadro' && r.porQuadro[c.quadroId] && pilha.indexOf(c.quadroId) < 0 ? medirBloco(c.quadroId, r, P, pilha) : null;
      if (f) { ys.push(t + f.yA); t += f.H; } else { ys.push(t + P / 2); t += P; }
      filhos.push(f);
    });
    const n = ys.length;
    const yA = n ? (ys[0] + ys[n - 1]) / 2 : P;
    const topo = Math.min(n ? ys[0] - 6.5 : yA - 12, yA - 12);
    const base = Math.max(n ? ys[n - 1] + 8 : 0, yA + (d.dps.ativo ? 31 : 10));
    const alto = topo - 4.5, fim = Math.max(base + 6, t);
    const s = -Math.min(0, alto);
    return { id: id, ys: ys.map(function (v) { return v + s; }), yA: yA + s, topo: topo + s, base: base + s, H: fim + s, filhos: filhos };
  }

  /** Desenha o bloco medido com o barramento em xb e o alto em y0 (y para cima), e os quadros alimentados à direita, recursivamente. */
  function desenharBloco(g, r, m, xb, y0) {
    const q = r.quadros[m.id], d = r.porQuadro[m.id];
    const Y = function (o) { return y0 - o; };
    corpoQuadro(g, q, d, xb, Y(m.yA), m.ys.map(Y), { topo: Y(m.topo), base: Y(m.base) }, function (c, y, i) {
      const f = m.filhos[i];
      if (!f) return false;
      const df = r.porQuadro[c.quadroId];
      const x = inicioCircuito(g, Object.assign({}, c, { reserva: true }), xb, y);
      g.ln(x, y, xb + UN.dx + UN.dg, y);
      caboAlimentador(g, xb + UN.marca, y, df.alim.nf, c.sec, df.fases.join('+'), df.alim.isolacaoTxt, df.alim.conduto, xb + UN.cx1 + 2);
      desenharBloco(g, r, f, xb + UN.dx, y0 - (m.ys[i] - f.yA));
      return true;
    });
  }

  /** Há quadros alimentados por outros quadros (o projeto ganha a folha do unifilar geral)? */
  function temGeral(r) { return r.ordem.some(function (id) { return !!r.pai[id]; }); }

  /**
   * Unifilar geral do projeto, como o "diagrama unifilar com quadros subordinados" do AltoQi: cada quadro alimentado é desenhado
   * igual ao de origem, com todos os seus circuitos, à direita da linha que o alimenta, recursivamente (visão global). Cada quadro
   * ligado ao padrão de entrada começa à esquerda com a origem (MED).
   */
  function unifilarGeral(r) {
    const g = new Grupo().camada('QD-UNIFILAR');
    const P = 11, xb = 115;
    let y0 = 0;
    r.ordem.filter(function (id) { return !r.pai[id]; }).forEach(function (id) {
      const m = medirBloco(id, r, P);
      const topo = y0 - 18;
      desenharBloco(g, r, m, xb, topo);
      entrada(g, r.quadros[id], r.porQuadro[id], xb, topo - m.yA);
      y0 = topo - m.H - 8;
    });
    return g;
  }

  /** Tabela dos quadros do projeto (folha do unifilar geral). */
  function tabelaQuadros(r) {
    const g = new Grupo().camada('QD-QUADRO-CARGAS');
    g.txt(0, 3, 'QUADROS DO PROJETO', 4.0, 'BL');
    const cab = ['Quadro', 'Descrição', 'Alimentado por', 'Instalada (W)', 'Demandada (W)', 'Disjuntor geral', 'Alimentador'];
    const lin = r.ordem.map(function (id) {
      const q = r.quadros[id], d = r.porQuadro[id];
      return [q.nome || 'QD', q.descricao || '', d.origem ? d.origem.nome + (d.origem.n ? ' (circ. ' + d.origem.n + ')' : '') : 'Padrão de entrada',
        br(d.inst), br(d.dem), QC().textoDisj(d.dg, d.dg.polos, d.dg.icc, true), d.alim.texto + ' - ø' + d.alim.conduto];
    });
    g.tabela(0, 0, [22, 52, 34, 22, 24, 62, 70], [cab].concat(lin), 5.4, 1.9, ['C', 'L', 'L', 'R', 'R', 'L', 'L']);
    return g;
  }

  /** Folha do unifilar geral: o diagrama com os quadros subordinados, a tabela dos quadros, a legenda e o carimbo. */
  function montarGeral(r, ctx, opc) {
    opc = opc || {};
    const raiz = r.ordem.find(function (id) { return !r.pai[id]; }) || r.ordem[0];
    const nomes = r.ordem.map(function (id) { return r.quadros[id].nome || 'QD'; }).join(', ');
    const q = Object.assign({}, r.quadros[raiz], { folha: opc.folha || '01/01', projetoTxt: 'DIAGRAMA UNIFILAR GERAL - ' + nomes });
    const itens = [];
    moldura(itens);
    const t = new Grupo().camada('QD-UNIFILAR');
    titulo(t, 428, 570, 'DIAGRAMA UNIFILAR GERAL', 'COM OS QUADROS SUBORDINADOS - SEM ESCALA');
    itens.push.apply(itens, t.itens);
    // o geral pode crescer até 1,6× para ocupar a folha (projetos pequenos); nos grandes, reduz para caber
    encaixar(itens, unifilarGeral(r), [30, 104, 816, 556], 'TC', 1.6);
    encaixar(itens, tabelaQuadros(r), [30, 14, 470, 100], 'TL');
    encaixar(itens, legenda(q), [480, 14, 646, 100], 'TL');
    const c = carimbo(itens, q, r.porQuadro[raiz], ctx);
    return { w: FOLHA.w, h: FOLHA.h, itens: itens, logo: c.logo, dados: null, nome: 'Unifilar geral' };
  }


  /* ------------------------------------------------------------ diagrama multifilar (formato do AltoQi Builder) */

  function multifilar(q, d) {
    const g = new Grupo().camada('QD-MULTIFILAR');
    const L = d.linhas, A = d.alim;
    const fs = d.fases;
    const XB = {};
    const xs0 = 616 - (fs.length + 1) * 3.5;
    fs.concat(['N', 'PE']).forEach(function (f, i) { XB[f] = xs0 + i * 7; });
    const xPE = XB.PE;
    const xMeio = (XB[fs[0]] + xPE) / 2;
    const X0 = 408, X1 = 830, Y1 = 446;
    titulo(g, 619, 456, 'DIAGRAMA MULTIFILAR - ' + (q.nome || 'QD'), 'SEM ESCALA');
    g.cor(VERDE).txt(X0 + 2, Y1 + 1.5, (q.nome || 'QD') + ' (' + (q.descricao || 'Quadro de distribuição') + ')', 2.4, 'BL').cor(PRETO);
    g.txt(xMeio, 442.5, 'Conduto ø' + A.conduto + '(PVC)', 1.9, 'BC'); g.txt(xMeio, 439.5, A.fiacao, 1.9, 'BC');
    g.txt(xMeio, 436.5, 'Unipolar - Cobre - ' + A.isolacaoTxt, 1.9, 'BC');
    g.pl([[XB[fs[0]] - 2.5, 435.3, 0.07], [xPE + 2.5, 435.3, 0]], 0.2);
    // DG e DPS
    fs.forEach(function (f) { disjV(g, XB[f], 429); });
    g.txt(XB[fs[0]] - 1.6, 424.8, d.dg.corrente + ' A', 1.9, 'MR');
    const yDrG = 396;   // DR geral: depois do DPS, atravessando as fases e o neutro (desenhado sobre os barramentos, no fim)
    if (d.dps.ativo) {
      const alvo = fs.concat(['N']);
      const xd0 = xPE + 18;
      alvo.forEach(function (f, k) {
        const y = 414 - k * 3, xd = xd0 + k * 7;
        g.ln(XB[f], y, xd, y); g.ln(xd, y, xd, 401); ponto(g, XB[f], y);
        g.ret(xd - 1.8, 393, xd + 1.8, 401, 0.25); g.txt(xd, 397, 'DPS', 1.3, 'MC', 90); g.ln(xd, 393, xd, 389);
      });
      const xdF = xd0 + (alvo.length - 1) * 7;
      g.ln(xd0, 389, xdF, 389); g.ln(xd0, 389, xPE, 389); ponto(g, xPE, 389);
      g.txt(xdF + 4, 399, 'DPS Classe ' + d.dps.classe + ' - ' + d.dps.uc + ' V - ' + d.dps.imax + ' kA (' + d.dps.qtd + 'x)', 1.8, 'ML');
      g.txt(xdF + 4, 395.5, 'Interligação #10 mm² - Cobre - PVC (70°C) - 450/750V', 1.6, 'ML');
    }
    // circuitos: metade à esquerda, metade à direita, na ordem do unifilar; cada grupo de DR fica inteiro de um lado
    const blocos = [];
    ordemUnifilar(d).forEach(function (i) {
      const c = L[i], ult = blocos[blocos.length - 1];
      if (c.drGrupo && ult && ult.grupo && ult.grupo.nome === c.drGrupo) ult.linhas.push(c);
      else blocos.push({ grupo: c.drGrupo ? (d.gruposDr || []).find(function (gr) { return gr.nome === c.drGrupo; }) : null, linhas: [c] });
    });
    const metade = Math.ceil(L.length / 2);
    const lados = { '-1': [], '1': [] };
    let nEsq = 0;
    blocos.forEach(function (b) { if (nEsq < metade) { lados['-1'].push(b); nEsq += b.linhas.length; } else lados['1'].push(b); });
    const yms = { '-1': [], '1': [] };
    const fim = { '-1': 378, '1': 378 };
    [-1, 1].forEach(function (lado) {
      let y = 378;
      lados[String(lado)].forEach(function (b) {
        if (b.grupo) { const r = grupoMF(g, b.grupo, b.linhas, y, lado, XB); y = r.prox; yms[String(lado)].push.apply(yms[String(lado)], r.yms); return; }
        const r = circuitoMF(g, b.linhas[0], y, lado, XB);
        y = r.prox; if (r.ym != null) yms[String(lado)].push(r.ym);
      });
      fim[String(lado)] = y;
    });
    // potências por fase (abaixo dos circuitos da esquerda)
    const yTab = fim['-1'] + 4;
    g.txt(418, yTab + 2, 'Potência instalada (W)', 2.0, 'BL');
    const yT1 = g.tabela(418, yTab, [14, 26], fs.map(function (f) { return [f, br(d.tot[f])]; }).concat([['Total', br(d.inst)]]), 4.2, 1.8, ['L', 'R']);
    g.txt(470, yTab + 2, 'Potência demandada (VA)', 2.0, 'BL');
    const dem = {}; fs.forEach(function (f) { dem[f] = d.va[f] * d.fd; });
    g.tabela(470, yTab, [14, 26], fs.map(function (f) { return [f, br(dem[f])]; }).concat([['Total', br(d.demVA)]]), 4.2, 1.8, ['L', 'R']);
    // abaixo do último circuito: o nome da cor do fio ao longo de cada barramento (como no AltoQi)
    const yLivre = Math.min(fim['-1'], fim['1']) + 18 - 4;
    const YBOT = Math.min(yT1 - 6, yLivre - 30);
    const cores = Object.assign({ R: 'Preto', S: 'Vermelho', T: 'Marrom', N: 'Azul-claro', PE: 'Verde-amarelo' }, q.cores || {});
    // barramentos
    g.cor(ROXO);
    Object.keys(XB).forEach(function (f) {
      const x = XB[f];
      if (fs.indexOf(f) >= 0) { g.pl([[x, 434], [x, 429.75]], 0.35); g.pl([[x, 419.85], [x, YBOT]], 0.35); } else g.pl([[x, 434], [x, YBOT]], 0.35);
      g.ret(x - 0.8, YBOT - 6, x + 0.8, YBOT, 0.2);
    });
    g.cor(PRETO);
    if (d.drGeral) {
      const G = d.drGeral, xa = XB[fs[0]] - 2.2, xz = XB.N + 2.2, xc = (xa + xz) / 2;
      g.cheio(xa, yDrG - 3, xz, yDrG + 3, BRANCO);
      g.cor(VERM).ret(xa, yDrG - 3, xz, yDrG + 3, 0.25).txt(xc, yDrG, 'DR', 1.8, 'MC')
        .ln(xc - 0.5, yDrG + 3, xc - 0.5, yDrG + 5, 0.2).ln(xc + 0.5, yDrG + 3, xc + 0.5, yDrG + 5, 0.2).ln(xc - 1.0, yDrG + 5, xc + 1.0, yDrG + 5, 0.2).cor(PRETO);
      g.txt(xa - 1.2, yDrG + 1.2, G.rele ? 'Relé DR' : G.In + ' A', 1.9, 'MR');
      g.txt(xa - 1.2, yDrG - 1.6, G.sens + ' mA' + (G.seletivo ? ' - S' : ''), 1.6, 'MR');
    }
    Object.keys(XB).forEach(function (f) {
      const c = corDoFio(cores[f]);
      g.cor(c).txt(XB[f] - 1.0, (yLivre + YBOT) / 2 + 1, cores[f] || '', 1.7, 'BC', 90);
      g.txt(XB[f], YBOT - 7.5, f, 2.2, 'TC').cor(PRETO);
    });
    // retorno de terra (PE) dos circuitos até a barra PE, aterrada na origem
    const YT = YBOT - 22, Y0 = YT - 9;
    const xT = xPE + 10;
    if (yms['-1'].length) g.ln(411, Math.max.apply(null, yms['-1']), 411, YT);
    if (yms['1'].length) g.ln(825, YT, 825, Math.max.apply(null, yms['1']));
    g.ln(411, YT, 825, YT);
    g.ln(xPE + 0.8, YBOT - 3, xT, YBOT - 3); g.ln(xT, YBOT - 3, xT, YT); ponto(g, xT, YT);
    g.txt(xT + 1.5, YT + 1.0, cores.PE || 'Verde', 1.7, 'BL'); g.ln(xT, YT, xT, Y0 - 2); terra(g, xT, Y0 - 2, 1);
    g.txt(414, Y0 + 2.5, 'Obs.: quadro ' + (q.montagem === 'embutir' ? 'de embutir' : 'de sobrepor') + ', ' + d.caixa + ' módulos DIN (' + d.modulos +
      ' ocupados); N e PE em barramentos isolados.', 1.8, 'BL');
    g.tracejado([[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1], [X0, Y0]], 0.3, 2.5, 1.2);
    return g;
  }

  /** Cor de desenho para o nome da cor do fio (o branco sai em cinza para aparecer na folha). */
  function corDoFio(nome) {
    const n = String(nome || '').toLowerCase();
    if (/verde/.test(n)) return VERDE;
    if (/azul/.test(n)) return CIANO;
    if (/vermelh/.test(n)) return VERM;
    if (/marrom/.test(n)) return '140,80,30';
    if (/branc|cinz/.test(n)) return '120,120,120';
    if (/amarel/.test(n)) return '200,160,0';
    return PRETO;
  }

  // multifilar no desenho do AltoQi Builder: polo do disjuntor com os dois contatos (círculos) na linha, o arco afastado e um traço
  // cortando o arco; o disjuntor multipolar é a sequência de polos com a corrente indicada uma vez (sem curva: ela fica no unifilar)
  const DJ_L = 6.5;   // distância entre os contatos do polo
  function disjH(g, x0, y) {
    g.cor(VERM).circ(x0, y, 0.6).circ(x0 + DJ_L, y, 0.6)
      .pl([[x0 + 0.6, y + 0.8, -0.85], [x0 + DJ_L - 0.6, y + 0.8, 0]], 0.2)
      .ln(x0 + DJ_L / 2, y + 2.0, x0 + DJ_L / 2, y + 4.3, 0.2).cor(PRETO);
  }
  /** Polo do disjuntor geral no barramento vertical: contatos em ya e ya − 8,4; arco à direita com o traço horizontal. */
  function disjV(g, x, ya) {
    const yb = ya - 8.4, ym = (ya + yb) / 2;
    g.cor(VERM).circ(x, ya, 0.75).circ(x, yb, 0.75)
      .pl([[x + 1.6, ya - 0.4, -0.64], [x + 1.6, yb + 0.4, 0]], 0.2)
      .ln(x + 1.6, ym, x + 5.6, ym, 0.2).cor(PRETO);
  }
  /** DR: caixa vermelha sobre a fase e o neutro, o botão de teste (⊓) e a corrente. */
  function drMF(g, xa, yt, yb, corr) {
    const w = 5.6, xc = xa + w / 2;
    g.cheio(xa, yb, xa + w, yt, BRANCO);
    g.cor(VERM).ret(xa, yb, xa + w, yt, 0.25).txt(xc, (yt + yb) / 2, 'DR', 1.8, 'MC');
    g.ln(xc - 0.5, yt, xc - 0.5, yt + 2.2, 0.2).ln(xc + 0.5, yt, xc + 0.5, yt + 2.2, 0.2).ln(xc - 1.0, yt + 2.2, xc + 1.0, yt + 2.2, 0.2).cor(PRETO);
    g.txt(xc, yt + 2.8, corr + ' A', 1.7, 'BC');
  }
  /** Ligação ao barramento: ponto cinza com contorno, como no AltoQi. */
  function ponto(g, x, y, r) {
    r = r || 0.55;
    g.cor('150,150,150').disco(x, y, r).cor('70,70,70').circ(x, y, r).cor(PRETO);
  }

  function circuitoMF(g, c, ytop, lado, XB) {
    const LS = 4.0;
    const cond = c.fases.split('').concat(c.neutro && !c.reserva ? ['N'] : []);
    const ys = cond.map(function (_, k) { return ytop - k * LS; });
    const esq = lado < 0;
    const xin = esq ? 528 : 708, xout = esq ? 416 : 820, xb = esq ? 572 : 652, xdr = esq ? 552 : 671, xmid = esq ? 564 : 669;
    cond.forEach(function (f, k) {
      const y = ys[k], xbus = XB[f];
      if (f !== 'N') {
        if (esq) { g.ln(xbus, y, xb + DJ_L + 0.6, y); g.ln(xb - 0.6, y, xin, y); } else { g.ln(xbus, y, xb - 0.6, y); g.ln(xb + DJ_L + 0.6, y, xin, y); }
        disjH(g, xb, y);
      } else g.ln(xbus, y, xin, y);
      ponto(g, xbus, y);
    });
    g.txt(xb + DJ_L / 2, ys[0] + 4.9, c.dj + ' A', 1.8, 'BC');
    if (!c.reserva) {
      if (esq) g.txt(xb - 1.0, ys[0] + 1.4, c.sec, 1.7, 'BR'); else g.txt(xb + DJ_L + 1.0, ys[0] + 1.4, c.sec, 1.7, 'BL');
      if (c.drIndiv) drMF(g, xdr, ys[0] + 1.8, ys[ys.length - 1] - 1.8, c.idr);
    }
    const yt = ys[0] + 2.5, yb = ys[ys.length - 1] - 2.5, ym = (yt + yb) / 2;
    const xa = Math.min(xin, xout), xz = Math.max(xin, xout);
    g.cheio(xa, yb, xz, yt, BRANCO);
    g.ret(xa, yb, xz, yt, 0.25);
    const desc = c.reserva ? 'Reserva' : c.desc, pot = c.reserva ? '-' : br(c.p) + ' W';
    if (esq) {
      g.ln(424, yb, 424, yt); g.ln(446, yb, 446, yt);
      g.txt(420, ym, String(c.n), 1.9, 'MC'); g.txtCabe(435, ym, pot, 1.8, 'MC', 20);
      g.cor(c.tipo === 'quadro' ? VERDE : PRETO).txtCabe(447.2, ym, desc, 1.8, 'ML', 79).cor(PRETO);
    } else {
      g.ln(790, yb, 790, yt); g.ln(812, yb, 812, yt);
      g.cor(c.tipo === 'quadro' ? VERDE : PRETO).txtCabe(709.2, ym, desc, 1.8, 'ML', 79).cor(PRETO);
      g.txtCabe(801, ym, pot, 1.8, 'MC', 20); g.txt(816, ym, String(c.n), 1.9, 'MC');
    }
    let rymPE = null;
    if (!c.reserva) {
      g.txt(xmid, ys[ys.length - 1] - 2.4, 'Unipolar - Cobre - ' + (c.iso === 'EPR' ? 'EPR (90°C) - 0,6/1kV' : 'PVC (70°C) - 450/750V'), 1.6, 'TC');
      g.txt(xmid, ys[ys.length - 1] - 5.0, 'ø' + c.conduto + '(PVC)', 1.6, 'TC');
      const xv = esq ? 411 : 825;
      g.ln(xout, ym, xv, ym); ponto(g, xv, ym, 0.4);
      rymPE = ym;
    }
    return { prox: ys[ys.length - 1] - 18, ym: rymPE };
  }

  /**
   * Grupo de DR no multifilar: de cada barramento usado pelo grupo (fases e neutro) sai um condutor para um barramento secundário,
   * o DR atravessa esses condutores e os circuitos do grupo saem dos barramentos secundários para os seus disjuntores.
   */
  function grupoMF(g, gr, membros, ytop, lado, XB) {
    const esq = lado < 0;
    const conds = gr.fases.split('').concat(gr.neutro ? ['N'] : []);
    const xs = {}, ySt = {}, yMin = {};
    conds.forEach(function (f, k) {
      xs[f] = esq ? 581 + k * 3 : 636 + k * 3;
      ySt[f] = ytop - k * 2.5;
      g.ln(XB[f], ySt[f], xs[f], ySt[f]); ponto(g, XB[f], ySt[f]);
      yMin[f] = ySt[f];
    });
    const yDrT = ytop - (conds.length - 1) * 2.5 - 3.5, yDrB = yDrT - 5;
    let y = yDrB - 8;
    const yms = [];
    const XBg = Object.assign({}, XB, xs);
    membros.forEach(function (c) {
      c.fases.split('').concat(c.neutro && !c.reserva ? ['N'] : []).forEach(function (f, k) { yMin[f] = Math.min(yMin[f], y - k * 4.0); });
      const r = circuitoMF(g, c, y, lado, XBg);
      y = r.prox; if (r.ym != null) yms.push(r.ym);
    });
    conds.forEach(function (f) { g.ln(xs[f], ySt[f], xs[f], yMin[f], 0.3); });
    const xv = conds.map(function (f) { return xs[f]; });
    const xa = Math.min.apply(null, xv) - 1.6, xz = Math.max.apply(null, xv) + 1.6, xc = (xa + xz) / 2;
    g.cheio(xa, yDrB, xz, yDrT, BRANCO);
    g.cor(VERM).ret(xa, yDrB, xz, yDrT, 0.25).txt(xc, (yDrT + yDrB) / 2, 'DR', 1.6, 'MC')
      .ln(xc - 0.5, yDrT, xc - 0.5, yDrT + 1.8, 0.2).ln(xc + 0.5, yDrT, xc + 0.5, yDrT + 1.8, 0.2).ln(xc - 1.0, yDrT + 1.8, xc + 1.0, yDrT + 1.8, 0.2).cor(PRETO);
    const rot = gr.In + ' A - ' + gr.nome;
    if (esq) g.txt(xa - 1.2, (yDrT + yDrB) / 2, rot, 1.7, 'MR'); else g.txt(xz + 1.2, (yDrT + yDrB) / 2, rot, 1.7, 'ML');
    return { prox: y, yms: yms };
  }

  /* ------------------------------------------------------------ notas, materiais, carimbo e moldura */

  function notas(q, d) {
    const g = new Grupo().camada('QD-NOTAS');
    const t = ['NOTAS:',
      '1. Dimensionamento pela NBR 5410: Ip = P / (V x FP); In\' = Ip / (FCT x FCA); seção pela capacidade de condução (método ' + (q.metodo || 'B1') + ') e pela queda de tensão; disjuntor com Ip <= In <= Iz.',
      '2. Queda de tensão máxima: ' + dec(Number(q.dvCircuito) || 2, 1) + ' % no circuito e ' + dec(Number(q.dvTotal) || 4, 1) + ' % no total, desde o padrão de entrada (alimentadores dos quadros de origem incluídos); cobre a 70 °C.',
      notaDr(d),
      d.dps.ativo ? '4. DPS classe ' + d.dps.classe + ', ' + d.dps.uc + ' V, ' + d.dps.imax + ' kA, ligados após o disjuntor geral' + (d.drGeral ? ' e antes do DR geral' : '') + ', de cada fase e do neutro para a barra PE.' : '4. Sem DPS no quadro (proteção contra surtos em outro ponto da instalação).',
      '5. Esquema ' + (q.aterramento || 'TN-S') + ': N e PE em barras isoladas; o PE de cada circuito parte da barra PE do quadro.',
      '6. Cores dos condutores: ' + ['R', 'S', 'T'].slice(0, d.fases.length).map(function (f) { return f + ' ' + String(((q.cores || {})[f]) || ({ R: 'preto', S: 'vermelho', T: 'marrom' })[f]).toLowerCase(); }).join(', ') +
        '; neutro ' + String((q.cores || {}).N || 'azul-claro').toLowerCase() + '; PE ' + String((q.cores || {}).PE || 'verde-amarelo').toLowerCase() + ' (NBR 5410: neutro azul-claro; PE verde-amarelo ou verde).',
      '7. Eletrodutos com taxa de ocupação máxima de 40 %; diâmetros dos cabos aproximados (conferir no catálogo do fabricante).',
      '8. Disjuntores: até 125 A, minidisjuntores (NBR NM 60898 / IEC 60898-1) com curva B (disparo instantâneo 3-5 In), C (5-10 In) ou D (10-20 In); acima de 125 A, disjuntores em caixa moldada (NBR IEC 60947-2), especificados pela corrente térmica Ir e pela magnética Im: TMF (fixos), TMD (térmico ajustável 0,7-1 In, magnético fixo 10 In), TMA (térmico e magnético ajustáveis, Im 5-10 In) ou eletrônico (Ir 0,4-1 In, Isd 1,5-10 Ir). Coordenação: Ip <= Ir <= Iz (Ir = In no minidisjuntor).',
      d.tn ? '9. Seccionamento automático (esquema ' + (q.aterramento || 'TN-S') + '): a corrente de falta fase-PE mínima no fim de cada circuito (método convencional, Ik = 0,8 U0 S / (ρ (1 + m) L), coluna "Ik mín") alcança o disparo magnético do disjuntor (curva: limite superior; caixa moldada: Im + 20%); onde não alcança, a proteção é feita pelo DR.'
        : '9. Esquema TT: seccionamento automático pelos dispositivos DR.',
      '10. Circuitos reserva pela NBR 5410 (tab. 59): até 6 circuitos efetivos, 2 reservas; 7 a 12, 3; 13 a 30, 4; acima de 30, 0,15 N. A potência prevista das reservas entra no cálculo do alimentador.'];
    let y = 0;
    t.forEach(function (s, k) {
      const partes = quebrar(s, 2.2, 368);
      partes.forEach(function (p) { g.txt(0, y, p, k === 0 ? 2.6 : 2.2, 'TL'); y -= k === 0 ? 4.6 : 3.6; });
    });
    return g;
  }

  /** Nota dos DR: por circuito, por grupo (com os circuitos de cada grupo) e o DR geral a montante. */
  function notaDr(d) {
    const ind = d.linhas.filter(function (l) { return l.drIndiv; }).map(function (l) { return l.n; });
    const grs = d.gruposDr || [];
    let t = '3. DR (IDR 30 mA, NBR NM 61008)';
    if (grs.length) {
      t += ' por grupo de circuitos: ' + grs.map(function (gr) { return gr.nome + ' (circuitos ' + gr.membros.join(', ') + ') ' + gr.polos + 'P ' + gr.In + ' A'; }).join('; ') +
        ' - corrente do IDR >= a maior soma das correntes de projeto por fase e >= o maior disjuntor do grupo' + (ind.length ? '; IDR próprio no(s) circuito(s) ' + ind.join(', ') : '') + '.';
    } else if (ind.length) t += ' nos circuitos indicados (' + ind.join(', ') + '), com corrente >= a do disjuntor; fase(s) e neutro do circuito passam pelo DR.';
    else t += ': nenhum circuito com DR próprio.';
    if (d.drGeral) {
      const G = d.drGeral;
      t += ' DR geral a montante, no barramento principal: ' + G.texto + (G.rele ? '' : ', corrente >= a do quadro e a do disjuntor geral') +
        (G.jusante ? (G.seletivo ? ', seletivo (tipo S, com retardo) com os DR de 30 mA dos circuitos.' : ' - sem seletividade com os DR dos circuitos.') : ', protegendo todos os circuitos.');
    }
    return t;
  }

  function quebrar(s, h, larg) {
    const max = Math.max(10, Math.floor(larg / (h * LARG)));
    const out = []; let linha = '';
    String(s).split(' ').forEach(function (w) {
      if ((linha + ' ' + w).trim().length > max) { if (linha) out.push(linha); linha = w; } else linha = (linha + ' ' + w).trim();
    });
    if (linha) out.push(linha);
    return out;
  }

  function listaMateriais(q, d) {
    const g = new Grupo().camada('QD-MATERIAIS');
    g.txt(0, 2, 'LISTA DE MATERIAIS - ' + (q.nome || 'QD') + '  (' + d.modulos + ' módulos ocupados + reserva)', 3.0, 'BL');
    const lin = [['ITEM', 'DESCRIÇÃO', 'QTD.']].concat(d.materiais.map(function (m, i) { return [String(i + 1), m.desc, m.qtd]; }));
    g.tabela(0, 0, [12, 160, 16], lin, 4.6, 1.9, ['C', 'L', 'C']);
    return g;
  }

  function moldura(dest) {
    const g = new Grupo().camada('QD-FOLHA');
    g.ret(25, 10, 831, 584, 0.5);
    dest.push.apply(dest, g.itens);
  }

  function carimbo(dest, q, d, ctx) {
    const g = new Grupo().camada('QD-CARIMBO');
    const emp = (ctx && ctx.empresa) || {}, cli = (ctx && ctx.cliente) || {};
    const x0 = 651, x1 = 831, y0 = 10;
    const nomeEmp = emp.razao || emp.nomeFantasia || emp.nomeCurto || '';
    const contato = [emp.telefone ? 'Fone: ' + emp.telefone : '', emp.email || ''].filter(Boolean).join(' - ');
    const endEmp = [emp.endereco, [emp.cidade, emp.uf].filter(Boolean).join(' - ')].filter(Boolean).join(', ');
    const reg = emp.registro ? (emp.registroTipo || 'CFT-BR') + ' nº ' + emp.registro : '';
    const linhas = [[y0, 12], [y0 + 12, 10], [y0 + 22, 22], [y0 + 44, 20], [y0 + 64, 16], [y0 + 80, 7]];
    const yTopo = y0 + 87;
    g.ret(x0, y0, x1, yTopo, 0.5);
    linhas.forEach(function (r) { g.ln(x0, r[0] + r[1], x1, r[0] + r[1], 0.25); });
    // cabeçalho
    g.cor(AZUL).txt((x0 + x1) / 2, y0 + 83.5, 'DADOS DO PROJETO', 2.6, 'MC').cor(PRETO);
    // empresa
    g.txtCabe(x0 + 3, y0 + 75, nomeEmp, 3.0, 'ML', 132);
    g.txtCabe(x0 + 3, y0 + 70, [emp.cnpj ? 'CNPJ: ' + emp.cnpj : '', endEmp].filter(Boolean).join(' - '), 2.0, 'ML', 132);
    g.txtCabe(x0 + 3, y0 + 66.5, contato, 2.0, 'ML', 132);
    // obra e endereço
    g.cor(AZUL).txt(x0 + 2, y0 + 60, 'Obra:', 2.2, 'ML').txt(x0 + 2, y0 + 49, 'Endereço:', 2.2, 'ML').cor(PRETO);
    g.txtCabe(x0 + 15, y0 + 60, q.obra || cli.nome || '', 2.4, 'ML', 160);
    g.txtCabe(x0 + 21, y0 + 49, q.endereco || [cli.endereco, cli.numero, cli.bairro, [cli.cidade, cli.uf].filter(Boolean).join(' - ')].filter(Boolean).join(', '), 2.4, 'ML', 154);
    // responsável técnico e proprietário
    const xm = (x0 + x1) / 2;
    g.ln(xm, y0 + 22, xm, y0 + 44, 0.25);
    g.cor(AZUL).txt(x0 + 2, y0 + 41, 'Resp. Técnico:', 2.2, 'ML').txt(xm + 2, y0 + 41, 'Proprietário:', 2.2, 'ML').cor(PRETO);
    g.txtCabe((x0 + xm) / 2, y0 + 30, (emp.responsavel || '').toUpperCase(), 2.3, 'MC', 86);
    g.txtCabe((x0 + xm) / 2, y0 + 26, reg, 2.0, 'MC', 86);
    g.txtCabe((xm + x1) / 2, y0 + 30, (cli.nome || '').toUpperCase(), 2.3, 'MC', 86);
    g.txtCabe((xm + x1) / 2, y0 + 26, cli.documento ? 'CPF/CNPJ: ' + cli.documento : '', 2.0, 'MC', 86);
    // projeto
    g.cor(AZUL).txt(x0 + 2, y0 + 17, 'Projeto:', 2.2, 'ML').cor(PRETO);
    g.txtCabe(x0 + 17, y0 + 17, q.projetoTxt || 'QUADRO DE CARGAS E DIAGRAMAS UNIFILAR E MULTIFILAR - ' + (q.nome || 'QD'), 2.3, 'ML', 160);
    // data, escala, desenho, folha
    const xs = [x0, x0 + 40, x0 + 80, x0 + 130, x1];
    xs.slice(1, -1).forEach(function (x) { g.ln(x, y0, x, y0 + 12, 0.25); });
    const dataBR = q.data ? q.data.split('-').reverse().join('/') : '';
    [['Data:', dataBR], ['Escala:', 'SEM ESCALA'], ['Desenho:', q.desenhista || ''], ['Folha:', q.folha || '01/01']].forEach(function (p, i) {
      g.cor(AZUL).txt(xs[i] + 1.5, y0 + 9.5, p[0], 1.8, 'ML').cor(PRETO);
      g.txtCabe((xs[i] + xs[i + 1]) / 2, y0 + 4, p[1], i === 3 ? 3.2 : 2.2, 'MC', xs[i + 1] - xs[i] - 2);
    });
    dest.push.apply(dest, g.itens);
    return { logo: { x: x1 - 40, y: y0 + 64.8, w: 37, h: 14.4 } };
  }

  /* ------------------------------------------------------------ montagem da folha */

  /** Desenho completo: {w, h, itens, logo}. ctx: {empresa, cliente}. */
  function montar(q, ctx, opc) {
    opc = opc || {};
    const d = opc.d || App.QuadroCalc.dimensionar(q);
    if (opc.folha) q = Object.assign({}, q, { folha: opc.folha });
    const itens = [];
    moldura(itens);
    encaixar(itens, quadroCargas(q, d), [30, 470, 520, 582], 'TL');
    encaixar(itens, resumo(q, d), [528, 500, 676, 582], 'TL');
    encaixar(itens, legenda(q), [688, 500, 826, 582], 'TL');
    encaixar(itens, unifilar(q, d), [28, 228, 402, 464], 'TC');
    encaixar(itens, multifilar(q, d), [404, 108, 830, 464], 'TC');
    const yN = 222;
    encaixar(itens, notas(q, d), [30, 160, 398, yN], 'TL');
    encaixar(itens, listaMateriais(q, d), [30, 14, 398, 156], 'TL');
    const c = carimbo(itens, q, d, ctx);
    return { w: FOLHA.w, h: FOLHA.h, itens: itens, logo: c.logo, dados: d, nome: q.nome || 'QD' };
  }

  function dois(x) { return (x < 10 ? '0' : '') + x; }
  /** Número da folha ("02/04") do quadro (id) ou, sem id, do unifilar geral — que, havendo quadros subordinados, é a primeira. */
  function numeroFolha(r, id) {
    const g = temGeral(r) ? 1 : 0, n = r.ordem.length + g;
    return dois(id ? r.ordem.indexOf(id) + 1 + g : 1) + '/' + dois(n);
  }

  /**
   * Folhas do projeto: com quadros subordinados, primeiro o unifilar geral; depois uma folha por quadro, da origem para os
   * alimentados, com a numeração das folhas (01/03, 02/03…).
   */
  function montarProjeto(p, ctx) {
    const r = App.QuadroCalc.dimensionarProjeto(p);
    const folhas = temGeral(r) ? [montarGeral(r, ctx, { folha: numeroFolha(r) })] : [];
    return folhas.concat(r.ordem.map(function (id) { return montar(r.quadros[id], ctx, { d: r.porQuadro[id], folha: numeroFolha(r, id) }); }));
  }

  /* ------------------------------------------------------------ saídas: SVG, PDF e DXF */

  function rgb(c) { return 'rgb(' + c + ')'; }
  function escXml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  /** Pontos de um arco dado por bulge entre a e b (aproximação por segmentos). */
  function arcoPts(a, b, bulge, n) {
    const th = 4 * Math.atan(bulge);
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0], dy = b[1] - a[1], cdist = Math.hypot(dx, dy);
    if (!cdist || !bulge) return [b];
    const r = cdist / (2 * Math.sin(th / 2));
    const h = r * Math.cos(th / 2);
    // centro: à esquerda do sentido a→b para bulge > 0
    const ox = cx - dy / cdist * h, oy = cy + dx / cdist * h;
    const a0 = Math.atan2(a[1] - oy, a[0] - ox);
    const out = [];
    for (let i = 1; i <= n; i++) {
      const t = a0 + th * i / n;
      out.push([ox + Math.abs(r) * Math.cos(t), oy + Math.abs(r) * Math.sin(t)]);
    }
    return out;
  }
  function linhaDe(o) {
    const pts = [[o.p[0][0], o.p[0][1]]];
    const seq = o.f ? o.p.concat([o.p[0]]) : o.p;
    for (let i = 0; i + 1 < seq.length; i++) {
      if (seq[i][2]) arcoPts(seq[i], seq[i + 1], seq[i][2], 10).forEach(function (q) { pts.push(q); });
      else pts.push([seq[i + 1][0], seq[i + 1][1]]);
    }
    return pts;
  }

  /** SVG do desenho (y para baixo), para a tela. */
  function svg(des, opc) {
    opc = opc || {};
    const H = des.h;
    const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + des.w + ' ' + des.h + '" font-family="Arial, Helvetica, sans-serif"' +
      (opc.classe ? ' class="' + opc.classe + '"' : '') + '><rect width="100%" height="100%" fill="#fff"/>'];
    des.itens.forEach(function (o) {
      const cor = rgb(o.c);
      if (o.t === 'f') out.push('<rect x="' + o.x0.toFixed(2) + '" y="' + (H - o.y1).toFixed(2) + '" width="' + (o.x1 - o.x0).toFixed(2) + '" height="' + (o.y1 - o.y0).toFixed(2) + '" fill="' + cor + '"/>');
      else if (o.t === 'p') {
        const pts = linhaDe(o).map(function (q) { return q[0].toFixed(2) + ',' + (H - q[1]).toFixed(2); }).join(' ');
        out.push('<polyline points="' + pts + '" fill="none" stroke="' + cor + '" stroke-width="' + Math.max(0.12, o.w || 0.18).toFixed(2) + '" stroke-linejoin="round"/>');
      } else if (o.t === 'c') out.push('<circle cx="' + o.x.toFixed(2) + '" cy="' + (H - o.y).toFixed(2) + '" r="' + o.r.toFixed(2) + '" fill="none" stroke="' + cor + '" stroke-width="0.15"/>');
      else if (o.t === 'd') out.push('<circle cx="' + o.x.toFixed(2) + '" cy="' + (H - o.y).toFixed(2) + '" r="' + o.r.toFixed(2) + '" fill="' + cor + '"/>');
      else if (o.t === 'x') {
        const anc = o.j[1] === 'L' ? 'start' : o.j[1] === 'C' ? 'middle' : 'end';
        const dy = o.j[0] === 'B' ? 0 : o.j[0] === 'M' ? o.h / 2 : o.h;
        const fs = o.h / 0.716;
        if (o.r) {
          out.push('<text transform="translate(' + o.x.toFixed(2) + ',' + (H - o.y).toFixed(2) + ') rotate(' + (-o.r) + ')" x="0" y="' + dy.toFixed(2) + '" font-size="' + fs.toFixed(2) + '" text-anchor="' + anc + '" fill="' + cor + '">' + escXml(o.s) + '</text>');
        } else out.push('<text x="' + o.x.toFixed(2) + '" y="' + (H - o.y + dy).toFixed(2) + '" font-size="' + fs.toFixed(2) + '" text-anchor="' + anc + '" fill="' + cor + '">' + escXml(o.s) + '</text>');
      }
    });
    out.push('</svg>');
    return out.join('');
  }

  const PDF_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
  function carregarPdfLib() {
    if (window.PDFLib) return Promise.resolve();
    const url = (App.HomologacaoPdf && App.HomologacaoPdf.LIBS && App.HomologacaoPdf.LIBS.pdfLib) || PDF_LIB;
    return new Promise(function (res, rej) {
      const el = document.createElement('script');
      el.src = url; el.async = true; el.crossOrigin = 'anonymous';
      el.onload = function () { res(); };
      el.onerror = function () { el.remove(); rej(new Error('Não foi possível carregar o gerador de PDF. Verifique a internet e tente de novo.')); };
      document.head.appendChild(el);
    });
  }
  /** Texto que a Helvetica (WinAnsi) desenha. */
  function winAnsi(s) {
    return String(s).replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/√/g, 'raiz ').replace(/Ω/g, 'ohm').replace(/[‐-―]/g, '-')
      .replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
  }

  /** PDF A1 (bytes), uma página por folha (des ou lista de des). logo: dataURL opcional da empresa. */
  async function pdf(lista, opc) {
    opc = opc || {};
    lista = Array.isArray(lista) ? lista : [lista];
    await carregarPdfLib();
    const P = window.PDFLib;
    const doc = await P.PDFDocument.create();
    const k = 72 / 25.4;
    const fonte = await doc.embedFont(P.StandardFonts.Helvetica);
    const cor = function (c) { const v = String(c).split(',').map(Number); return P.rgb(v[0] / 255, v[1] / 255, v[2] / 255); };
    let img = null;
    if (opc.logo) {
      try {
        const bytes = App.U && App.U.dataURLtoBytes ? App.U.dataURLtoBytes(opc.logo) : null;
        if (bytes) img = /^data:image\/png/i.test(opc.logo) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      } catch (e) { img = null; /* logo em formato não suportado: segue sem */ }
    }
    lista.forEach(function (des) { pagina(des); });
    function pagina(des) {
    const pg = doc.addPage([des.w * k, des.h * k]);
    des.itens.forEach(function (o) {
      if (o.t === 'f') pg.drawRectangle({ x: o.x0 * k, y: o.y0 * k, width: (o.x1 - o.x0) * k, height: (o.y1 - o.y0) * k, color: cor(o.c) });
      else if (o.t === 'p') {
        const pts = linhaDe(o);
        const th = Math.max(0.12, o.w || 0.18) * k;
        for (let i = 0; i + 1 < pts.length; i++) pg.drawLine({ start: { x: pts[i][0] * k, y: pts[i][1] * k }, end: { x: pts[i + 1][0] * k, y: pts[i + 1][1] * k }, thickness: th, color: cor(o.c), lineCap: P.LineCapStyle.Round });
      } else if (o.t === 'c') pg.drawCircle({ x: o.x * k, y: o.y * k, size: o.r * k, borderColor: cor(o.c), borderWidth: 0.15 * k });
      else if (o.t === 'd') pg.drawCircle({ x: o.x * k, y: o.y * k, size: o.r * k, color: cor(o.c) });
      else if (o.t === 'x') {
        const s = winAnsi(o.s);
        const size = o.h / 0.716 * k;
        const w = fonte.widthOfTextAtSize(s, size);
        const dxp = o.j[1] === 'L' ? 0 : o.j[1] === 'C' ? -w / 2 : -w;
        const dyp = o.j[0] === 'B' ? 0 : o.j[0] === 'M' ? -o.h * k / 2 : -o.h * k;
        const ang = (o.r || 0) * Math.PI / 180;
        const x = o.x * k + dxp * Math.cos(ang) - dyp * Math.sin(ang);
        const y = o.y * k + dxp * Math.sin(ang) + dyp * Math.cos(ang);
        pg.drawText(s, { x: x, y: y, size: size, font: fonte, color: cor(o.c), rotate: P.degrees(o.r || 0) });
      }
    });
    if (img && des.logo) {
      const L = des.logo, esc = Math.min(L.w / img.width, L.h / img.height);
      pg.drawImage(img, { x: (L.x + (L.w - img.width * esc) / 2) * k, y: (L.y + (L.h - img.height * esc) / 2) * k, width: img.width * esc * k, height: img.height * esc * k });
    }
    }
    doc.setTitle(opc.titulo || 'Quadro de cargas e diagramas');
    doc.setCreator('CRM Solar');
    return doc.save();
  }

  // cores do AutoCAD (ACI) mais próximas
  const ACI = [[1, [255, 0, 0]], [2, [255, 255, 0]], [3, [0, 255, 0]], [4, [0, 255, 255]], [5, [0, 0, 255]], [6, [255, 0, 255]], [7, [0, 0, 0]],
    [8, [128, 128, 128]], [9, [192, 192, 192]], [30, [255, 127, 0]], [94, [0, 127, 0]], [140, [0, 127, 255]], [200, [127, 0, 255]], [250, [51, 51, 51]]];
  function aci(c) {
    const v = String(c).split(',').map(Number);
    let melhor = 7, dm = Infinity;
    ACI.forEach(function (a) { const d = Math.pow(a[1][0] - v[0], 2) + Math.pow(a[1][1] - v[1], 2) + Math.pow(a[1][2] - v[2], 2); if (d < dm) { dm = d; melhor = a[0]; } });
    return melhor;
  }
  function dxfTexto(s) {
    let out = '';
    for (const ch of String(s)) {
      const cp = ch.codePointAt(0);
      out += cp < 256 ? ch : '\\U+' + cp.toString(16).toUpperCase().padStart(4, '0');
    }
    return out;
  }

  /** DXF (AutoCAD R12, mm, escala 1:1 da folha) em bytes ANSI 1252; com várias folhas, lado a lado (60 mm entre elas). */
  function dxf(lista) {
    lista = Array.isArray(lista) ? lista : [lista];
    const passo = FOLHA.w + 60;
    const des = { w: lista[0].w + passo * (lista.length - 1), h: lista[0].h, itens: [] };
    lista.forEach(function (f, i) {
      const dx = i * passo;
      if (!dx) { des.itens = des.itens.concat(f.itens); return; }
      f.itens.forEach(function (o) {
        const t = Object.assign({}, o);
        if (o.t === 'p') t.p = o.p.map(function (q) { return [q[0] + dx, q[1], q[2]]; });
        else if (o.t === 'f') { t.x0 = o.x0 + dx; t.x1 = o.x1 + dx; } else t.x = o.x + dx;
        des.itens.push(t);
      });
    });
    const L = [];
    const p = function (cod, v) { L.push(String(cod), String(v)); };
    const n = function (v) { return (Math.round(v * 10000) / 10000).toString(); };
    const camadas = {};
    des.itens.forEach(function (o) { camadas[o.k] = 1; });
    p(0, 'SECTION'); p(2, 'HEADER');
    p(9, '$ACADVER'); p(1, 'AC1009'); p(9, '$DWGCODEPAGE'); p(3, 'ANSI_1252'); p(9, '$MEASUREMENT'); p(70, 1);
    p(9, '$EXTMIN'); p(10, 0); p(20, 0); p(30, 0); p(9, '$EXTMAX'); p(10, n(des.w)); p(20, n(des.h)); p(30, 0);
    p(9, '$LIMMIN'); p(10, 0); p(20, 0); p(9, '$LIMMAX'); p(10, n(des.w)); p(20, n(des.h));
    p(0, 'ENDSEC');
    p(0, 'SECTION'); p(2, 'TABLES');
    p(0, 'TABLE'); p(2, 'LTYPE'); p(70, 1); p(0, 'LTYPE'); p(2, 'CONTINUOUS'); p(70, 0); p(3, 'Solid line'); p(72, 65); p(73, 0); p(40, 0); p(0, 'ENDTAB');
    p(0, 'TABLE'); p(2, 'LAYER'); p(70, Object.keys(camadas).length + 1);
    p(0, 'LAYER'); p(2, '0'); p(70, 0); p(62, 7); p(6, 'CONTINUOUS');
    Object.keys(camadas).forEach(function (k) { p(0, 'LAYER'); p(2, k); p(70, 0); p(62, 7); p(6, 'CONTINUOUS'); });
    p(0, 'ENDTAB');
    p(0, 'TABLE'); p(2, 'STYLE'); p(70, 1); p(0, 'STYLE'); p(2, 'ARIAL'); p(70, 0); p(40, 0); p(41, 1); p(50, 0); p(71, 0); p(42, 2.5); p(3, 'arial.ttf'); p(4, ''); p(0, 'ENDTAB');
    p(0, 'ENDSEC');
    p(0, 'SECTION'); p(2, 'ENTITIES');
    des.itens.forEach(function (o) {
      const cor = aci(o.c);
      if (o.t === 'p') {
        if (o.p.length === 2 && !o.p[0][2] && !o.w) {
          p(0, 'LINE'); p(8, o.k); p(62, cor); p(10, n(o.p[0][0])); p(20, n(o.p[0][1])); p(30, 0); p(11, n(o.p[1][0])); p(21, n(o.p[1][1])); p(31, 0);
          return;
        }
        p(0, 'POLYLINE'); p(8, o.k); p(62, cor); p(66, 1); p(10, 0); p(20, 0); p(30, 0); p(70, o.f ? 1 : 0);
        if (o.w) { p(40, n(o.w)); p(41, n(o.w)); }
        o.p.forEach(function (q) { p(0, 'VERTEX'); p(8, o.k); p(10, n(q[0])); p(20, n(q[1])); p(30, 0); if (q[2]) p(42, n(q[2])); });
        p(0, 'SEQEND'); p(8, o.k);
      } else if (o.t === 'c') {
        p(0, 'CIRCLE'); p(8, o.k); p(62, cor); p(10, n(o.x)); p(20, n(o.y)); p(30, 0); p(40, n(o.r));
      } else if (o.t === 'd') {
        // disco cheio = polilinha fechada de dois arcos com largura (como o DONUT do AutoCAD)
        p(0, 'POLYLINE'); p(8, o.k); p(62, cor); p(66, 1); p(10, 0); p(20, 0); p(30, 0); p(70, 1); p(40, n(o.r)); p(41, n(o.r));
        p(0, 'VERTEX'); p(8, o.k); p(10, n(o.x - o.r / 2)); p(20, n(o.y)); p(30, 0); p(42, 1);
        p(0, 'VERTEX'); p(8, o.k); p(10, n(o.x + o.r / 2)); p(20, n(o.y)); p(30, 0); p(42, 1);
        p(0, 'SEQEND'); p(8, o.k);
      } else if (o.t === 'x') {
        const hz = { L: 0, C: 1, R: 2 }[o.j[1]], vt = { B: 0, M: 2, T: 3 }[o.j[0]];
        p(0, 'TEXT'); p(8, o.k); p(62, cor); p(7, 'ARIAL'); p(10, n(o.x)); p(20, n(o.y)); p(30, 0); p(40, n(o.h)); p(1, dxfTexto(o.s));
        if (o.r) p(50, n(o.r));
        if (hz || vt) { p(72, hz); p(11, n(o.x)); p(21, n(o.y)); p(31, 0); p(73, vt); }
      }
    });
    p(0, 'ENDSEC'); p(0, 'EOF');
    const txt = L.join('\r\n') + '\r\n';
    const bytes = new Uint8Array(txt.length);
    for (let i = 0; i < txt.length; i++) { const c = txt.charCodeAt(i); bytes[i] = c < 256 ? c : 63; }
    return bytes;
  }

  App.QuadroDesenho = {
    montar: montar, montarProjeto: montarProjeto, montarGeral: montarGeral, unifilar: unifilar, unifilarGeral: unifilarGeral, medirBloco: medirBloco,
    temGeral: temGeral, numeroFolha: numeroFolha, svg: svg, pdf: pdf, dxf: dxf, caixa: caixa, Grupo: Grupo, FOLHA: FOLHA
  };
})(window.App);
