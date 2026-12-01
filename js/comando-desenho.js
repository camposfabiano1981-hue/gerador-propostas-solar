/*
 * Desenho dos comandos elétricos em folhas A3 (420 × 297 mm), com a simbologia da IEC 60617 nas proporções da coleção do
 * QElectroTech: contato NA (lâmina à esquerda) e NF (com o assento), acionamentos — botão de impulso "[", cogumelo de emergência com
 * trava, seletor rotativo, relé térmico (degrau), pressostato (P em quadro), termostato (θ), boia, fotocélula, programador horário e
 * os contatos temporizados ("(=" retardo na energização, ")=" na desenergização) —, contato principal do contator com o semicírculo,
 * disjuntor com o × (e, no disjuntor-motor, o térmico e o magnético I> por polo), relé térmico de força (degrau), bobina A1-A2
 * (temporizada com o quadro cruzado), sinaleiro (X), motor (M 3~, 6 terminais), resistências, válvula solenoide, soft-starter,
 * inversor, bornes X1/X2, régua de colunas, numeração dos fios e a referência cruzada sob as bobinas (espelho dos contatos).
 * Folha 1: força e comando; folha 2: lista de materiais, régua de bornes, dimensionamento e legenda. Saídas: SVG interativo (tela,
 * com a simulação), PDF e DXF (o mesmo motor dos quadros, App.QuadroDesenho).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const W = 420, H = 297;
  const PRETO = '0,0,0', CINZA = '90,90,90', VERDE = '0,140,0', AZUL = '0,0,190', VERM = '200,0,0';
  const ROT = 2.6, FUN = 1.8, BOR = 1.55, NUMF = 1.5;
  const LARG = 0.62;

  /* ------------------------------------------------------------------ emissor (mm, y para baixo; guarda y para cima) */
  function Des() { this.itens = []; this.c = PRETO; this.k = 'CMD-COMANDO'; }
  Des.prototype.add = function (o) { o.c = o.c || this.c; o.k = this.k; this.itens.push(o); return this; };
  Des.prototype.cor = function (c) { this.c = c || PRETO; return this; };
  Des.prototype.camada = function (k) { this.k = k; return this; };
  Des.prototype.ln = function (x1, y1, x2, y2, rede, w) { return this.add({ t: 'p', p: [[x1, H - y1, 0], [x2, H - y2, 0]], w: w || 0, rede: rede }); };
  Des.prototype.pl = function (pts, rede, w, fechado) { return this.add({ t: 'p', p: pts.map(function (q) { return [q[0], H - q[1], q[2] || 0]; }), w: w || 0, rede: rede, f: !!fechado }); };
  Des.prototype.ret = function (x0, y0, x1, y1, rede) { return this.pl([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], rede, 0, true); };
  Des.prototype.cheio = function (x0, y0, x1, y1, cor) { return this.add({ t: 'f', x0: Math.min(x0, x1), y0: H - Math.max(y0, y1), x1: Math.max(x0, x1), y1: H - Math.min(y0, y1), c: cor || '255,255,255' }); };
  Des.prototype.circ = function (x, y, r) { return this.add({ t: 'c', x: x, y: H - y, r: r }); };
  Des.prototype.disco = function (x, y, r, rede) { return this.add({ t: 'd', x: x, y: H - y, r: r, rede: rede }); };
  /** Texto: j = vertical (B base, M meio, T topo) + horizontal (L, C, R). */
  Des.prototype.txt = function (x, y, s, h, j, rot) {
    if (s == null || s === '') return this;
    return this.add({ t: 'x', x: x, y: H - y, s: String(s), h: h, j: j || 'BL', r: rot || 0 });
  };
  /** Arco (centro, raio, ângulos em graus no sentido da tela) como polilinha. */
  Des.prototype.arco = function (cx, cy, r, a0, a1, rede) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const a = (a0 + (a1 - a0) * i / 12) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return this.pl(pts, rede);
  };
  /** Tracejado (ligação mecânica), em segmentos para o DXF/PDF. */
  Des.prototype.trac = function (x1, y1, x2, y2, tr, esp) {
    tr = tr || 1.1; esp = esp || 0.8;
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (!L) return this;
    const ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    for (let s = 0; s < L; s += tr + esp) { const e = Math.min(L, s + tr); this.ln(x1 + ux * s, y1 + uy * s, x1 + ux * e, y1 + uy * e); }
    return this;
  };
  Des.prototype.alvo = function (x0, y0, x1, y1, dev, op) { return this.add({ t: 'alvo', x0: x0, y0: H - y1, x1: x1, y1: H - y0, dev: dev, op: op }); };
  function largTexto(s, h) { return String(s).length * h * LARG; }

  /* ------------------------------------------------------------------ estado dos elementos (repouso no PDF; simulação na tela) */
  function Ctx(f, sim) {
    this.f = f; this.sim = sim;
    const C = App.ComandoCalc;
    this.fech = function (e) { return sim ? C.conduz(f, sim.S, e) : (e.inter ? e.k === 'NF' : e.k === 'NF'); };
    this.atu = function (e) { return sim ? C.atuado(f, sim.S, e) : false; };
    this.lig = function (id) { return sim ? C.ligado(sim.S, id) : true; };
    this.bob = function (id) { return sim ? !!sim.S.bob[id] : false; };
    this.energ = function (id) { return sim ? !!sim.R.energ[id] : false; };
    this.tri = function (id) { return sim ? sim.R.tri[id] || {} : {}; };
    this.S = sim ? sim.S : null;
  }

  /* ------------------------------------------------------------------ símbolos do comando */
  /** Contato NA / NF (h 20): bornes em cima e embaixo; acionamento à esquerda. */
  function contato(D, e, cx) {
    const x = e.x, y = e.y, fech = cx.fech(e);
    if (e.inter && cx.S && !cx.S.inter) {
      D.ln(x, y, x, y + 20, e.a);
      D.cor(VERM).txt(x - 2, y + 10.5, 'ponte', FUN, 'BR').txt(x - 2, y + 13.2, '(sem ' + e.bornes.join('-') + ')', FUN * 0.9, 'BR').cor(PRETO);
      return;
    }
    D.ln(x, y, x, y + 7, e.a).ln(x, y + 13, x, y + 20, e.b);
    let bx, by;
    if (e.k === 'NA') { if (fech) { bx = x - 1.1; by = y + 7; } else { bx = x - 4.4; by = y + 6.2; } }
    else { D.ln(x, y + 7, x + 3.6, y + 7, e.a); if (fech) { bx = x + 4.2; by = y + 6.3; } else { bx = x - 4.4; by = y + 6.2; } }
    D.ln(x, y + 13, bx, by, e.b);
    const ym = y + 10, xo = x - 9.5, xl = e.k === 'NA' ? x - 2.1 : x + 1.5;
    let xr = x - 5;
    const op = e.op || '';
    if (/^(botao|emerg|seletor|termico|press|termostato|boia|luz|relogio|chave)$/.test(op)) {
      D.trac(xl, ym, xo, ym);
      if (op === 'botao' || op === 'emerg') {
        D.pl([[xo + 1.5, ym - 2.2], [xo, ym - 2.2], [xo, ym + 2.2], [xo + 1.5, ym + 2.2]]);
        xr = xo - 1.4;
        if (op === 'emerg') {
          D.ln(xo - 1.3, ym - 2.6, xo - 1.3, ym + 2.6).arco(xo - 1.3, ym, 2.6, 90, 270);
          D.pl([[x - 6.6, ym], [x - 6, ym + 1.3], [x - 5.4, ym]]);   // trava
          xr = xo - 5;
        }
      } else if (op === 'seletor' || op === 'chave') {
        D.pl([[xo + 1.5, ym - 2.2], [xo, ym - 2.2], [xo, ym + 2.2], [xo - 1.5, ym + 2.2]]);
        if (e.pos) D.txt(x - 5.6, ym - 1.2, e.pos.join(' '), BOR, 'BC');
        xr = xo - 2.2;
      } else if (op === 'termico') {
        D.pl([[xo - 2.6, ym - 3.2], [xo - 2.6, ym - 1.6], [xo, ym - 1.6], [xo, ym + 1.6], [xo - 2.6, ym + 1.6], [xo - 2.6, ym + 3.2]]);
        xr = xo - 3.6;
      } else if (op === 'press') {
        D.ret(xo - 6, ym - 2.6, xo, ym + 2.6).txt(xo - 3, ym, e.alvo || 'P', BOR + 0.2, 'MC');
        xr = xo - 7;
      } else if (op === 'termostato') {
        D.txt(xo - 1.6, ym, 'θ', ROT, 'MC'); xr = xo - 3.6;
      } else if (op === 'boia') {
        D.arco(xo - 3, ym + 0.6, 3.1, 200, 340).arco(xo - 3, ym - 0.6, 3.1, 20, 160).ln(xo - 3, ym - 1.4, xo - 3, ym - 3.4);
        xr = xo - 7;
      } else if (op === 'luz') {
        D.circ(xo - 2, ym, 1.8).ln(xo - 7, ym - 4.2, xo - 3.4, ym - 1.6).ln(xo - 5.8, ym - 4.8, xo - 2.4, ym - 2.4)
          .pl([[xo - 4.6, ym - 1.7], [xo - 3.4, ym - 1.6], [xo - 3.8, ym - 2.7]]);
        xr = xo - 7.5;
      } else if (op === 'relogio') {
        D.circ(xo - 2.4, ym, 2.4).ln(xo - 2.4, ym, xo - 2.4, ym - 1.6).ln(xo - 2.4, ym, xo - 1.2, ym + 0.8);
        xr = xo - 5.4;
      }
    } else if (op === 'tempo') {
      const tm = (cx.f.tempos || {})[e.dev] || { tipo: 'on' };
      D.ln(xl, ym - 0.7, xo, ym - 0.7).ln(xl, ym + 0.7, xo, ym + 0.7);
      if (tm.tipo === 'on') D.arco(xo + 2.6, ym, 2.6, 90, 270); else D.arco(xo - 2.6, ym, 2.6, -90, 90);
      xr = xo - (tm.tipo === 'on' ? 1 : 3.6);
    }
    if (op === 'emerg') {   // o cogumelo ocupa a esquerda (junto da divisa força / comando): rótulo à direita da lâmina
      D.txt(x + 5.6, y + 11.2, e.rot || e.dev, ROT, 'BL');
      if (e.fun) D.cor(CINZA).txt(x + 5.6, y + 14.2, 'Emerg.', FUN, 'BL').cor(PRETO);
    } else {
      D.txt(xr, y + 11.2, e.rot || e.dev.split('.')[0], ROT, 'BR');
      if (e.fun) D.cor(CINZA).txt(xr, y + 14.2, e.fun, FUN, 'BR').cor(PRETO);
    }
    if (e.rearme) D.cor(CINZA).txt(xr, y + 16.8, 'rearme man.', FUN * 0.85, 'BR').cor(PRETO);
    D.cor(CINZA).txt(x + 1.3, y + 4.4, e.bornes[0], BOR, 'BL').txt(x + 1.3, y + 18.8, e.bornes[1], BOR, 'BL').cor(PRETO);
    if (e.campo && e.bX) bornesCampo(D, e);
    if (cx.S) {
      if (op === 'termico' && cx.S.trip[e.dev]) D.cor(VERM).txt(x + 5.5, ym, 'disparado', FUN, 'ML').cor(PRETO);
      if (op === 'press' && cx.S.atu[e.dev] && e.k === 'NF') D.cor(VERM).txt(x + 5.5, ym, e.rearme ? 'desarmado' : 'aberto', FUN, 'ML').cor(PRETO);
      const clic = { botao: 1, emerg: 1, seletor: 1, chave: 1 }[op] || (op === 'termico' && cx.S.trip[e.dev]) || (op === 'press' && e.rearme);
      if (clic) D.alvo(x - 22, y + 1, x + 4, y + 19, e.dev, op === 'press' ? 'rearme' : op === 'termico' ? 'falha' : op);
    }
  }
  /** Bornes de campo (régua X2) acima e abaixo do dispositivo; o borne dividido por dois dispositivos em série sai uma vez só. */
  function bornesCampo(D, e) {
    const x = e.x;
    D.bornesFeitos = D.bornesFeitos || {};
    [[e.y - 2.4, e.bX[0]], [e.y + e.h + 2.4, e.bX[1]]].forEach(function (b) {
      const k = x.toFixed(1) + ':' + b[1];
      if (D.bornesFeitos[k]) return;
      D.bornesFeitos[k] = true;
      D.cheio(x - 1.1, b[0] - 1.1, x + 1.1, b[0] + 1.1).circ(x, b[0], 1.1);
      D.cor(CINZA).txt(x + 1.8, b[0], 'X2:' + b[1], BOR, 'ML').cor(PRETO);
    });
  }
  function fusivel(D, e, cx) {
    const x = e.x, y = e.y;
    D.ln(x, y, x, y + 4, e.a).ret(x - 1.6, y + 4, x + 1.6, y + 12).ln(x, y + 4, x, y + 12, e.a).ln(x, y + 12, x, y + 16, e.b);
    D.txt(x - 3.4, y + 9.2, e.id, ROT, 'BR').cor(CINZA).txt(x - 3.4, y + 12, e.fun || '', FUN, 'BR').txt(x + 2.2, y + 4.4, e.bornes[0], BOR, 'BL').txt(x + 2.2, y + 15.4, e.bornes[1], BOR, 'BL').cor(PRETO);
    if (cx.S && cx.S.trip[e.id]) D.cor(VERM).txt(x + 3, y + 9, 'queimado', FUN, 'ML').cor(PRETO);
  }
  function disj1(D, e, cx) {
    const x = e.x, y = e.y, f = cx.lig(e.id);
    D.ln(x, y, x, y + 7, e.a).ln(x, y + 13, x, y + 20, e.b).ln(x, y + 13, f ? x : x - 4.4, f ? y + 7 : y + 6.2, e.b);
    D.ln(x - 1, y + 6, x + 1, y + 8).ln(x - 1, y + 8, x + 1, y + 6);
    D.trac(x - 2.1, y + 10, x - 7.5, y + 10).ret(x - 12.2, y + 8, x - 7.5, y + 12).txt(x - 9.85, y + 10, 'I>', BOR, 'MC');
    D.txt(x - 13.6, y + 11, e.id, ROT, 'BR').cor(CINZA).txt(x - 13.6, y + 14, e.fun || '', FUN, 'BR').txt(x + 1.3, y + 4.4, e.bornes[0], BOR, 'BL').txt(x + 1.3, y + 18.8, e.bornes[1], BOR, 'BL').cor(PRETO);
    if (cx.S) {
      if (cx.S.trip[e.id]) D.cor(VERM).txt(x + 3.5, y + 10, 'desarmado', FUN, 'ML').cor(PRETO); else if (!cx.S.liga[e.id]) D.cor(CINZA).txt(x + 3.5, y + 10, 'desligado', FUN, 'ML').cor(PRETO);
      D.alvo(x - 16, y + 1, x + 4, y + 19, e.id, 'chave');
    }
  }
  function bobina(D, e, cx) {
    const x = e.x, y = e.y, on = cx.bob(e.dev);
    D.ln(x, y, x, y + 5.5, e.a);
    if (on) D.add({ t: 'bobOn', x0: x - 6, y0: H - (y + 12.5), x1: x + 6, y1: H - (y + 5.5) });
    D.ret(x - 6, y + 5.5, x + 6, y + 12.5).ln(x, y + 12.5, x, y + 18, e.b);
    if (e.tempo) {
      D.ret(x + 6, y + 5.5, x + 9, y + 12.5);
      if (e.tempo.tipo === 'on') D.ln(x + 6, y + 5.5, x + 9, y + 12.5).ln(x + 6, y + 12.5, x + 9, y + 5.5);
      else D.cheio(x + 6, y + 5.5, x + 9, y + 12.5, PRETO);
      D.cor(CINZA).txt(x + 10.4, y + 9, 't = ' + e.tempo.t + ' s', FUN, 'ML').cor(PRETO);
      if (cx.S && on && cx.S.temp[e.dev] != null) {
        const falta = e.tempo.t - (cx.S.agora - cx.S.temp[e.dev]);
        if (falta > 0) D.cor(VERM).txt(x + 10.4, y + 12, App.ComandoCalc.fmt(falta, 1) + ' s', FUN, 'ML').cor(PRETO);
      }
    }
    const xl = e.refLado ? x + 7.4 : x - 7.4, jl = e.refLado ? 'ML' : 'MR';   // relé de interface no 24 V: rótulo à direita
    D.cor(CINZA).txt(x + 1.3, y + 4.4, 'A1', BOR, 'BL').txt(x + 1.3, y + 16.8, 'A2', BOR, 'BL').cor(PRETO).txt(xl, y + 10, e.dev, ROT, jl);
    if (e.fun) D.cor(CINZA).txt(xl, y + 13.6, e.fun, FUN, jl).cor(PRETO);
    if (e.vcc) D.cor(CINZA).txt(xl, y + 16.4, '24 Vcc', FUN * 0.85, jl).cor(PRETO);
  }
  function lampada(D, e, cx) {
    const x = e.x, y = e.y, on = cx.energ(e.id);
    D.ln(x, y, x, y + 3, e.a);
    if (on) D.add({ t: 'luz', x: x, y: H - (y + 8), r: 5, cor: e.cor });
    D.circ(x, y + 8, 5);
    const d = 3.5;
    D.ln(x - d, y + 8 - d, x + d, y + 8 + d).ln(x - d, y + 8 + d, x + d, y + 8 - d).ln(x, y + 13, x, y + 16, e.b);
    D.txt(x - 6.4, y + 6.6, e.id, ROT, 'MR').cor(CINZA).txt(x - 6.4, y + 10, e.fun || '', FUN, 'MR').txt(x - 6.4, y + 12.6, e.cor || '', FUN * 0.85, 'MR')
      .txt(x + 1.3, y + 2.6, 'X1', BOR, 'BL').txt(x + 1.3, y + 15.8, 'X2', BOR, 'BL').cor(PRETO);
  }
  function motor1(D, e, cx) {
    const x = e.x, y = e.y, on = cx.energ(e.id) && !(cx.S && cx.S.falhas[e.id === 'M3' || e.id === 'M2' ? 'falhaCond' : ''] && /cond/i.test(e.fun || ''));
    D.ln(x, y, x, y + 4, e.a).circ(x, y + 10, 6).ln(x, y + 16, x, y + 20, e.b);
    D.txt(x, y + 9.6, 'M', ROT, 'MC').txt(x, y + 13, '1~', BOR, 'MC');
    if (on) D.add({ t: 'rotor', x: x, y: H - (y + 10), r: 4.8, sentido: 'h' });
    D.txt(x - 7.4, y + 9, e.id, ROT, 'MR').cor(CINZA).txt(x - 7.4, y + 12.4, e.fun || '', FUN, 'MR').cor(PRETO);
    if (e.campo && e.bX) bornesCampo(D, e);
  }
  function caixaCarga(D, e, cx, rotulo, sub) {
    const x = e.x, y = e.y, on = cx.bob(e.id);
    D.ln(x, y, x, y + 4, e.a);
    if (on) D.add({ t: 'bobOn', x0: x - 7, y0: H - (y + 14), x1: x + 7, y1: H - (y + 4) });
    D.ret(x - 7, y + 4, x + 7, y + 14).ln(x, y + 14, x, y + 18, e.b);
    D.txt(x, y + 8.4, rotulo, ROT * 0.85, 'MC').cor(CINZA).txt(x, y + 11.8, sub, BOR, 'MC').cor(PRETO);
  }
  function alim(D, e, cx) {
    caixaCarga(D, e, cx, e.id, 'alim.');
    D.cor(CINZA).txt(e.x + 1.3, e.y + 2.8, 'L', BOR, 'BL').txt(e.x + 1.3, e.y + 17.4, 'N', BOR, 'BL').cor(PRETO);
  }
  function entrada(D, e, cx) {
    const x = e.x, y = e.y, on = cx.bob(e.id);
    D.ln(x, y, x, y + 4, e.a);
    if (on) D.add({ t: 'bobOn', x0: x - 7, y0: H - (y + 14), x1: x + 7, y1: H - (y + 4) });
    D.ret(x - 7, y + 4, x + 7, y + 14).ln(x, y + 14, x, y + 18, e.b);
    D.txt(x, y + 9, (e.bornes || ['DI'])[0], ROT * 0.8, 'MC');
    D.txt(x - 8.4, y + 8, e.id.split('.')[0], ROT, 'MR').cor(CINZA).txt(x - 8.4, y + 11.4, e.fun || '', FUN, 'MR').txt(x + 1.3, y + 17.4, (e.bornes || [])[1] || '', BOR, 'BL').cor(PRETO);
  }
  function valvula(D, e, cx) {
    const x = e.x, y = e.y, on = cx.bob(e.id);
    D.ln(x, y, x, y + 5, e.a);
    if (on) D.add({ t: 'bobOn', x0: x - 4, y0: H - (y + 12), x1: x + 4, y1: H - (y + 5) });
    D.ret(x - 4, y + 5, x + 4, y + 12).ln(x - 4, y + 12, x + 4, y + 5).ln(x, y + 12, x, y + 18, e.b);
    // válvula (gravata) ligada à bobina
    D.ln(x + 4, y + 8.5, x + 7, y + 8.5).pl([[x + 7, y + 5.5], [x + 11, y + 11.5], [x + 11, y + 5.5], [x + 7, y + 11.5]], null, 0, true);
    D.txt(x - 5.4, y + 8.5, e.id, ROT, 'MR').cor(CINZA).txt(x - 5.4, y + 11.9, e.fun || '', FUN, 'MR').txt(x + 1.3, y + 4, 'A1', BOR, 'BL').txt(x + 1.3, y + 16.8, 'A2', BOR, 'BL').cor(PRETO);
    if (cx.S) D.cor(on ? VERDE : CINZA).txt(x + 12.4, y + 8.5, on ? 'aberta' : 'fechada', FUN, 'ML').cor(PRETO);
    if (e.campo && e.bX) bornesCampo(D, e);
  }
  function luminaria(D, e, cx) {
    const x = e.x, y = e.y, on = cx.energ(e.id);
    D.ln(x, y, x, y + 3, e.a);
    if (on) D.add({ t: 'luz', x: x, y: H - (y + 8), r: 5, cor: 'amarela' });
    D.circ(x, y + 8, 5);
    const d = 3.5;
    D.ln(x - d, y + 8 - d, x + d, y + 8 + d).ln(x - d, y + 8 + d, x + d, y + 8 - d).ln(x, y + 13, x, y + 16, e.b);
    D.txt(x - 6.6, y + 8, e.id, ROT, 'MR').cor(CINZA).txt(x + 6.2, y + 8, e.fun || '', FUN, 'ML').cor(PRETO);
  }
  /** Potenciômetro (IEC 60617: resistor com o cursor): extremos à esquerda e à direita (x ± 6), cursor por baixo (y + 5). */
  function pot(D, e) {
    const x = e.x, y = e.y;
    D.ln(x - 6, y, x - 4, y).ln(x + 4, y, x + 6, y).ret(x - 4, y - 1.4, x + 4, y + 1.4);
    D.ln(x, y + 5, x, y + 1.5).pl([[x - 0.9, y + 3.1], [x, y + 1.5], [x + 0.9, y + 3.1]], null, 0, true);
    D.txt(x, y - 2.6, e.id, ROT, 'BC').cor(CINZA).txt(x, y - 5.8, e.fun || '', FUN, 'BC').cor(PRETO);
  }
  /** Transmissor 4–20 mA a 2 fios (bolha de instrumento de campo, ISA 5.1): letras de identificação (PT, LT, TT) e número da malha. */
  function transmissor(D, e, cx) {
    const x = e.x, y = e.y, cy = y + 10, on = cx.S && (cx.energ('U1.AI1') || cx.energ('U1.AI3'));
    D.ln(x, y, x, y + 4, e.a).ln(x, y + 16, x, y + 20, e.b);
    if (on) D.add({ t: 'bobOn', x0: x - 6.6, y0: H - (cy + 6.6), x1: x + 6.6, y1: H - (cy - 6.6) });
    D.circ(x, cy, 6).txt(x, cy - 1.1, e.tag || 'PT', 2.2, 'MC').txt(x, cy + 2.6, e.id.replace(/^\D+/, ''), 1.7, 'MC');
    D.cor(CINZA).txt(x + 1.2, y + 3.4, '+', BOR, 'BL').txt(x + 1.2, y + 18.8, '−', BOR, 'BL').cor(PRETO);
    D.txt(x + 7.2, cy - 0.4, e.id, ROT, 'BL').cor(CINZA).txt(x + 7.2, cy + 2.8, e.fun || '', FUN, 'BL').cor(PRETO);
    if (e.campo && e.bX) bornesCampo(D, e);
  }
  /** Régua de controle do equipamento (conector do inversor / soft-starter): bornes no topo, número e nome como no manual. */
  function conector(D, e, cx) {
    const y = e.y, x0 = e.x0, x1 = e.x1, y1 = y + 10;
    D.ret(x0, y, x1, y1);
    D.txt(x0 - 1.6, y + 4.2, e.rot, ROT, 'MR').cor(CINZA).txt(x0 - 1.6, y + 7.6, e.fun || '', FUN, 'MR').cor(PRETO);
    e.bornes.forEach(function (b) {
      const on = b.tipo === 'di' ? cx.bob(b.id) : b.tipo === 'do' ? !!(cx.S && cx.S.saida[b.id]) : false;
      if (on) D.add({ t: 'bobOn', x0: b.x - 3.6, y0: H - (y1 - 0.5), x1: b.x + 3.6, y1: H - (y + 1.6) });
      D.cheio(b.x - 1.1, y - 1.1, b.x + 1.1, y + 1.1).circ(b.x, y, 1.1);
      D.txt(b.x, y + 4.4, b.n, BOR * 1.2, 'MC').cor(CINZA).txt(b.x, y + 7.7, b.s, BOR * 0.95, 'MC').cor(PRETO);
    });
    if (e.nota) D.cor(CINZA).txt(x0, y1 + 3.2, e.nota, FUN * 0.9, 'BL').cor(PRETO);
  }
  /** Tabela de parâmetros do equipamento (fábrica, 2 fios e 3 fios), com a coluna da ligação desenhada destacada, e as notas. */
  function tabelaParametros(D, f) {
    const P = f.parametros;
    if (!P) return;
    // tabelas longas (PID, vetorial) ficam mais compactas para caber acima do carimbo
    const n = P.linhas.length + 1, rh = n > 34 ? 3.2 : 3.75, th = n > 34 ? 1.36 : 1.5;
    const x0 = 325, cols = [11.5, 33.5, 11.5, 14.25, 14.25], Wt = cols.reduce(function (a, b) { return a + b; }, 0);
    D.camada('CMD-PARAMETROS');
    D.txt(x0, 16.5, P.titulo, 2.6, 'BL').cor(CINZA).txt(x0, 20, P.sub, 1.45, 'BL').cor(PRETO);
    const y0 = 22.5;
    let xa = x0;
    for (let i = 0; i < P.ativa; i++) xa += cols[i];
    D.cheio(xa, y0, xa + cols[P.ativa], y0 + rh * n, '255,238,186');
    let y = tabela(D, x0, y0, cols, [P.cols].concat(P.linhas), rh, th, true);
    D.cor(CINZA).txt(x0, y + 3, 'Coluna destacada: ligação desenhada nesta folha (' + P.cols[P.ativa] + ').', 1.45, 'BL').cor(PRETO);
    y += 7;
    D.txt(x0, y, 'NOTAS DE PARAMETRIZAÇÃO', 2.1, 'BL'); y += 1.4;
    // notas: o maior corpo de letra que cabe até o carimbo (y ≈ 258 mm)
    const fsN = [1.5, 1.4, 1.3, 1.2].find(function (h) {
      const linhas = P.notas.reduce(function (a, s2, i) { return a + quebrar((i + 1) + '. ' + s2, h, Wt * 0.9).length; }, 0);
      return y + linhas * h * 1.7 + P.notas.length * 0.8 <= 257;
    }) || 1.2;
    P.notas.forEach(function (s2, i) { quebrar((i + 1) + '. ' + s2, fsN, Wt * 0.9).forEach(function (l) { y += fsN * 1.7; D.txt(x0, y, l, fsN, 'BL'); }); y += 0.8; });
    D.camada('CMD-COMANDO');
  }

  /**
   * Gráfico da folha 1, abaixo do motor (lado da força): perfil de partida e parada da soft-starter ou curva V/f do inversor.
   * f.curva: { titulo, ex, ey, xmax, ymax, series: [{ pts, rot, cor: 'v' | 'c', trac }], pontos: [[x, y, rot]], marcas: [{ x, rot }], hs: [{ y, rot }], nota }.
   */
  function graficoCurva(D, f) {
    const C = f.curva;
    if (!C) return;
    const mot = f.els.filter(function (e) { return e.t === 'motor3' || e.t === 'motor6'; });
    const yMot = mot.length ? Math.max.apply(null, mot.map(function (e) { return e.cy + e.r; })) : 150;
    const x0 = 38, w = 98, top = Math.max(yMot + 18, 178), yt = top + 12, h = Math.max(28, Math.min(44, 270 - top - 26)), yb = yt + h;
    const px = function (x) { return x0 + w * Math.max(0, Math.min(C.xmax, x)) / C.xmax; };
    const py = function (y) { return yb - h * Math.max(0, Math.min(C.ymax, y)) / C.ymax; };
    const passo = function (max, n) { const r = max / n, b = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 2.5, 5, 10].map(function (k) { return k * b; }).find(function (s) { return s >= r; }); };
    D.camada('CMD-PARAMETROS');
    D.txt(x0 - 8, top, C.titulo, 2.1, 'BL');
    // eixos, grade e escalas
    const sy = C.ymax <= 130 ? 25 : passo(C.ymax, 5), sx = passo(C.xmax, 6);
    for (let v = 0; v <= C.ymax + 1e-9; v += sy) {
      if (v > 0) D.cor('200,200,200').ln(x0, py(v), x0 + w, py(v)).cor(PRETO);
      D.cor(CINZA).txt(x0 - 1.2, py(v), String(Math.round(v)), 1.45, 'MR').cor(PRETO);
    }
    for (let v = 0; v <= C.xmax + 1e-9; v += sx) { D.ln(px(v), yb, px(v), yb + 0.9); D.cor(CINZA).txt(px(v), yb + 3.2, App.ComandoCalc.fmt(v, sx < 1 ? 1 : 0), 1.45, 'BC').cor(PRETO); }
    D.ln(x0, yt - 2, x0, yb).ln(x0, yb, x0 + w + 2, yb);
    D.cor(CINZA).txt(x0 - 8, top + 4, C.ey, 1.5, 'BL').txt(x0 + w + 3, yb + 0.6, C.ex, 1.5, 'BL').cor(PRETO);
    // linhas de referência (parâmetros): rótulo acima da linha, ou abaixo quando outra linha está perto
    let yAnt = -99;
    (C.hs || []).slice().sort(function (a, b) { return b.y - a.y; }).forEach(function (r) {
      const y = py(r.y), baixo = y - yAnt < 3;
      D.cor(CINZA).trac(x0, y, x0 + w, y, 1.2, 0.8).txt(x0 + w - 0.5, baixo ? y + 2.2 : y - 0.7, r.rot, 1.4, 'BR').cor(PRETO);
      yAnt = y;
    });
    // marcas no tempo / frequência: rótulos acima do gráfico, escalonados quando ficam perto
    let ult = -99, nivel = 0;
    (C.marcas || []).slice().sort(function (a, b) { return a.x - b.x; }).forEach(function (m) {
      const x = px(m.x);
      nivel = x - ult < 24 ? nivel + 1 : 0; ult = x;
      if (m.linha) D.cor(CINZA).trac(x, yb, x, yt - 1, 1, 0.8);
      else D.cor(CINZA).ln(x, yb, x, yb - 1.5);
      D.txt(Math.max(x0 + 8, Math.min(x, x0 + w - 6)), yt - 1.4 - 2.5 * Math.min(nivel, 2), m.rot, 1.4, 'BC').cor(PRETO);
    });
    // curvas
    (C.series || []).forEach(function (s) {
      const pts = s.pts.map(function (q) { return [px(q[0]), py(q[1])]; });
      D.cor(s.cor === 'v' ? AZUL : CINZA);
      if (s.trac) for (let i = 1; i < pts.length; i++) D.trac(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 1.4, 0.9);
      else D.pl(pts, null, 0.35);
      D.cor(PRETO);
    });
    (C.pontos || []).forEach(function (q) { D.cor(AZUL).disco(px(q[0]), py(q[1]), 0.55).cor(PRETO).txt(px(q[0]) + (q[0] ? 1.2 : 1.8), py(q[1]) - (q[0] ? 1.4 : 2.2), q[2], 1.4, 'BR'.replace('R', q[0] >= 60 ? 'R' : 'L')); });
    // legenda e nota
    let xl = x0, yl = yb + 7.5;
    (C.series || []).forEach(function (s) {
      D.cor(s.cor === 'v' ? AZUL : CINZA);
      if (s.trac) D.trac(xl, yl - 0.6, xl + 6, yl - 0.6, 1.4, 0.9); else D.ln(xl, yl - 0.6, xl + 6, yl - 0.6, null, 0.35);
      D.cor(PRETO).txt(xl + 7.5, yl, s.rot, 1.5, 'BL');
      xl += 11 + largTexto(s.rot, 1.5);
    });
    if (C.nota) quebrar(C.nota, 1.45, w + 6).forEach(function (l, i) { D.cor(CINZA).txt(x0 - 8, yl + 3.6 + 2.5 * i, l, 1.45, 'BL').cor(PRETO); });
    D.camada('CMD-COMANDO');
  }

  /* ------------------------------------------------------------------ símbolos da força */
  function poloContato(D, x, y, fech, ra, rb, tipo) {
    // tipo: 'contator' (semicírculo no fixo), 'disj' (× no fixo)
    D.ln(x, y, x, y + 7.5, ra).ln(x, y + 14.5, x, y + 22, rb);
    D.ln(x, y + 14.5, fech ? x : x - 3.9, fech ? y + 7.5 : y + 8.2, rb);
    if (tipo === 'disj') D.ln(x - 1, y + 6.5, x + 1, y + 8.5).ln(x - 1, y + 8.5, x + 1, y + 6.5);
    else D.arco(x, y + 8.8, 1.3, -90, -270);
  }
  function contator3(D, e, cx) {
    const f = cx.bob(e.dev);
    e.xs.forEach(function (x, i) {
      poloContato(D, x, e.y, f, e.a[i], e.b[i], 'contator');
      D.cor(CINZA).txt(x + 1.6, e.y + 4.6, String(2 * i + 1), BOR, 'BL').txt(x + 1.6, e.y + 21, String(2 * i + 2), BOR, 'BL').cor(PRETO);
    });
    D.trac(e.xs[2] - 2, e.y + 11.4, e.xs[0] - 6, e.y + 11.4);
    D.txt(e.xs[0] - 7, e.y + 12.4, e.dev, ROT, 'BR');
    if (e.fun) D.cor(CINZA).txt(e.xs[0] - 7, e.y + 15.4, e.fun, FUN, 'BR').cor(PRETO);
  }
  function disj3(D, e, cx) {
    const f = cx.lig(e.id);
    e.xs.forEach(function (x, i) {
      poloContato(D, x, e.y, f, e.a[i], e.b[i], 'disj');
      D.cor(CINZA).txt(x + 1.3, e.y + 4.6, String(2 * i + 1), BOR, 'BL').txt(x + 1.3, e.y + 21, String(2 * i + 2), BOR, 'BL').cor(PRETO);
    });
    const xm = e.xs[0] - 8, ym = e.y + 11.4;
    D.trac(e.xs[2] - 2, ym, xm, ym);
    D.pl([[xm, ym + 1.4], [xm, ym - 1.4], [xm - 2.2, ym - 1.4], [xm - 2.2, ym + 1.4]]);
    D.ret(xm - 7.4, ym - 2, xm - 3, ym + 2).txt(xm - 5.2, ym, 'I>', BOR, 'MC');
    D.txt(xm - 8.6, ym + 1, e.id, ROT, 'BR').cor(CINZA).txt(xm - 8.6, ym + 4, e.fun || '', FUN, 'BR').cor(PRETO);
    estadoDisj(D, e, cx, e.xs[0] - 22, e.y + 1.5);
  }
  function estadoDisj(D, e, cx, x, y) {
    if (!cx.S) return;
    if (cx.S.trip[e.id]) D.cor(VERM).txt(x, y, 'desarmado', FUN, 'BL').cor(PRETO);
    else if (!cx.S.liga[e.id]) D.cor(CINZA).txt(x, y, 'desligado', FUN, 'BL').cor(PRETO);
    D.alvo(e.xs[0] - 26, e.y, e.xs[2] + 3, e.y + e.h, e.id, 'chave');
  }
  /** Disjuntor-motor (h 30): polo com o × no contato fixo e, embaixo, o disparador térmico (degrau) e o magnético (I>) de cada polo. */
  function dm3(D, e, cx) {
    const f = cx.lig(e.id), y = e.y;
    e.xs.forEach(function (x, i) {
      D.ln(x, y, x, y + 5, e.a[i]).ln(x - 1, y + 4, x + 1, y + 6).ln(x - 1, y + 6, x + 1, y + 4);
      D.ln(x, y + 11.5, f ? x : x - 3.6, f ? y + 5 : y + 5.6, e.b[i]).ln(x, y + 11.5, x, y + 15, e.b[i]);
      D.ret(x - 4, y + 15, x + 4, y + 26);
      if (!e.soMag) {
        D.ln(x - 4, y + 20.5, x + 4, y + 20.5);
        D.pl([[x - 1.6, y + 15.8], [x - 1.6, y + 17], [x + 1.2, y + 17], [x + 1.2, y + 19.2], [x - 1.6, y + 19.2], [x - 1.6, y + 20]]);
        D.txt(x, y + 23.3, 'I>', BOR, 'MC');
      } else D.txt(x, y + 20.5, 'I>', BOR + 0.3, 'MC');
      D.ln(x, y + 26, x, y + 30, e.b[i]);
      D.cor(CINZA).txt(x + 1.2, y + 3.6, String(2 * i + 1), BOR, 'BL').txt(x + 4.6, y + 29.6, String(2 * i + 2), BOR, 'BL').cor(PRETO);
    });
    const xm = e.xs[0] - 9;
    D.trac(e.xs[2] - 1.8, y + 8.3, xm, y + 8.3).trac(xm, y + 8.3, xm, y + 20.5).trac(xm, y + 20.5, e.xs[0] - 4, y + 20.5);
    D.ret(xm - 3, y + 6, xm + 0.2, y + 10.6).ln(xm - 1.4, y + 6, xm - 1.4, y + 10.6).ln(xm - 3, y + 8.3, xm + 0.2, y + 8.3);
    D.txt(xm - 1.5, y + 15.4, e.id, ROT, 'BR').cor(CINZA).txt(xm - 1.5, y + 18.4, e.fun || '', FUN, 'BR').cor(PRETO);
    estadoDisj(D, e, cx, e.xs[0] - 24, y + 1.5);
  }
  function fus3(D, e, cx) {
    e.xs.forEach(function (x, i) {
      D.ln(x, e.y, x, e.y + 4, e.a[i]).ret(x - 1.6, e.y + 4, x + 1.6, e.y + 13).ln(x, e.y + 4, x, e.y + 13, e.a[i]).ln(x, e.y + 13, x, e.y + 18, e.b[i]);
    });
    D.txt(e.xs[0] - 3.4, e.y + 10, 'F1-F3', ROT, 'BR').cor(CINZA).txt(e.xs[0] - 3.4, e.y + 13, e.fun || '', FUN, 'BR').cor(PRETO);
    if (cx.S && cx.S.trip[e.id]) D.cor(VERM).txt(e.xs[0] - 3.4, e.y + 16, 'queimados', FUN, 'BR').cor(PRETO);
  }
  function termico3(D, e, cx) {
    const y = e.y;
    D.cor(CINZA);
    D.trac(e.xs[0] - 4.2, y + 3, e.xs[2] + 4.6, y + 3).trac(e.xs[2] + 4.6, y + 3, e.xs[2] + 4.6, y + 15).trac(e.xs[2] + 4.6, y + 15, e.xs[0] - 4.2, y + 15).trac(e.xs[0] - 4.2, y + 15, e.xs[0] - 4.2, y + 3);
    D.cor(PRETO);
    e.xs.forEach(function (x, i) {
      D.pl([[x, y], [x, y + 6], [x + 2.2, y + 6], [x + 2.2, y + 12], [x, y + 12], [x, y + 18]], e.a[i]);
      D.cor(CINZA).txt(x - 1.2, y + 4.4, String(2 * i + 1), BOR, 'BR').txt(x - 1.2, y + 17.6, String(2 * i + 2), BOR, 'BR').cor(PRETO);
    });
    D.txt(e.xs[0] - 6, y + 10, e.id, ROT, 'BR');
    if (cx.S && cx.S.trip[e.id]) D.cor(VERM).txt(e.xs[0] - 6, y + 13.4, 'disparado', FUN, 'BR').cor(PRETO);
  }
  function soft3(D, e, cx) {
    const y = e.y, x0 = e.xs[0] - 5, x1 = e.xs[2] + 5;
    e.xs.forEach(function (x, i) { D.ln(x, y, x, y + 4, e.a[i]).ln(x, y + 22, x, y + 26, e.b[i]); });
    D.ret(x0, y + 4, x1, y + 22);
    // tiristores em antiparalelo e a rampa
    const xm = (x0 + x1) / 2;
    D.pl([[xm - 9, y + 17], [xm - 4, y + 17], [xm + 2, y + 9], [xm + 9, y + 9]]);
    D.cor(CINZA).txt(xm, y + 20.6, 'rampa', BOR, 'MC').cor(PRETO);
    D.txt(x0 - 1.4, y + 12, e.id, ROT, 'BR').cor(CINZA).txt(x0 - 1.4, y + 15, e.fun || '', FUN, 'BR').cor(PRETO);
    ['1L1', '3L2', '5L3'].forEach(function (b, i) { D.cor(CINZA).txt(e.xs[i] + 1.1, y + 3.4, b, BOR * 0.9, 'BL').txt(e.xs[i] + 1.1, y + 25.4, ['2T1', '4T2', '6T3'][i], BOR * 0.9, 'BL').cor(PRETO); });
    if (cx.S) {
      const Dv = cx.S.dev[e.id] || {};
      if (cx.S.falhas[e.id]) D.cor(VERM).txt(x1 + 2, y + 13, 'FALHA', FUN, 'ML').cor(PRETO);
      else if (Dv.saida) D.cor(VERM).txt(x1 + 2, y + 13, Dv.parando ? 'parada ' + (Dv.v || 0) + ' % Un' : Dv.p >= 1 ? 'tensão plena' : Dv.i ? (Dv.i >= 500 ? 'pulso 500 % In' : 'limite ' + Dv.i + ' % In') : 'rampa ' + (Dv.v || 0) + ' % Un', FUN, 'ML').cor(PRETO);
    }
  }
  function inv3(D, e, cx) {
    const y = e.y, x0 = e.xs[0] - 6, x1 = e.xs[2] + 6;
    e.xs.forEach(function (x, i) { D.ln(x, y, x, y + 4, e.a[i]).ln(x, y + 26, x, y + 30, e.b[i]); });
    D.ret(x0, y + 4, x1, y + 26).ln(x0, y + 26, x1, y + 4);
    D.txt(x0 + 3, y + 9, '~', ROT * 1.3, 'MC').txt(x1 - 3.2, y + 21.4, '~', ROT * 1.3, 'MC').cor(CINZA).txt(x1 - 3.4, y + 24.6, 'f var.', BOR * 0.85, 'MC').cor(PRETO);
    (e.sch ? ['R/L1', 'S/L2', 'T/L3'] : ['R', 'S', 'T']).forEach(function (b, i) { D.cor(CINZA).txt(e.xs[i] + 1.1, y + 3.4, b, BOR * (e.sch ? 0.85 : 1), 'BL').txt(e.xs[i] + 1.1, y + 29.4, (e.sch ? ['U/T1', 'V/T2', 'W/T3'] : ['U', 'V', 'W'])[i], BOR * (e.sch ? 0.85 : 1), 'BL').cor(PRETO); });
    D.txt(x0 - 1.4, y + 14, e.id, ROT, 'BR').cor(CINZA).txt(x0 - 1.4, y + 17, e.fun || '', FUN, 'BR').cor(PRETO);
    if (cx.S) {
      const Dv = cx.S.dev[e.id] || { freq: 0 };
      D.cor(cx.S.falhas[e.id] ? VERM : CINZA).txt(x1 + 2, y + 15, cx.S.falhas[e.id] ? 'FALHA' : App.ComandoCalc.fmt(Dv.freq || 0, 1) + ' Hz', FUN, 'ML').cor(PRETO);
    }
  }
  function resist3(D, e, cx) {
    const st = cx.tri(e.id), y = e.y;
    e.xs.forEach(function (x, i) {
      D.ln(x, y, x, y + 5, e.a[i]);
      if (st.gira) D.add({ t: 'calor', x0: x - 1.8, y0: H - (y + 16), x1: x + 1.8, y1: H - (y + 5) });
      D.ret(x - 1.8, y + 5, x + 1.8, y + 16).ln(x, y + 16, x, y + 21);
    });
    D.ln(e.xs[0], y + 21, e.xs[2], y + 21).disco(e.xs[1], y + 21, 0.5);
    D.txt(e.xs[2] + 4, y + 11, e.id, ROT, 'BL').cor(CINZA).txt(e.xs[2] + 4, y + 14.4, e.fun || '', FUN, 'BL').cor(PRETO);
    if (st.gira) D.cor(VERM).txt(e.xs[1], y + 25.4, 'aquecendo', FUN, 'MC').cor(PRETO);
  }
  function terraSimb(D, x, y) {
    D.cor(VERDE).ln(x, y, x, y + 2.4).ln(x - 2.2, y + 2.4, x + 2.2, y + 2.4).ln(x - 1.4, y + 3.4, x + 1.4, y + 3.4).ln(x - 0.6, y + 4.4, x + 0.6, y + 4.4).cor(PRETO);
  }
  function motor3(D, e, cx) {
    const st = cx.tri(e.id);
    const ang = [-124, -90, -56], nomes = ['U1', 'V1', 'W1'];
    e.xs.forEach(function (x, i) {
      const a = ang[i] * Math.PI / 180, px = e.cx + e.r * Math.cos(a), py = e.cy + e.r * Math.sin(a);
      D.pl([[x, e.y], [x, e.y + 4], [px, py]], e.a[i]);
      D.cor(CINZA).txt(x + (i === 0 ? -1.2 : 1.2), e.y + 3.4, nomes[i], BOR, i === 0 ? 'BR' : 'BL').cor(PRETO);
    });
    D.cheio(e.cx - e.r * 0.7, e.cy - e.r * 0.7, e.cx + e.r * 0.7, e.cy + e.r * 0.7).circ(e.cx, e.cy, e.r);
    D.txt(e.cx, e.cy - 1, 'M', ROT * 1.6, 'MC').txt(e.cx, e.cy + 4.6, '3~', ROT * 0.9, 'MC');
    giro(D, e, st, cx);
    // PE
    D.cor(VERDE).ln(e.cx + e.r, e.cy, e.cx + e.r + 5, e.cy).cor(PRETO); terraSimb(D, e.cx + e.r + 5, e.cy);
    D.cor(CINZA).txt(e.cx + e.r + 1, e.cy - 1, 'PE', BOR, 'BL').cor(PRETO);
    D.txt(e.cx - e.r - 2, e.cy - 3, e.id, ROT, 'MR').cor(CINZA).txt(e.cx - e.r - 2, e.cy + 0.6, e.fun || '', FUN, 'MR').cor(PRETO);
  }
  function giro(D, e, st, cx) {
    if (!cx.S) return;
    let sentido = st.sentido, pct = null;
    if (e.via && cx.S.dev[e.via]) {
      const Dv = cx.S.dev[e.via];
      if (Dv.sentido) sentido = Dv.sentido;
      const tv = (cx.f.els.find(function (o) { return o.id === e.via && o.xs; }) || {}).t;
      pct = tv === 'inv3' ? (Dv.freq || 0) / 60 : Dv.p || 0;
    }
    if (st.gira) {
      D.add({ t: 'rotor', x: e.cx, y: H - e.cy, r: e.r - 2.4, sentido: sentido, vel: pct == null ? 1 : Math.max(0.15, pct) });
      D.cor(VERM).txt(e.cx - e.r - 2, e.cy + 4, (st.ligacao ? (st.ligacao === 'Y' ? 'estrela' : 'triângulo') + ' · ' : '') + (sentido === 'a' ? 'anti-horário' : 'horário') + (pct != null ? ' · ' + Math.round(pct * 100) + ' %' : ''), FUN, 'MR').cor(PRETO);
    } else if (st.falta) D.cor(VERM).txt(e.cx - e.r - 2, e.cy + 4, 'falta de fase', FUN, 'MR').cor(PRETO);
  }
  function motor6(D, e, cx) {
    const st = cx.tri(e.id);
    const top = [-124, -90, -56], bot = [124, 90, 56];
    e.xs.forEach(function (x, i) {
      let a = top[i] * Math.PI / 180;
      D.pl([[x, e.y], [x, e.y + 4], [e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)]], e.a[i]);
      a = bot[i] * Math.PI / 180;
      D.pl([[e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)], [x, e.cy + 16]], e.z[i]);
      D.cor(CINZA).txt(x + (i === 0 ? -1.2 : 1.2), e.y + 3.4, ['U1', 'V1', 'W1'][i], BOR, i === 0 ? 'BR' : 'BL').cor(PRETO);
    });
    D.cheio(e.cx - e.r * 0.7, e.cy - e.r * 0.7, e.cx + e.r * 0.7, e.cy + e.r * 0.7).circ(e.cx, e.cy, e.r);
    D.txt(e.cx, e.cy - 1, 'M', ROT * 1.6, 'MC').txt(e.cx, e.cy + 4.6, '3~', ROT * 0.9, 'MC');
    giro(D, e, st, cx);
    D.cor(VERDE).ln(e.cx + e.r, e.cy, e.cx + e.r + 5, e.cy).cor(PRETO); terraSimb(D, e.cx + e.r + 5, e.cy);
    D.txt(e.cx - e.r - 2, e.cy - 3, e.id, ROT, 'MR').cor(CINZA).txt(e.cx - e.r - 2, e.cy + 0.6, e.fun || '', FUN, 'MR').cor(PRETO);
  }
  function borne(D, e) {
    D.cheio(e.x - 1.1, e.y - 1.1, e.x + 1.1, e.y + 1.1).circ(e.x, e.y, 1.1);
    D.cor(CINZA).txt(e.x + 1.7, e.y + 0.2, e.regua + ':' + e.borne, BOR * 0.9, 'ML').cor(PRETO);
  }

  /** Espelho de contatos (referência cruzada) sob o trilho de baixo: NA à esquerda, NF à direita, com a coluna da folha. */
  function espelho(D, f, e) {
    const na = [], nf = [];
    f.els.forEach(function (o) {
      if (o.t === 'contator3' && o.dev === e.dev) o.xs.forEach(function (x, i) { na.push((2 * i + 1) + '-' + (2 * i + 2) + ' /' + f.coluna(x)); });
      if (o.t === 'contato' && o.dev === e.dev && (!o.op || o.op === 'tempo')) (o.k === 'NA' ? na : nf).push(o.bornes.join('-') + ' /' + f.coluna(o.x));
    });
    D.camada('CMD-REFERENCIA');
    if (e.refLado) {   // bobina fora do trilho de baixo: a referência vai ao lado, acima da bobina
      na.map(function (t) { return 'NA ' + t; }).concat(nf.map(function (t) { return 'NF ' + t; })).forEach(function (t, i, L) { D.cor(CINZA).txt(e.x + 1.6, e.y - 1.4 - (L.length - 1 - i) * 2.8, t, BOR, 'BL'); });
      D.cor(PRETO).camada('CMD-COMANDO');
      return;
    }
    const x = e.x, y = f.yN + 3, n = Math.max(na.length, nf.length, 1), rh = 3.1;
    D.ln(x, y, x, y + 3.2 + n * rh).ln(x - 11, y + 3.2, x + 11, y + 3.2);
    D.cor(CINZA).txt(x - 5.5, y + 2.4, 'NA', BOR, 'BC').txt(x + 5.5, y + 2.4, 'NF', BOR, 'BC');
    na.forEach(function (t, i) { D.txt(x - 1, y + 3.2 + (i + 1) * rh - 0.6, t, BOR, 'BR'); });
    nf.forEach(function (t, i) { D.txt(x + 1, y + 3.2 + (i + 1) * rh - 0.6, t, BOR, 'BL'); });
    D.cor(PRETO).camada('CMD-COMANDO');
  }

  /* ------------------------------------------------------------------ folha 1 */
  function moldura(D, f, ctx, folha, titulo) {
    D.camada('CMD-FOLHA');
    D.ret(f.x0, f.y0, f.x1, f.y1).ln(f.x0, f.y0 + 5, f.x1, f.y0 + 5);
    const cw = (f.x1 - f.x0) / f.cols;
    for (let k = 0; k < f.cols; k++) {
      const x0 = f.x0 + k * cw;
      if (k) D.ln(x0, f.y0, x0, f.y0 + 5);
      D.cor(CINZA).txt(x0 + cw / 2, f.y0 + 2.5, String(k + 1), 1.8, 'MC').cor(PRETO);
    }
    D.camada('CMD-COMANDO');
    return carimbo(D, f, ctx, folha, titulo);
  }
  function carimbo(D, f, ctx, folha, titulo) {
    D.camada('CMD-CARIMBO');
    const emp = (ctx && ctx.empresa) || {}, cli = (ctx && ctx.cliente) || {}, p = f.p || {};
    const x0 = f.x1 - 182, x1 = f.x1, y0 = f.y1 - 30, y1 = f.y1;
    D.ret(x0, y0, x1, y1).ln(x0 + 46, y0, x0 + 46, y1).ln(x0 + 46, y0 + 11, x1, y0 + 11).ln(x0 + 46, y0 + 21, x1, y0 + 21).ln(x1 - 26, y0 + 21, x1 - 26, y1).ln(x1 - 62, y0 + 21, x1 - 62, y1);
    const nomeEmp = emp.razao || emp.nomeFantasia || emp.nomeCurto || '';
    D.txtCabe = function (x, y, s, h, j, larg) { const w = largTexto(s, h) * 1.18; return this.txt(x, y, s, w > larg && larg > 0 ? h * larg / w : h, j); };   // folga: maiúsculas e acentos são mais largos que a média
    D.txtCabe(x0 + 23, y0 + 24.5, nomeEmp, 2.2, 'MC', 43);
    D.cor(CINZA).txtCabe(x0 + 23, y0 + 27.6, emp.responsavel ? emp.responsavel + (emp.registro ? ' · ' + (emp.registroTipo || 'CFT-BR') + ' ' + emp.registro : '') : '', 1.5, 'MC', 43).cor(PRETO);
    D.cor(AZUL).txt(x0 + 48, y0 + 3.2, 'Obra / cliente', 1.5, 'BL').cor(PRETO);
    D.txtCabe(x0 + 48, y0 + 8, p.obra || cli.nome || '', 2.4, 'BL', 128);
    D.cor(AZUL).txt(x0 + 48, y0 + 14.2, 'Desenho', 1.5, 'BL').cor(PRETO);
    D.txtCabe(x0 + 48, y0 + 18.6, titulo, 2.4, 'BL', 128);
    [['Data', p.data ? p.data.split('-').reverse().join('/') : ''], ['Escala', 'sem escala'], ['Folha', folha]].forEach(function (c, i) {
      const xa = [x0 + 48, x1 - 60, x1 - 24][i];
      D.cor(AZUL).txt(xa, y0 + 24.2, c[0], 1.5, 'BL').cor(PRETO).txt(xa, y0 + 28.4, c[1], i === 2 ? 2.6 : 2.0, 'BL');
    });
    if (p.desenhista) D.cor(CINZA).txt(x0 + 80, y0 + 28.4, 'Des.: ' + p.desenhista, 1.5, 'BL').cor(PRETO);
    D.camada('CMD-COMANDO');
    return { logo: { x: x0 + 3, y: H - (y0 + 20.5), w: 40, h: 18 } };
  }
  function numerosFios(D, f) {
    D.camada('CMD-FIOS').cor(CINZA);
    const feitos = {};
    f.fios.forEach(function (w) {
      const n = f.numFio && f.numFio[w.rede];
      if (!n || feitos[w.rede]) return;
      for (let i = 0; i + 1 < w.pts.length; i++) {
        const a = w.pts[i], b = w.pts[i + 1];
        if (Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) >= 4.5) { D.txt(a[0] - 0.8, (a[1] + b[1]) / 2, n, NUMF, 'MR'); feitos[w.rede] = true; return; }
      }
    });
    D.cor(PRETO).camada('CMD-COMANDO');
  }
  /** Folha 1: força e comando. sim: {S, R} para a tela (estado da simulação); sem sim, o desenho em repouso (desenergizado). */
  function folhaDiagrama(f, ctx, opc) {
    opc = opc || {};
    const D = new Des(), cx = new Ctx(f, opc.sim);
    const c = moldura(D, f, ctx, opc.folha || '1/2', f.titulo + ' · força e comando');
    D.camada('CMD-COMANDO');
    D.cor(CINZA).txt(f.x0 + 3, f.y0 + 9, 'FORÇA', 2, 'BL').txt(148, f.y0 + 9, 'COMANDO', 2, 'BL').cor(PRETO);
    D.cor(CINZA).ln(146, f.y0 + 7, 146, f.yN + 28).cor(PRETO);
    f.caixas.forEach(function (b) {
      D.cor(CINZA); D.trac(b.x0, b.y0, b.x1, b.y0).trac(b.x1, b.y0, b.x1, b.y1).trac(b.x1, b.y1, b.x0, b.y1).trac(b.x0, b.y1, b.x0, b.y0);
      [].concat(b.rot).forEach(function (l, i) { D.txt(b.rx || b.x0 + 1.5, b.y1 + 3.4 + i * 2.8, l, FUN * 0.9, 'BL'); });
      D.cor(PRETO);
    });
    f.fios.forEach(function (w) { D.pl(w.pts, w.rede); });
    f.pontos.forEach(function (pt) { D.disco(pt.x, pt.y, 0.6, pt.rede); });
    const fns = { contato: contato, fusivel: fusivel, disj1: disj1, bobina: bobina, lampada: lampada, motor1: motor1, alim: alim, entrada: entrada, valvula: valvula, luminaria: luminaria, pot: pot,
      contator3: contator3, disj3: disj3, dm3: dm3, fus3: fus3, termico3: termico3, soft3: soft3, inv3: inv3, resist3: resist3, motor3: motor3, motor6: motor6, borne: borne, conector: conector, transmissor: transmissor };
    f.els.forEach(function (e) {
      D.camada(e.xs || e.forca || e.t === 'borne' && e.regua === 'X1' ? 'CMD-FORCA' : 'CMD-COMANDO');
      const fn = fns[e.t]; if (fn) fn(D, e, cx);
      if (e.t === 'bobina') espelho(D, f, e);
    });
    D.camada('CMD-COMANDO');
    f.textos.forEach(function (t) { D.txt(t.x, t.y, t.s, t.cls === 'rot' ? ROT : t.cls === 'fun' ? FUN : BOR, 'B' + (t.anc === 'middle' ? 'C' : t.anc === 'end' ? 'R' : 'L')); });
    numerosFios(D, f);
    tabelaParametros(D, f);
    graficoCurva(D, f);
    return { w: W, h: H, itens: D.itens, logo: c.logo, nome: f.titulo };
  }

  /* ------------------------------------------------------------------ folha 2: materiais, bornes, dimensionamento e legenda */
  function tabela(D, x0, y0, cols, linhas, rh, h, cab) {
    const Wt = cols.reduce(function (a, b) { return a + b; }, 0);
    D.ret(x0, y0, x0 + Wt, y0 + rh * linhas.length);
    linhas.forEach(function (row, i) {
      if (i) D.ln(x0, y0 + rh * i, x0 + Wt, y0 + rh * i);
      let x = x0;
      row.forEach(function (v, j) {
        const larg = cols[j] - 1.6;
        const s = String(v), w = largTexto(s, h);
        D.cor(i === 0 && cab ? AZUL : PRETO).txt(x + 0.8, y0 + rh * i + rh / 2, s, w > larg ? h * larg / w : h, 'ML');
        x += cols[j];
      });
    });
    D.cor(PRETO);
    let x = x0;
    cols.slice(0, -1).forEach(function (cw) { x += cw; D.ln(x, y0, x, y0 + rh * linhas.length); });
    return y0 + rh * linhas.length;
  }
  function quebrar(s, h, larg) {
    const max = Math.max(10, Math.floor(larg / (h * LARG)));
    const out = []; let linha = '';
    String(s).split(' ').forEach(function (w) { if ((linha + ' ' + w).trim().length > max) { if (linha) out.push(linha); linha = w; } else linha = (linha + ' ' + w).trim(); });
    if (linha) out.push(linha);
    return out;
  }
  function folhaMateriais(f, ctx, opc) {
    opc = opc || {};
    const D = new Des();
    const c = moldura(D, f, ctx, opc.folha || '2/2', f.titulo + ' · materiais, bornes e legenda');
    D.camada('CMD-MATERIAIS');
    D.txt(f.x0 + 4, 20, 'LISTA DE MATERIAIS', 3.2, 'BL');
    const linhas = [['Ref.', 'Descrição', 'Qtd.']].concat(f.materiais.map(function (m) { return [m.ref, m.desc, m.qtd]; }));
    let y = tabela(D, f.x0 + 4, 23, [16, 196, 12], linhas, 5.2, 1.85, true);
    // dimensionamento
    const d = f.dims, p = f.p, C = App.ComandoCalc;
    y += 7;
    D.txt(f.x0 + 4, y, 'DIMENSIONAMENTO E NOTAS', 3.2, 'BL'); y += 4;
    const notas = [];
    if (C.modelo(p.modelo).motor) {
      notas.push('Motor ' + C.fmt(d.cv, 2) + ' cv (' + C.fmt(d.kW, 2) + ' kW), ' + d.V + ' V, corrente nominal In = ' + C.fmt(d.In, 1) + ' A' + (Number(p.inPlaca) > 0 ? ' (placa)' : ' (P / (√3 · V · η · cos φ), valores típicos de motor 4 polos; confira a placa)') + '; partida direta ≈ 6 a 8 × In.');
      if (p.modelo !== 'inversor') notas.push('Contator pela corrente de emprego em AC-3 (IEC 60947-4-1): ' + (p.modelo === 'estrela' ? 'K1 e K2 ≥ 0,58 × In = ' + C.fmt(0.58 * d.In, 1) + ' A (' + d.kTri + ' A); K3 ≥ 0,34 × In (' + d.kEst + ' A)' : '≥ In (' + d.kLinha + ' A)') + '.');
      const eqp = p.modelo === 'soft' || p.modelo === 'inversor';
      const sch = p.modelo === 'inversor' && p.marcaInv === 'schneider', sel = d.invSel;
      if (eqp) notas.push('Sobrecarga do motor protegida pel' + (p.modelo === 'soft' ? 'a soft-starter (classe térmica C5.9 da SSW900)' : 'o inversor (' + (sch ? 'ITH do ATV320' : 'P0156 a P0158 do CFW500') + ')') + ': não há relé térmico separado. ' +
        (p.modelo === 'soft' ? 'Disjuntor ou fusível comum dão coordenação tipo 1 (protegem a instalação, não os tiristores); para tipo 2, fusíveis ultrarrápidos aR com I²t ≤ 75 % do SCR (manual do usuário da SSW900, 3.2.5; IEC 60947-4-2)' + (d.softAR ? ': ' + d.softAR[0] + ' para a SSW900 ' + d.soft + ' A (I²t do SCR ' + C.fmt(d.softAR[1], 0) + ' A²s). A corrente do fusível deve ser, de preferência, maior que a de partida.' : '.')
          : sch ? 'Proteção testada pela Schneider (anexo SCCR NVE21777): ' + sel.modelo + ' com disjuntor-motor ' + sel.dj + ' ou fusíveis classe J ' + C.fmt(sel.classeJ, 1) + ' A; para fusíveis aR, escolha pelo I²t com o fabricante do fusível.'
            : 'Proteção do ' + sel.modelo + ' (guia de instalação, tabela 5): fusível ultrarrápido aR ' + sel.fusAR + ' (I²t ' + C.fmt(sel.i2t, 0) + ' A²s), que protege também a ponte retificadora, ou disjuntor-motor ' + sel.dj + '.'));
      if (p.protecao !== 'dm' && !eqp) notas.push('Relé térmico na faixa ' + C.fmt(d.rt[0], 2) + '–' + C.fmt(d.rt[1], 2) + ' A, ajustado em ' + C.fmt(d.rtAjuste, 1) + ' A' + (p.modelo === 'estrela' ? ' (corrente do enrolamento, In ÷ √3, pois o relé fica no ramo do triângulo)' : '') + '; classe 10.');
      if (p.modelo === 'inversor') { /* proteção do inversor: nota acima, pelo fabricante */ }
      else if (p.protecao !== 'fus+rt') notas.push('Disjuntor-motor na faixa ' + C.fmt(d.dm[0], 2) + '–' + C.fmt(d.dm[1], 2) + ' A' + (eqp ? ' (proteção do circuito contra curto' + (p.protecao === 'aR' ? '; com os fusíveis aR, coordenação tipo 2)' : ')') : p.protecao === 'dm+rt' ? ' (proteção contra curto; a sobrecarga fica no relé térmico)' : ', térmico ajustado em In') + '. Coordenação conforme a tabela do fabricante.');
      else notas.push('Fusíveis gL/gG ' + d.fus + ' A (≈ ' + (p.modelo === 'estrela' ? '1,6' : '2') + ' × In, para suportar a partida); conferir a coordenação tipo 2 no catálogo.');
      notas.push('Cabo do motor ' + d.cabo + ' mm² cobre PVC 70 °C, método B1: Iz ≥ 1,25 × a corrente do circuito (NBR 5410, 6.5.1.2); confira a queda de tensão e o comprimento.');
    }
    notas.push('Comando ' + d.Vc + ' V~ (' + (p.comando === 'FF' ? 'entre fases' : 'fase-neutro') + ') protegido por fusível de ' + d.cmd.fus + ' A; fiação de comando ' + d.cmd.cabo + ' mm² com anilhas pela numeração dos fios (folha 1). Bobinas e sinaleiros em ' + d.Vc + ' V~.');
    notas.push('Diagramas desenhados desenergizados (estado de repouso). Símbolos IEC 60617; letras de identificação IEC 81346-2; bornes IEC 60947 (A1-A2 bobina; 13-14 / 21-22 auxiliares; 95-96 / 97-98 relé térmico; 15-16 / 15-18 temporizado). A tabela sob cada bobina indica a coluna da folha onde está cada contato.');
    notas.push('Sinaleiros ' + (p.sinalizacao === 'br' ? 'na prática antiga (vermelho = ligado, verde = desligado)' : 'pela IEC 60204-1 (verde = em operação / normal, branco = informação, amarelo = falha / anormal)') + '.');
    if (p.emergencia) notas.push('Botão de emergência SE1 (cogumelo, vermelho sobre amarelo, com trava) em série no início do comando: corta todo o comando (NR-12 / IEC 60204-1, categoria de parada 0).');
    if (f.parametros) notas.push('Parametrização do equipamento U1 (' + f.parametros.titulo.replace('PARAMETRIZAÇÃO · ', '') + '): tabela na folha 1, com os valores de fábrica e os ajustes para comando a 2 fios e a 3 fios.');
    if (p.notas) notas.push(p.notas);
    notas.forEach(function (s, i) { quebrar((i + 1) + '. ' + s, 1.9, 226).forEach(function (l) { D.txt(f.x0 + 4, y + 3.2, l, 1.9, 'BL'); y += 3.4; }); y += 0.6; });
    // régua de bornes
    let yb = 20, xr = 262;
    D.txt(xr, yb, 'RÉGUA DE BORNES', 3.2, 'BL');
    ['X1', 'X2'].forEach(function (rg) {
      const L = f.regua[rg];
      if (!L || !L.length) return;
      yb += 4;
      D.cor(CINZA).txt(xr, yb + 2, rg + (rg === 'X1' ? ' · força (motor / campo)' : ' · comando (dispositivos de campo)'), 1.9, 'BL').cor(PRETO);
      yb = tabela(D, xr, yb + 3.6, [16, 18, 112], [['Borne', 'Fio', 'Destino']].concat(L.map(function (b) { return [b.borne, b.fio, b.destino]; })), 4.6, 1.8, true) + 3;
    });
    // legenda de símbolos
    let yl = Math.max(yb + 8, 150);
    D.txt(xr, yl, 'LEGENDA DE SÍMBOLOS (IEC 60617)', 3.2, 'BL');
    const amostras = legendaItens(f);
    const cxL = new Ctx(f, null);
    yl += 4;
    amostras.forEach(function (a, i) {
      const col = i % 2, lin = Math.floor(i / 2);
      const x = xr + 14 + col * 74, y0 = yl + lin * 23;
      if (y0 + 22 > f.y1 - 32) return;
      const e = Object.assign({ x: x, y: y0, a: null, b: null, bornes: ['', ''] }, a.e);
      const Dl = new Des();
      if (a.e.t === 'contato') contato(Dl, Object.assign(e, { rot: ' ', fun: '' }), cxL);
      else if (a.e.t === 'bobina') bobina(Dl, Object.assign(e, { dev: ' ' }), cxL);
      else if (a.e.t === 'lampada') lampada(Dl, Object.assign(e, { id: ' ', fun: '', cor: '' }), cxL);
      else if (a.e.t === 'transmissor') transmissor(Dl, Object.assign(e, { id: a.e.id, fun: '', campo: null }), cxL);
      Dl.itens.forEach(function (o) { if (o.t !== 'x' || /^(A1|A2|X1|X2|P|θ|I>|PT|LT|TT|\d|\+|−)$/.test(o.s)) D.itens.push(o); });
      D.txt(x + 10, y0 + 10, a.d, 1.75, 'ML');
    });
    return { w: W, h: H, itens: D.itens, logo: c.logo, nome: f.titulo + ' (materiais)' };
  }
  /** Símbolos usados no projeto, para a legenda. */
  function legendaItens(f) {
    const L = [], visto = {};
    const add = function (k, e, d) { if (!visto[k]) { visto[k] = true; L.push({ e: e, d: d }); } };
    f.els.forEach(function (e) {
      if (e.t === 'contato') {
        const op = e.op || '';
        if (!op || op === 'ctrl' || op === 'rele' || op === 'auxq' || op === 'disparo') add('c' + e.k, { t: 'contato', k: e.k }, 'Contato ' + (e.k === 'NA' ? 'NA (normalmente aberto)' : 'NF (normalmente fechado)'));
        else if (op === 'botao') add('b' + e.k, { t: 'contato', k: e.k, op: 'botao' }, 'Botão de impulso ' + e.k);
        else if (op === 'emerg') add('e', { t: 'contato', k: 'NF', op: 'emerg' }, 'Emergência (cogumelo com trava)');
        else if (op === 'seletor') add('s', { t: 'contato', k: 'NA', op: 'seletor' }, 'Seletor rotativo (posições)');
        else if (op === 'chave') add('ch', { t: 'contato', k: 'NA', op: 'chave' }, 'Comutador de 2 posições');
        else if (op === 'termico') add('t' + e.k, { t: 'contato', k: e.k, op: 'termico' }, 'Relé térmico ' + (e.k === 'NF' ? '95-96' : '97-98'));
        else if (op === 'press') add('p' + e.k, { t: 'contato', k: e.k, op: 'press', alvo: 'P' }, 'Pressostato ' + e.k);
        else if (op === 'termostato') add('th', { t: 'contato', k: e.k, op: 'termostato' }, 'Termostato');
        else if (op === 'boia') add('bo' + e.k, { t: 'contato', k: e.k, op: 'boia' }, 'Chave-boia ' + e.k);
        else if (op === 'luz') add('lz', { t: 'contato', k: 'NA', op: 'luz' }, 'Fotocélula (relé fotoelétrico)');
        else if (op === 'relogio') add('rl', { t: 'contato', k: 'NA', op: 'relogio' }, 'Programador horário');
        else if (op === 'tempo') add('tp' + e.k, { t: 'contato', k: e.k, op: 'tempo', dev: e.dev }, 'Temporizado ' + e.k + ' (retardo na energização)');
      } else if (e.t === 'bobina') add(e.tempo ? 'bt' : 'bb', { t: 'bobina', tempo: e.tempo ? { tipo: e.tempo.tipo, t: '' } : null }, e.tempo ? 'Bobina de relé de tempo (retardo na energização)' : 'Bobina de contator / relé (A1-A2)');
      else if (e.t === 'lampada') add('lp', { t: 'lampada' }, 'Sinaleiro (lâmpada de sinalização)');
      else if (e.t === 'transmissor') add('tr', { t: 'transmissor', tag: e.tag, id: e.id }, 'Transmissor 4–20 mA (ISA 5.1)');
    });
    return L;
  }

  /** As folhas do projeto (para o PDF e o DXF). */
  function montar(p, ctx) {
    const f = App.ComandoCalc.montar(p);
    return [folhaDiagrama(f, ctx, { folha: '1/2' }), folhaMateriais(f, ctx, { folha: '2/2' })];
  }

  /* ------------------------------------------------------------------ SVG da tela (com a simulação) */
  function rgb(c) { return 'rgb(' + c + ')'; }
  function escXml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  const CORES_LUZ = { verde: '#22c55e', amarela: '#f5b400', branca: '#f3efdc', vermelha: '#ef4444' };
  /** SVG (y para baixo) da folha; com sim, colore as redes pela tensão e marca as áreas clicáveis. */
  function svg(des, sim) {
    const pot = sim && sim.R ? sim.R.pot : null;
    const classe = function (rede) {
      if (!pot || !rede) return '';
      if (rede === 'PE') return '';
      const pp = pot[rede];
      if (!pp) return '';
      if (pp.f.size > 1 || (pp.f.size && pp.n)) return 'cmd-curto';
      if (pp.f.size) return 'cmd-fase';
      if (pp.n) return 'cmd-neutro';
      return '';
    };
    const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + des.w + ' ' + des.h + '" class="cmd-folha" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" class="cmd-papel"/>'];
    const alvos = [];
    des.itens.forEach(function (o) {
      if (o.t === 'alvo') { alvos.push(o); return; }
      if (o.t === 'f') { out.push('<rect x="' + o.x0.toFixed(2) + '" y="' + (des.h - o.y1).toFixed(2) + '" width="' + (o.x1 - o.x0).toFixed(2) + '" height="' + (o.y1 - o.y0).toFixed(2) + '" class="cmd-fundo"' + (o.c !== '255,255,255' ? ' style="fill:' + rgb(o.c) + '"' : '') + '/>'); return; }
      if (o.t === 'bobOn') { out.push('<rect x="' + o.x0.toFixed(2) + '" y="' + (des.h - o.y1).toFixed(2) + '" width="' + (o.x1 - o.x0).toFixed(2) + '" height="' + (o.y1 - o.y0).toFixed(2) + '" class="cmd-bob-on"/>'); return; }
      if (o.t === 'calor') { out.push('<rect x="' + o.x0.toFixed(2) + '" y="' + (des.h - o.y1).toFixed(2) + '" width="' + (o.x1 - o.x0).toFixed(2) + '" height="' + (o.y1 - o.y0).toFixed(2) + '" class="cmd-calor"/>'); return; }
      if (o.t === 'luz') { const cor = CORES_LUZ[o.cor] || CORES_LUZ.branca; out.push('<circle cx="' + o.x.toFixed(2) + '" cy="' + (des.h - o.y).toFixed(2) + '" r="' + (o.r * 1.6).toFixed(2) + '" fill="' + cor + '" class="cmd-halo"/><circle cx="' + o.x.toFixed(2) + '" cy="' + (des.h - o.y).toFixed(2) + '" r="' + o.r + '" fill="' + cor + '"/>'); return; }
      if (o.t === 'rotor') {
        const cx = o.x.toFixed(2), cy = (des.h - o.y).toFixed(2), r = o.r;
        const dur = (1.1 / (o.vel || 1)).toFixed(2);
        out.push('<g class="cmd-rotor ' + (o.sentido === 'a' ? 'a' : 'h') + '" style="animation-duration:' + dur + 's"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="none"/>' +
          '<path d="M' + (o.x + r).toFixed(2) + ' ' + cy + ' A' + r + ' ' + r + ' 0 0 1 ' + cx + ' ' + (des.h - o.y + r).toFixed(2) + '" class="cmd-giro"/>' +
          '<path d="M' + (o.x + 0.2).toFixed(2) + ' ' + (des.h - o.y + r - 1.8).toFixed(2) + ' L' + (o.x - 1.6).toFixed(2) + ' ' + (des.h - o.y + r).toFixed(2) + ' L' + (o.x + 0.2).toFixed(2) + ' ' + (des.h - o.y + r + 1.8).toFixed(2) + '" class="cmd-giro"/></g>');
        return;
      }
      const cls = classe(o.rede);
      const cor = o.c && o.c !== PRETO ? ' style="' + (o.t === 'x' || o.t === 'd' ? 'fill' : 'stroke') + ':' + rgb(o.c) + '"' : '';
      if (o.t === 'p') {
        const pts = o.p.map(function (q) { return q[0].toFixed(2) + ',' + (des.h - q[1]).toFixed(2); });
        if (o.f) pts.push(pts[0]);
        out.push('<polyline points="' + pts.join(' ') + '" class="cmd-l ' + cls + '"' + (cls ? '' : cor) + '/>');
      } else if (o.t === 'c') out.push('<circle cx="' + o.x.toFixed(2) + '" cy="' + (des.h - o.y).toFixed(2) + '" r="' + o.r.toFixed(2) + '" class="cmd-l"' + cor + ' fill="none"/>');
      else if (o.t === 'd') out.push('<circle cx="' + o.x.toFixed(2) + '" cy="' + (des.h - o.y).toFixed(2) + '" r="' + o.r.toFixed(2) + '" class="cmd-d ' + cls + '"' + (cls ? '' : cor) + '/>');
      else if (o.t === 'x') {
        const anc = o.j[1] === 'L' ? 'start' : o.j[1] === 'C' ? 'middle' : 'end';
        const dy = o.j[0] === 'B' ? 0 : o.j[0] === 'M' ? o.h / 2 : o.h;
        out.push('<text x="' + o.x.toFixed(2) + '" y="' + (des.h - o.y + dy).toFixed(2) + '" font-size="' + (o.h / 0.716).toFixed(2) + '" text-anchor="' + anc + '" class="cmd-t"' + cor + '>' + escXml(o.s) + '</text>');
      }
    });
    alvos.forEach(function (a) {
      out.push('<rect x="' + a.x0.toFixed(2) + '" y="' + (des.h - a.y1).toFixed(2) + '" width="' + (a.x1 - a.x0).toFixed(2) + '" height="' + (a.y1 - a.y0).toFixed(2) + '" rx="1" class="cmd-alvo" data-dev="' + escXml(a.dev) + '" data-op="' + escXml(a.op) + '"><title>' + escXml(a.dev) + '</title></rect>');
    });
    out.push('</svg>');
    return out.join('');
  }

  App.ComandoDesenho = { folhaDiagrama: folhaDiagrama, folhaMateriais: folhaMateriais, montar: montar, svg: svg, Ctx: Ctx, W: W, H: H };
})(window.App);
