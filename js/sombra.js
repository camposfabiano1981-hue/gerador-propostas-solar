/*
 * Motor de sombreamento do telhado (App.Sombra): posição do sol pela localização, irradiação no plano do telhado e sombra dos
 * obstáculos em cada módulo, nos 365 dias do ano. Sem DOM: roda na página, em segundo plano (Web Worker, com App.Sombra.fonte) e nos
 * testes. Usado por App.Telhado (estudo da proposta), App.Telhado3D (desenho) e pela tela Telhado 3D.
 *  - sol: declinação e equação do tempo do Astronomical Almanac (erro abaixo de 0,02° contra o SPA do NREL);
 *  - irradiação: médias mensais (global e difusa) repartidas ao longo do dia; no plano do telhado, difusa de Hay e Davies e albedo;
 *  - sombra: 48 pontos por módulo, para o sol direto e para a claridade do céu; a copa das árvores deixa passar parte da luz;
 *  - efeito elétrico: módulo de meia célula com 3 diodos; string (a mesma corrente em série) ou microinversor (um MPPT por módulo).
 * Eixos em metros: x = leste, y = altura, z = sul. Ângulos em graus; azimute a partir do norte, no sentido horário.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  /** O motor inteiro numa função só: a página chama direto e o Web Worker recebe o texto dela. */
  function motor() {
    const S = {}, RAD = Math.PI / 180, ISC = 1.367;
    const sin = Math.sin, cos = Math.cos, max = Math.max, min = Math.min, abs = Math.abs;
    S.DIAS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    S.NX = 6; S.NY = 8;          // pontos por módulo: 6 no lado curto (3 séries de células) × 8 no comprido (2 metades)
    S.VF = 0.04;                 // queda do diodo de bypass ÷ tensão de uma série de células
    S.TAU = 0.6;                 // transmitância da atmosfera para o sol a pino
    S.BLOCOS = 80;               // blocos avaliados por completo na busca do melhor lugar
    S.MAXPOS = 2000;             // posições no telhado até onde a busca do melhor lugar é feita

    /** Mês (0–11) do dia do ano (1–365). */
    S.mes = function (n) { let m = 0, a = S.DIAS[0]; while (n > a && m < 11) a += S.DIAS[++m]; return m; };
    /** Dia do ano de dia/mês (mês 1–12). */
    S.dia = function (d, m) { let n = d; for (let i = 0; i < m - 1; i++) n += S.DIAS[i]; return n; };

    /** Declinação (rad) e equação do tempo (min) no dia do ano n (com fração), pelas fórmulas do Astronomical Almanac (ano de referência 2027). */
    function astro(n) {
      const d = 9861.5 + (n - 1), L = (280.460 + 0.9856474 * d) % 360, g = (357.528 + 0.9856003 * d) * RAD, l = (L + 1.915 * sin(g) + 0.020 * sin(2 * g)) * RAD, e = (23.439 - 4e-7 * d) * RAD;
      const ar = Math.atan2(cos(e) * sin(l), cos(l)) / RAD, q = L - ar;
      return { decl: Math.asin(sin(e) * sin(l)), eq: 4 * (q - 360 * Math.round(q / 360)) };
    }
    S.decl = function (n) { return astro(n).decl; };
    S.eqTempo = function (n) { return astro(n).eq; };
    /** Hora do relógio → hora solar. loc: {lat, lon, fuso}. */
    S.horaSolar = function (loc, n, hora) { return hora + (4 * (loc.lon - 15 * loc.fuso) + S.eqTempo(n + (hora - loc.fuso) / 24)) / 60; };

    /** Direção do sol (vetor unitário, do local para o sol), altura e azimute no dia n e na hora do relógio. */
    S.sol = function (loc, n, hora) {
      const d = S.decl(n + (hora - loc.fuso) / 24), w = 15 * (S.horaSolar(loc, n, hora) - 12) * RAD, f = loc.lat * RAD;
      const e = -cos(d) * sin(w), no = cos(f) * sin(d) - sin(f) * cos(d) * cos(w), u = sin(f) * sin(d) + cos(f) * cos(d) * cos(w);
      return { x: e, y: u, z: -no, alt: Math.asin(max(-1, min(1, u))) / RAD, az: (Math.atan2(e, no) / RAD + 360) % 360 };
    };
    /** Nascer e pôr do sol (hora do relógio). */
    S.nascerPor = function (loc, n) {
      const x = -Math.tan(loc.lat * RAD) * Math.tan(S.decl(n + 0.67)), ws = Math.acos(max(-1, min(1, x))) / RAD / 15;
      const meio = 12 - (4 * (loc.lon - 15 * loc.fuso) + S.eqTempo(n + 0.67)) / 60;
      return { nascer: meio - ws, por: meio + ws, meio: meio };
    };

    /**
     * O ano em passos: direção do sol e irradiação de cada passo (kWh/m²).
     * Médias diárias do mês repartidas ao longo do dia: a difusa pela forma de Liu e Jordan e a direta pela massa de ar que o sol atravessa
     * (transmitância S.TAU, ajustada aos dados horários da NASA de Corumbá, Campo Grande, Porto Alegre e Fortaleza). A difusa entra em parte
     * circunsolar e parte isotrópica (Hay e Davies). bn: feixe direto normal ao sol; df: difusa isotrópica; gl: global horizontal.
     * loc: {lat, lon, fuso, ghi[12], dif[12] ou nada (Erbs)}. salto: usa 1 dia a cada "salto" (o peso compensa).
     */
    S.ano = function (loc, passoMin, salto) {
      const dt = passoMin / 60, k = max(1, salto || 1), f = loc.lat * RAD;
      const o = { x: [], y: [], z: [], bn: [], df: [], gl: [], mes: [], hora: [], dia: [], horizontal: new Float64Array(12) };
      for (let m = 0, ini = 1; m < 12; ini += S.DIAS[m], m++) {
        const dias = [];
        for (let q = ini + ((k - 1) >> 1); q < ini + S.DIAS[m]; q += k) dias.push(q);
        const peso = S.DIAS[m] / dias.length;
        for (const n of dias) {
          const d0 = S.decl(n + 0.67), ws = Math.acos(max(-1, min(1, -Math.tan(f) * Math.tan(d0))));
          const e0 = 1 + 0.033 * cos(2 * Math.PI * n / 365);
          const H = loc.ghi[m], h0 = 24 / Math.PI * ISC * e0 * (cos(f) * cos(d0) * sin(ws) + ws * sin(f) * sin(d0));
          const Hd = loc.dif ? loc.dif[m] : H * erbs(H / h0, ws);
          const pas = [];
          let sB = 0, sD = 0;
          for (let i = 0; i < 24 / dt; i++) {
            const h = (i + 0.5) * dt, w = 15 * (S.horaSolar(loc, n, h) - 12) * RAD;
            if (abs(w) >= ws) continue;
            const p = S.sol(loc, n, h);
            if (p.y <= 0.005) continue;
            const rd = cos(w) - cos(ws), am = 1 / (p.y + 0.50572 * Math.pow(p.alt + 6.07995, -1.6364)), rb = p.y * Math.pow(S.TAU, Math.pow(am, 0.678));
            sB += rb; sD += rd; pas.push([p, rb, rd, h]);
          }
          for (const q of pas) {
            const Ib = max(0, H - Hd) * q[1] / sB, Id = Hd * q[2] / sD, I = Ib + Id, cz = q[0].y, A = min(1, Ib / (ISC * e0 * cz * dt));
            o.x.push(q[0].x); o.y.push(cz); o.z.push(q[0].z);
            o.bn.push((Ib + Id * A) / cz * peso); o.df.push(Id * (1 - A) * peso); o.gl.push(I * peso);
            o.mes.push(m); o.hora.push(q[3]); o.dia.push(n);
            o.horizontal[m] += I * peso;
          }
        }
      }
      o.n = o.x.length;
      return o;
    };
    function erbs(K, ws) {
      const k = max(0.3, min(0.8, K));
      return ws <= 81.4 * RAD ? 1.391 - 3.560 * k + 4.189 * k * k - 2.137 * k * k * k : 1.311 - 3.022 * k + 3.427 * k * k - 1.821 * k * k * k;
    }

    /* ------------------------------------------------------------ telhado */

    /** Laje e solo: módulos em fileiras de suportes, com sombra de uma fileira na outra. */
    S.emSuporte = function (T) { return T.tipo === 'laje' || T.tipo === 'solo'; };

    /** Eixos de uma água: s ao longo da cumeeira, t descendo o telhado, n para fora. az: para onde a água olha. */
    S.plano = function (az, inc) {
      const a = az * RAD, b = inc * RAD;
      return { s: [cos(a), 0, sin(a)], t: [sin(a) * cos(b), -sin(b), -cos(a) * cos(b)], n: [sin(a) * sin(b), cos(b), -cos(a) * sin(b)] };
    };

    /**
     * Águas do telhado. T: {tipo: 'duas'|'quatro'|'uma'|'laje'|'solo', comp (na cumeeira), larg, beiral (altura), inc, az, platibanda}.
     * Laje e solo: um plano horizontal, com os módulos em suportes inclinados (no solo, a altura é zero).
     * Cada água: {nome, az, inc, o (centro da borda de cima), eixos s/t/n, topo, base (meias larguras em cima e embaixo), alt (comprimento na descida)}.
     */
    S.aguas = function (T) {
      const L = T.larg, H = T.tipo === 'solo' ? 0 : T.beiral, b = T.inc * RAD, C = T.tipo === 'quatro' ? max(T.comp, L) : T.comp, out = [];
      const nova = function (nome, az, o, topo, base, alt) {
        const e = S.plano(az, T.inc);
        out.push({ nome: nome, az: (az + 360) % 360, inc: T.inc, o: o, s: e.s, t: e.t, n: e.n, topo: topo, base: base, alt: alt });
      };
      if (S.emSuporte(T)) {
        const e = S.plano(T.az, 0);
        out.push({ nome: T.tipo === 'solo' ? 'Terreno' : 'Laje', az: T.az, inc: 0, o: [-sin(T.az * RAD) * L / 2, H, cos(T.az * RAD) * L / 2], s: e.s, t: e.t, n: e.n, topo: C / 2, base: C / 2, alt: L, laje: true });
        return out;
      }
      if (T.tipo === 'uma') {
        nova('Água única', T.az, [-sin(T.az * RAD) * L / 2, H + L * Math.tan(b), cos(T.az * RAD) * L / 2], C / 2, C / 2, L / cos(b));
        return out;
      }
      const y = H + L / 2 * Math.tan(b), alt = L / 2 / cos(b);
      if (T.tipo === 'quatro') {
        const m = (C - L) / 2, e = S.plano(T.az, 0).s;
        nova('Água ' + S.rumo(T.az), T.az, [0, y, 0], m, C / 2, alt);
        nova('Água ' + S.rumo(T.az + 180), T.az + 180, [0, y, 0], m, C / 2, alt);
        nova('Água ' + S.rumo(T.az + 90), T.az + 90, [e[0] * m, y, e[2] * m], 0, L / 2, alt);
        nova('Água ' + S.rumo(T.az - 90), T.az - 90, [-e[0] * m, y, -e[2] * m], 0, L / 2, alt);
      } else {
        nova('Água ' + S.rumo(T.az), T.az, [0, y, 0], C / 2, C / 2, alt);
        nova('Água ' + S.rumo(T.az + 180), T.az + 180, [0, y, 0], C / 2, C / 2, alt);
      }
      return out;
    };
    /** Rumo por extenso (8 direções). */
    S.rumo = function (az) { return ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'][Math.round((((az % 360) + 360) % 360) / 45) % 8]; };

    /** Coordenadas da casa (u ao longo da cumeeira, v para a frente) → terreno (x, z) e a volta. */
    S.noTerreno = function (T, u, v) { const a = T.az * RAD; return { x: u * cos(a) + v * sin(a), z: u * sin(a) - v * cos(a) }; };
    S.naCasa = function (T, x, z) { const a = T.az * RAD; return { u: x * cos(a) + z * sin(a), v: x * sin(a) - z * cos(a) }; };

    /** Altura do telhado no ponto (x, z); 0 fora da casa. */
    S.alturaEm = function (T, aguas, x, z) {
      const a = T.az * RAD, u = x * cos(a) + z * sin(a), v = x * sin(a) - z * cos(a), C = T.tipo === 'quatro' ? max(T.comp, T.larg) : T.comp;
      if (abs(u) > C / 2 || abs(v) > T.larg / 2) return 0;
      let y = Infinity;
      aguas.forEach(function (g) { y = min(y, g.o[1] - (g.n[0] * (x - g.o[0]) + g.n[2] * (z - g.o[2])) / g.n[1]); });
      return y;
    };

    /* ------------------------------------------------------------ obstáculos */

    /**
     * Obstáculos da tela → sólidos do cálculo. tr: fração do sol que atravessa (copa das árvores).
     * Posição de todos em u, v (coordenadas da casa). arvore {alt, copa, dens}; caixa (d'água) {diam, alt, base}; chamine {lado, alt};
     * predio {larg, prof, alt}, alinhado à casa; poste {alt}.
     */
    S.solidos = function (obs, T, aguas) {
      const out = [];
      const caixa = function (id, x, z, y0, y1, hx, hz, rot, tr) {
        out.push({ t: 0, id: id, cx: x, cy: (y0 + y1) / 2, cz: z, hx: hx, hy: (y1 - y0) / 2, hz: hz, c: cos(rot * RAD), s: sin(rot * RAD), R: Math.hypot(hx, (y1 - y0) / 2, hz), tr: tr || 0 });
      };
      const cil = function (id, x, z, y0, y1, r) { out.push({ t: 1, id: id, cx: x, cy: (y0 + y1) / 2, cz: z, y0: y0, y1: y1, r: r, R: Math.hypot(r, (y1 - y0) / 2), tr: 0 }); };
      (obs || []).forEach(function (q) {
        if (q.fora) return;
        const o = Object.assign({}, q, S.noTerreno(T, q.u, q.v));
        const y = S.alturaEm(T, aguas, o.x, o.z);
        if (o.tipo === 'arvore') {
          const r = o.copa / 2, ry = min(o.alt * 0.42, r * 1.15);
          out.push({ t: 2, id: o.id, cx: o.x, cy: o.alt - ry, cz: o.z, rx: r, ry: ry, R: max(r, ry), tr: 1 - (o.dens != null ? o.dens : 0.85) });
          cil(o.id, o.x, o.z, 0, o.alt - ry, 0.16);
        } else if (o.tipo === 'caixa') {
          cil(o.id, o.x, o.z, y + o.base, y + o.base + o.alt, o.diam / 2);
          if (o.base > 0.05) caixa(o.id, o.x, o.z, y - 0.3, y + o.base, o.diam * 0.36, o.diam * 0.36, -T.az);
        } else if (o.tipo === 'chamine') caixa(o.id, o.x, o.z, y - 0.3, y + o.alt, o.lado / 2, o.lado / 2, -T.az);
        else if (o.tipo === 'predio') {                       // até a altura do beiral, não alcança o telhado; giro: direção em relação à casa
          if (o.alt > T.beiral + 0.01) caixa(o.id, o.x, o.z, 0, o.alt, o.larg / 2, o.prof / 2, -T.az - (o.giro || 0));
        }
        else if (o.tipo === 'poste') cil(o.id, o.x, o.z, 0, o.alt, 0.13);
      });
      if (T.tipo === 'laje' && T.platibanda > 0) {
        const e = S.plano(T.az, 0), y0 = T.beiral, y1 = y0 + T.platibanda, g = 0.075;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (q) {
          const u = q[0] * (T.comp / 2 - g), v = q[1] * (T.larg / 2 - g);
          caixa('platibanda', e.s[0] * u + e.t[0] * v, e.s[2] * u + e.t[2] * v, y0, y1, q[0] ? g : T.comp / 2, q[0] ? T.larg / 2 : g, -T.az);
        });
      }
      return out;
    };
    /** Prepara a direção do sol nos eixos do sólido. */
    function mira(o, dx, dy, dz) {
      if (o.t === 0) { o.dx = dx * o.c - dz * o.s; o.dy = dy; o.dz = dx * o.s + dz * o.c; }
      else if (o.t === 2) { o.dx = dx / o.rx; o.dy = dy / o.ry; o.dz = dz / o.rx; o.a = o.dx * o.dx + o.dy * o.dy + o.dz * o.dz; }
      else { o.dx = dx; o.dy = dy; o.dz = dz; o.a = dx * dx + dz * dz; }
    }
    /** O raio do ponto até o sol passa pelo sólido? */
    function tapa(o, px, py, pz) {
      const x = px - o.cx, y = py - o.cy, z = pz - o.cz;
      if (o.t === 0) {
        const lx = x * o.c - z * o.s, lz = x * o.s + z * o.c;
        let a = 0, b = 1e9, t1, t2;
        if (abs(o.dx) < 1e-9) { if (abs(lx) > o.hx) return false; } else { t1 = (-o.hx - lx) / o.dx; t2 = (o.hx - lx) / o.dx; a = max(a, min(t1, t2)); b = min(b, max(t1, t2)); }
        if (abs(o.dy) < 1e-9) { if (abs(y) > o.hy) return false; } else { t1 = (-o.hy - y) / o.dy; t2 = (o.hy - y) / o.dy; a = max(a, min(t1, t2)); b = min(b, max(t1, t2)); }
        if (abs(o.dz) < 1e-9) { if (abs(lz) > o.hz) return false; } else { t1 = (-o.hz - lz) / o.dz; t2 = (o.hz - lz) / o.dz; a = max(a, min(t1, t2)); b = min(b, max(t1, t2)); }
        return b > a;
      }
      if (o.t === 1) {
        const c = x * x + z * z - o.r * o.r, b = x * o.dx + z * o.dz;
        if (o.a < 1e-9) return c < 0 && py < o.y1;
        const q = b * b - o.a * c;
        if (q <= 0) return false;
        const r = Math.sqrt(q), t2 = (-b + r) / o.a;
        if (t2 <= 0) return false;
        const t1 = max(0, (-b - r) / o.a);
        return py + t2 * o.dy >= o.y0 && py + t1 * o.dy <= o.y1;
      }
      const ex = x / o.rx, ey = y / o.ry, ez = z / o.rx, b = ex * o.dx + ey * o.dy + ez * o.dz, c = ex * ex + ey * ey + ez * ez - 1, q = b * b - o.a * c;
      return q > 0 && -b + Math.sqrt(q) > 0;
    }

    /* ------------------------------------------------------------ posições dos módulos */

    /**
     * Posições possíveis para os módulos em cada água.
     * M: {comp, larg (m), paisagem, folga, margem, incLaje, passoLaje (entre fileiras; 0 = automático)}.
     * Posição: {i, agua, fila, col, c (centro), u (meio lado curto), v (meio lado comprido), n, w, h}.
     */
    S.posicoes = function (T, aguas, M, solidos) {
      const out = [], g = M.folga != null ? M.folga : 0.02, mg = M.margem != null ? M.margem : 0.3;
      const w = M.paisagem ? M.comp : M.larg, h = M.paisagem ? M.larg : M.comp;
      aguas.forEach(function (A, ia) {
        const inc = A.laje ? (M.incLaje || 10) : A.inc, E = A.laje ? S.plano(A.az, inc) : A;
        const hp = A.laje ? h * cos(inc * RAD) : h, passo = A.laje ? (M.passoLaje || S.passoLaje(M)) : h + g, sobe = T.tipo === 'solo' ? 0.6 : A.laje ? 0.25 : 0.1;
        const filas = Math.floor((A.alt - 2 * mg - hp) / passo + 1 + 1e-9);
        for (let f = 0; f < filas; f++) {
          const t0 = mg + f * passo, meia = function (t) { return A.topo + (A.base - A.topo) * t / A.alt; };
          const larg = 2 * (min(meia(t0), meia(t0 + hp)) - (A.topo === A.base ? mg : mg * 1.3)), cols = Math.floor((larg + g) / (w + g) + 1e-9);
          for (let c = 0; c < cols; c++) {
            const s = (c - (cols - 1) / 2) * (w + g), t = t0 + hp / 2, y = A.laje ? sobe + h / 2 * sin(inc * RAD) : 0;
            const P = [0, 1, 2].map(function (k) { return A.o[k] + A.s[k] * s + A.t[k] * t + (A.laje ? (k === 1 ? y : 0) : A.n[k] * sobe); });
            const es = E.s.map(function (q) { return q * w / 2; }), et = E.t.map(function (q) { return q * h / 2; });
            const pos = { i: out.length, agua: ia, fila: f, col: c, cols: cols, c: P, u: M.paisagem ? et : es, v: M.paisagem ? es : et, n: E.n, inc: inc, w: w, h: h, s: E.s, t: E.t };
            if (!bate(pos, solidos)) { pos.i = out.length; out.push(pos); }
          }
        }
      });
      return out;
    };
    /** Distância entre fileiras na laje: sem sombra entre elas ao meio-dia solar ± 3 h no solstício de inverno (mínimo de 0,45 m de corredor). */
    S.passoLaje = function (M) {
      const b = (M.incLaje || 10) * RAD, h = M.paisagem ? M.larg : M.comp, lat = abs(M.lat != null ? M.lat : 20) * RAD, d = 23.45 * RAD, w = 45 * RAD;
      const se = sin(lat) * sin(-d) + cos(lat) * cos(d) * cos(w), el = Math.asin(max(0.17, se));
      const az = Math.asin(min(1, cos(d) * sin(w) / cos(el)));
      return h * cos(b) + max(0.45, h * sin(b) / Math.tan(el) * cos(az));
    };
    /** A posição encosta em algum obstáculo apoiado no telhado? */
    function bate(p, solidos) {
      for (const o of solidos || []) {
        if (o.t === 2 || o.id === 'platibanda') continue;
        const y1 = o.t === 1 ? o.y1 : o.cy + o.hy, y0 = o.t === 1 ? o.y0 : o.cy - o.hy;
        for (let i = 0; i <= 6; i++) for (let j = 0; j <= 8; j++) {
          const a = (i / 3 - 1) * 1.06, b = (j / 4 - 1) * 1.04, x = p.c[0] + p.u[0] * a + p.v[0] * b - o.cx, z = p.c[2] + p.u[2] * a + p.v[2] * b - o.cz, y = p.c[1] + p.u[1] * a + p.v[1] * b;
          if (y1 < y || y0 > y + 0.5) continue;
          if (o.t === 1 ? x * x + z * z < o.r * o.r : abs(x * o.c - z * o.s) < o.hx && abs(x * o.s + z * o.c) < o.hz) return true;
        }
      }
      return false;
    }

    /* ------------------------------------------------------------ simulação */

    // direções do céu para a difusa: 12 faixas de altura × 24 rumos
    const CEU = (function () {
      const v = [];
      for (let i = 0; i < 12; i++) for (let j = 0; j < 24; j++) {
        const e = (i + 0.5) * 7.5 * RAD, a = (j + (i % 2) / 2) * 15 * RAD;
        v.push([cos(e) * sin(a), sin(e), -cos(e) * cos(a), cos(e)]);
      }
      return v;
    })();

    function montar(mods, sol, entreFilas) {
      const K = S.NX * S.NY, N = mods.length, P = new Float64Array(N * K * 3), C = new Float64Array(N * 3);
      let Rm = 0;
      mods.forEach(function (m, a) {
        Rm = max(Rm, Math.hypot(m.w, m.h) / 2);
        for (let k = 0; k < 3; k++) C[a * 3 + k] = m.c[k];
        for (let j = 0; j < S.NY; j++) for (let i = 0; i < S.NX; i++) {
          const x = (i + 0.5) / S.NX * 2 - 1, y = (j + 0.5) / S.NY * 2 - 1, q = (a * K + j * S.NX + i) * 3;
          for (let k = 0; k < 3; k++) P[q + k] = m.c[k] + m.u[k] * x + m.v[k] * y + m.n[k] * 0.02;
        }
      });
      // caixas (prédio, chaminé, mureta): centro do módulo e meia medida dos dois juntos nos eixos da caixa, para descartar logo as que não chegam nele
      const cx = sol.map(function (o) {
        if (o.t !== 0) return null;
        const l = new Float64Array(N * 6);
        mods.forEach(function (m, a) {
          const x = m.c[0] - o.cx, z = m.c[2] - o.cz, q = a * 6;
          l[q] = x * o.c - z * o.s; l[q + 1] = m.c[1] - o.cy; l[q + 2] = x * o.s + z * o.c;
          l[q + 3] = o.hx + abs(m.u[0] * o.c - m.u[2] * o.s) + abs(m.v[0] * o.c - m.v[2] * o.s) + 0.03;
          l[q + 4] = o.hy + abs(m.u[1]) + abs(m.v[1]) + 0.03;
          l[q + 5] = o.hz + abs(m.u[0] * o.s + m.u[2] * o.c) + abs(m.v[0] * o.s + m.v[2] * o.c) + 0.03;
        });
        return l;
      });
      return { P: P, C: C, Rm: Rm, K: K, N: N, sol: sol, cx: cx, mods: mods, fil: entreFilas && N ? fileiras(mods) : null };
    }

    /**
     * Laje e solo: uma fileira faz sombra na outra. Todos os módulos são iguais e paralelos, então a sombra de um no plano do outro é o mesmo
     * retângulo, deslocado. Fileiras: módulos com a mesma altura no eixo n e a mesma posição na descida; a: posição ao longo da fileira.
     */
    function fileiras(mods) {
      const m0 = mods[0], esc = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }, l = [], ja = {};
      mods.forEach(function (m, i) {
        const n = esc(m.c, m0.n), d = esc(m.c, m0.t), k = Math.round(n * 1e4) + '|' + Math.round(d * 1e4);
        let f = ja[k];
        if (!f) { f = ja[k] = { n: n, d: d, m: [], a: [] }; l.push(f); }
        f.m.push(i); f.a.push(esc(m.c, m0.s));
      });
      // paisagem: o lado comprido fica ao longo da fileira
      return { l: l, s: m0.s, t: m0.t, n: m0.n, ma: m0.w / 2, md: m0.h / 2, deitado: abs(esc(m0.u, m0.t)) > abs(esc(m0.u, m0.s)), su: esc(m0.u, m0.s) + esc(m0.u, m0.t) < 0 ? -1 : 1, sv: esc(m0.v, m0.s) + esc(m0.v, m0.t) < 0 ? -1 : 1 };
    }
    /** Sombra entre as fileiras para uma direção: apaga os pontos cobertos em tau. */
    function entreFileiras(G, tau, toc, dx, dy, dz) {
      const F = G.fil, K = G.K, dn = F.n[0] * dx + F.n[1] * dy + F.n[2] * dz, da = F.s[0] * dx + F.s[1] * dy + F.s[2] * dz, dd = F.t[0] * dx + F.t[1] * dy + F.t[2] * dz;
      if (dn < 1e-6) return;
      for (const o of F.l) for (const f of F.l) {
        const t = (o.n - f.n - 0.02) / dn;
        if (o === f || t < 0.02) continue;                   // a fileira de trás, ou a mesma, não tapa o sol desta
        const D = o.d - f.d - t * dd;
        if (abs(D) >= 2 * F.md) continue;
        for (let a = 0; a < f.m.length; a++) {
          const m = f.m[a], x = f.a[a] + t * da;
          for (let b = 0; b < o.m.length; b++) {
            const A = o.a[b] - x;
            if (abs(A) >= 2 * F.ma) continue;
            if (!toc[m]) { tau.fill(1, m * K, m * K + K); toc[m] = 1; }
            for (let j = 0, q = m * K; j < S.NY; j++) {
              const y = ((j + 0.5) / S.NY * 2 - 1) * F.sv, jy = F.deitado ? abs(y * F.ma - A) < F.ma : abs(y * F.md - D) < F.md;
              if (!jy) { q += S.NX; continue; }
              for (let i = 0; i < S.NX; i++, q++) {
                const z = ((i + 0.5) / S.NX * 2 - 1) * F.su;
                if (F.deitado ? abs(z * F.md - D) < F.md : abs(z * F.ma - A) < F.ma) tau[q] = 0;
              }
            }
          }
        }
      }
    }

    /** Luz que chega a cada ponto (tau: 1 = sol pleno) para uma direção; toc marca os módulos tocados por alguma sombra (nos outros, tau não vale). */
    function lancar(G, tau, toc, dx, dy, dz) {
      const P = G.P, C = G.C, K = G.K, mods = G.mods;
      toc.fill(0);
      if (G.fil) entreFileiras(G, tau, toc, dx, dy, dz);
      for (let i = 0; i < G.sol.length; i++) {
        const o = G.sol[i], L = G.cx[i], R = o.R + G.Rm, R2 = R * R;
        mira(o, dx, dy, dz);
        for (let m = 0; m < G.N; m++) {
          const x = o.cx - C[m * 3], y = o.cy - C[m * 3 + 1], z = o.cz - C[m * 3 + 2], al = x * dx + y * dy + z * dz, n = mods[m].n;
          if (al < -R || x * x + y * y + z * z - al * al > R2 || n[0] * dx + n[1] * dy + n[2] * dz <= 0 || (L && !alcanca(o, L, m * 6))) continue;
          if (!toc[m]) { tau.fill(1, m * K, m * K + K); toc[m] = 1; }
          for (let k = 0, q = m * K; k < K; k++, q++) if (tau[q] > 0 && tapa(o, P[q * 3], P[q * 3 + 1], P[q * 3 + 2])) tau[q] *= o.tr;
        }
      }
    }
    /** O raio do centro do módulo até o sol passa pela caixa aumentada com o tamanho do módulo? Se não, nenhum ponto dele fica atrás dela. */
    function alcanca(o, L, q) {
      let a = 0, b = 1e9;
      for (let k = 0; k < 3; k++) {
        const d = k === 0 ? o.dx : k === 1 ? o.dy : o.dz, l = L[q + k], H = L[q + 3 + k];
        if (abs(d) < 1e-9) { if (abs(l) > H) return false; continue; }
        const t1 = (-H - l) / d, t2 = (H - l) / d;
        if (t1 < t2) { if (t1 > a) a = t1; if (t2 < b) b = t2; } else { if (t2 > a) a = t2; if (t1 < b) b = t1; }
      }
      return b > a;
    }

    /** Fração do céu vista por módulo em relação ao telhado sem obstáculos (para a difusa). */
    S.ceu = function (G, mods) {
      const tau = new Float32Array(G.N * G.K), toc = new Uint8Array(G.N), a = new Float64Array(G.N), b = new Float64Array(G.N);
      for (const d of CEU) {
        lancar(G, tau, toc, d[0], d[1], d[2]);
        for (let m = 0; m < G.N; m++) {
          const n = mods[m].n, ct = (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) * d[3];
          if (ct <= 0) continue;
          let v = 1;
          if (toc[m]) { v = 0; for (let k = 0, q = m * G.K; k < G.K; k++) v += tau[q + k]; v /= G.K; }
          a[m] += ct * v; b[m] += ct;
        }
      }
      return Array.from(a, function (x, m) { return b[m] > 0 ? x / b[m] : 1; });
    };

    /** Strings: uma por água (ou a cada "p" módulos). Devolve listas de índices de mods. */
    function strings(mods, p) {
      const g = {}, out = [];
      mods.forEach(function (m, a) { (g[m.agua] || (g[m.agua] = [])).push(a); });
      Object.keys(g).forEach(function (k) { const l = g[k], q = p > 0 ? p : l.length; for (let i = 0; i < l.length; i += q) out.push(l.slice(i, i + q)); });
      return out;
    }
    /** Potência de uma string (a mesma corrente em todas as séries de células; as mais fracas podem ser desviadas pelos diodos). Ordena v. */
    function serie(v) {
      const n = v.length;
      let a = Infinity, b = 0, p = 0;
      for (let k = 0; k < n; k++) { if (v[k] < a) a = v[k]; if (v[k] > b) b = v[k]; }
      if (a * n >= b * (n - 1)) return a * n;
      v.sort();
      for (let k = 1; k <= n; k++) p = max(p, v[n - k] * (k - S.VF * (n - k)));
      return p;
    }

    /**
     * Simulação do ano. cfg: {local, mods, solidos, passo (min), salto (dias), albedo, entreFilas, porString (módulos por string; 0 = uma por água)}.
     * Devolve a irradiação (kWh/m² no ano, média dos módulos): horizontal, livre (telhado sem sombra), luz (com sombra),
     * string (com o efeito elétrico em série) e micro (MPPT por módulo); por mês, por mês × hora e por módulo.
     * guarda: devolve também g3, a luz útil das três séries de cada módulo em cada passo (para S.avaliar).
     */
    S.simular = function (cfg) {
      const mods = cfg.mods, N = mods.length, G = montar(mods, cfg.solidos || [], cfg.entreFilas), K = G.K, A = S.ano(cfg.local, cfg.passo || 30, cfg.salto || 1), alb = cfg.albedo != null ? cfg.albedo : 0.2;
      const mes = [], zero = function () { return { horizontal: 0, livre: 0, luz: 0, string: 0, micro: 0 }; };
      for (let m = 0; m < 12; m++) { mes.push(zero()); mes[m].horizontal = A.horizontal[m]; }
      const mh = new Float64Array(12 * 24 * 3), livre = new Float64Array(N), luz = new Float64Array(N), mic = new Float64Array(N), ser = new Float64Array(N);
      const tot = zero();
      A.horizontal.forEach(function (x) { tot.horizontal += x; });
      if (!N) return { total: tot, mes: mes, mh: mh, mod: [], passos: A.n };
      const svf = S.ceu(G, mods), tau = new Float32Array(N * K), toc = new Uint8Array(N), g3 = new Float64Array(N * 3), ct = new Float64Array(N);
      const fc = mods.map(function (m) { return (1 + cos(m.inc * RAD)) / 2; }), fg = mods.map(function (m) { return alb * (1 - cos(m.inc * RAD)) / 2; });
      // strings: uma por água (ou a cada "porString" módulos)
      const mapa = strings(mods, cfg.porString), G3 = cfg.guarda ? new Float32Array(A.n * N * 3) : null;
      const orde = mapa.map(function (l) { return new Float64Array(l.length * 3); }), sec = new Float64Array(6);
      for (let s = 0; s < A.n; s++) {
        const dx = A.x[s], dy = A.y[s], dz = A.z[s], bn = A.bn[s], df = A.df[s], gl = A.gl[s], M = mes[A.mes[s]], ih = (A.mes[s] * 24 + Math.floor(A.hora[s])) * 3;
        lancar(G, tau, toc, dx, dy, dz);
        let sL = 0, sX = 0, sM = 0, sS = 0;
        for (let m = 0; m < N; m++) {
          const n = mods[m].n, c = max(0, n[0] * dx + n[1] * dy + n[2] * dz), B = bn * c, D = df * fc[m] * svf[m], R = gl * fg[m], L = B + df * fc[m] + R;
          ct[m] = c; livre[m] += L; sL += L;
          if (!toc[m] || B === 0) { const x = B + D + R; luz[m] += x; mic[m] += x; sX += x; sM += x; g3[m * 3] = g3[m * 3 + 1] = g3[m * 3 + 2] = x; continue; }
          // seis trechos (3 séries × 2 metades): a célula mais sombreada limita o trecho; as duas metades somam corrente
          let v = 0;
          sec.fill(1);
          for (let j = 0, q = m * K; j < S.NY; j++) for (let i = 0; i < S.NX; i++, q++) {
            const t = tau[q], e = (j >= S.NY / 2 ? 3 : 0) + (i >> 1);
            v += t; if (t < sec[e]) sec[e] = t;
          }
          const x = B * v / K + D + R;
          luz[m] += x; sX += x;
          let a1 = B * (sec[0] + sec[3]) / 2 + D + R, a2 = B * (sec[1] + sec[4]) / 2 + D + R, a3 = B * (sec[2] + sec[5]) / 2 + D + R;
          g3[m * 3] = a1; g3[m * 3 + 1] = a2; g3[m * 3 + 2] = a3;
          // MPPT por módulo: as três séries na menor corrente ou a pior desviada pelo diodo
          const mi = min(a1, a2, a3), ma = max(a1, a2, a3), md = a1 + a2 + a3 - mi - ma, y = max(mi, md * (2 - S.VF) / 3);
          mic[m] += y; sM += y;
        }
        // string: a melhor corrente comum, com as séries mais fracas desviadas pelos diodos
        for (let g = 0; g < mapa.length; g++) {
          const l = mapa[g], v = orde[g];
          for (let i = 0; i < l.length; i++) { const m = l[i]; v[i * 3] = g3[m * 3]; v[i * 3 + 1] = g3[m * 3 + 1]; v[i * 3 + 2] = g3[m * 3 + 2]; }
          const p = serie(v) / 3;
          sS += p;
          for (let i = 0; i < l.length; i++) ser[l[i]] += p / l.length;
        }
        if (G3) G3.set(g3, s * N * 3);
        M.livre += sL / N; M.luz += sX / N; M.micro += sM / N; M.string += sS / N;
        mh[ih] += sL / N; mh[ih + 1] += sS / N; mh[ih + 2] += sM / N;
      }
      mes.forEach(function (x) { tot.livre += x.livre; tot.luz += x.luz; tot.micro += x.micro; tot.string += x.string; });
      return { total: tot, mes: mes, mh: mh, passos: A.n, svf: svf, g3: G3,
        mod: mods.map(function (m, a) { return { livre: livre[a], luz: luz[a], micro: mic[a], string: ser[a] }; }) };
    };

    /** Irradiação anual em qualquer ponto do telhado (mapa de calor): grade de células de "lado" metros por água. */
    S.mapaTelhado = function (cfg) {
      const lado = cfg.lado || 0.4, A = S.ano(cfg.local, cfg.passo || 60, cfg.salto || 5), alb = cfg.albedo != null ? cfg.albedo : 0.2;
      return cfg.aguas.map(function (g) {
        const nx = Math.ceil(2 * max(g.base, g.topo) / lado), ny = Math.ceil(g.alt / lado), V = new Float32Array(nx * ny).fill(-1), pts = [];
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const s = (i + 0.5) / nx * 2 * max(g.base, g.topo) - max(g.base, g.topo), t = (j + 0.5) / ny * g.alt;
          if (abs(s) > g.topo + (g.base - g.topo) * t / g.alt) continue;
          pts.push([j * nx + i, g.o[0] + g.s[0] * s + g.t[0] * t + g.n[0] * 0.1, g.o[1] + g.s[1] * s + g.t[1] * t + g.n[1] * 0.1, g.o[2] + g.s[2] * s + g.t[2] * t + g.n[2] * 0.1, 0, 0, 0]);
        }
        const sol = cfg.solidos || [], fc = (1 + cos(g.inc * RAD)) / 2, fg = alb * (1 - cos(g.inc * RAD)) / 2;
        let hd = 0, hr = 0;
        const luz = function (dx, dy, dz, p) { let t = 1; for (const o of sol) { if (tapa(o, p[1], p[2], p[3])) t *= o.tr; if (t === 0) break; } return t; };
        for (const d of CEU) {
          const c = (g.n[0] * d[0] + g.n[1] * d[1] + g.n[2] * d[2]) * d[3];
          if (c <= 0) continue;
          for (const o of sol) mira(o, d[0], d[1], d[2]);
          for (const p of pts) { p[5] += c * luz(d[0], d[1], d[2], p); p[6] += c; }
        }
        for (let k = 0; k < A.n; k++) {
          const c = g.n[0] * A.x[k] + g.n[1] * A.y[k] + g.n[2] * A.z[k];
          hd += A.df[k]; hr += A.gl[k];
          if (c <= 0) continue;
          for (const o of sol) mira(o, A.x[k], A.y[k], A.z[k]);
          for (const p of pts) p[4] += A.bn[k] * c * luz(A.x[k], A.y[k], A.z[k], p);
        }
        for (const p of pts) V[p[0]] = p[4] + hd * fc * (p[6] ? p[5] / p[6] : 1) + hr * fg;
        return { nx: nx, ny: ny, v: V };
      });
    };

    /** Energia de uma disposição (kWh/m² no ano, soma dos módulos) com a luz já calculada de todas as posições (S.simular com guarda). */
    S.avaliar = function (r, pos, ids, micro, porString) {
      if (micro) return ids.reduce(function (a, i) { return a + r.mod[i].micro; }, 0);
      const N = pos.length, G = r.g3;
      let e = 0;
      strings(ids.map(function (i) { return pos[i]; }), porString).forEach(function (l) {
        const q = l.map(function (k) { return ids[k]; }), v = new Float64Array(q.length * 3);
        for (let s = 0, b = 0; s < r.passos; s++, b += N * 3) {
          for (let k = 0; k < q.length; k++) { const c = b + q[k] * 3; v[k * 3] = G[c]; v[k * 3 + 1] = G[c + 1]; v[k * 3 + 2] = G[c + 2]; }
          e += serie(v) / 3;
        }
      });
      return e;
    };

    /**
     * O melhor lugar para N módulos: experimenta blocos inteiros (montáveis em trilhos seguidos) em cada água, fileira e posição, e fica com o que
     * mais gera no ano. Se uma água não comporta tudo, enche a melhor e procura o melhor bloco do restante nas outras.
     */
    S.melhorLugar = function (r, pos, n, micro, porString) {
      const aguas = {}, soma = function (l) { return l.reduce(function (a, p) { return a + r.mod[p.i].luz; }, 0); };
      pos.forEach(function (p) { (aguas[p.agua] || (aguas[p.agua] = [])).push(p); });
      const bloco = function (l, q) {                       // o melhor bloco de q módulos dentro de uma água
        const filas = Array.from(new Set(l.map(function (p) { return p.fila; }))).sort(function (a, b) { return a - b; }), ja = {}, lista = [];
        const lado = function (p) { return (p.col - (p.cols - 1) / 2) * p.w; };
        for (let a = 0; a < filas.length; a++) for (let b = a; b < filas.length; b++) {
          const c = l.filter(function (p) { return p.fila >= filas[a] && p.fila <= filas[b]; });
          if (c.length < q) continue;
          const xs = Array.from(new Set(c.map(function (p) { return Math.round(lado(p) * 100); }))).sort(function (x, y) { return x - y; });
          xs.concat(xs.slice(1).map(function (x, k) { return (x + xs[k]) / 2; })).forEach(function (x0) {
            const ids = c.slice().sort(function (p, t) { return abs(lado(p) - x0 / 100) - abs(lado(t) - x0 / 100) || lado(p) - lado(t) || p.fila - t.fila; })
              .slice(0, q).map(function (p) { return p.i; }).sort(function (p, t) { return p - t; }), k = ids.join();
            if (ja[k]) return;
            ja[k] = 1;
            lista.push({ ids: ids, n: lista.length, luz: ids.reduce(function (e, i) { return e + r.mod[i].micro; }, 0) });
          });
        }
        if (lista.length > S.BLOCOS) lista.sort(function (x, y) { return y.luz - x.luz; }).splice(S.BLOCOS);
        let m = null, me = -1;
        lista.sort(function (x, y) { return x.n - y.n; }).forEach(function (x) {
          const e = S.avaliar(r, pos, x.ids, micro, porString);
          if (e > me * 1.0005) { me = e; m = x.ids; }
        });
        return { ids: m || [], e: me };
      };
      const orde = Object.keys(aguas).map(function (k) { return aguas[k]; }).sort(function (a, b) { return soma(b) / b.length - soma(a) / a.length; });
      let m = null;
      orde.forEach(function (l) { if (l.length >= n) { const b = bloco(l, n); if (!m || b.e > m.e) m = b; } });
      if (m) return m.ids;
      let falta = min(n, pos.length), ids = [];
      orde.forEach(function (l) { if (!falta) return; const x = l.length <= falta ? l.map(function (p) { return p.i; }) : bloco(l, falta).ids; ids = ids.concat(x); falta -= x.length; });
      return ids.sort(function (a, b) { return a - b; });
    };

    /** Disposição comum: um bloco compacto na água principal, centralizado, preenchendo as fileiras; o que não couber vai para a água seguinte. */
    S.emBloco = function (pos, n) {
      return pos.map(function (p, i) { return { i: i, k: p.agua * 1e6 + abs(p.col - (p.cols - 1) / 2) * 1e3 + (p.col > (p.cols - 1) / 2 ? 100 : 0) + p.fila }; })
        .sort(function (a, b) { return a.k - b.k; }).slice(0, n).map(function (x) { return x.i; }).sort(function (a, b) { return a - b; });
    };

    /** Sombra em um instante: fração de cada módulo coberta (0 a 1) com o sol na direção dada. */
    S.instante = function (mods, solidos, entreFilas, p) {
      const G = montar(mods, solidos, entreFilas), tau = new Float32Array(G.N * G.K), toc = new Uint8Array(G.N);
      if (p.y > 0) lancar(G, tau, toc, p.x, p.y, p.z);
      return mods.map(function (m, a) {
        if (p.y <= 0 || m.n[0] * p.x + m.n[1] * p.y + m.n[2] * p.z <= 0) return 1;
        if (!toc[a]) return 0;
        let v = 0; for (let k = 0; k < G.K; k++) v += tau[a * G.K + k];
        return 1 - v / G.K;
      });
    };
    /* ------------------------------------------------------------ o estudo */

    /** Dias pulados na simulação fina: quanto mais módulos, menos dias (o peso de cada dia compensa). */
    S.saltoPara = function (n) { return n <= 60 ? 1 : n <= 150 ? 2 : n <= 400 ? 4 : 6; };

    /**
     * Sol do ano no plano horizontal e no plano de referência das tabelas de irradiação (inclinação igual à latitude, voltado para o
     * equador), sem sombra: kWh/m² por mês. É a base para aplicar o resultado do telhado sobre as horas de sol cadastradas.
     */
    S.referencia = function (loc, albedo) {
      const A = S.ano(loc, 30, 1), inc = abs(loc.lat), n = S.plano(loc.lat > 0 ? 180 : 0, inc).n, alb = albedo != null ? albedo : 0.2;
      const fc = (1 + cos(inc * RAD)) / 2, fg = alb * (1 - cos(inc * RAD)) / 2, ref = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let s = 0; s < A.n; s++) ref[A.mes[s]] += A.bn[s] * max(0, n[0] * A.x[s] + n[1] * A.y[s] + n[2] * A.z[s]) + A.df[s] * fc + A.gl[s] * fg;
      return { horizontal: Array.from(A.horizontal), ref: ref };
    };

    /**
     * O estudo completo, em três partes (cada uma vai para "manda" assim que fica pronta):
     *  1) a disposição pedida: ids dos módulos e a simulação fina (r), com o sol de referência (base);
     *  2) o melhor lugar (melhor), a outra disposição para comparar (outra: o bloco no meio do telhado ou o melhor lugar) e o efeito de
     *     cada obstáculo (obst: o resultado sem ele; horas: a sombra dele por hora do dia); nua: sem nenhum obstáculo;
     *  3) o mapa do sol no telhado inteiro.
     * d: {id, T, M, c (local), obs, ids, n, arr ('bloco' | 'melhor' | 'mao'), inv ('string' | 'micro'), por (módulos por string)}.
     */
    S.trabalho = function (d, manda) {
      const T = d.T, ag = S.aguas(T), sol = S.solidos(d.obs, T, ag), pos = S.posicoes(T, ag, d.M, sol), micro = d.inv === 'micro', fil = S.emSuporte(T);
      const f = function (o) { return S.simular(Object.assign({ local: d.c, solidos: sol, entreFilas: fil, passo: 30, porString: d.por }, o)); };
      const por = function (l) { return l.map(function (i) { return pos[i]; }); };
      const lugar = function () { return pos.length > S.MAXPOS ? S.emBloco(pos, d.n) : pos.length ? S.melhorLugar(f({ mods: pos, passo: 60, salto: pos.length > 300 ? 12 : 6, guarda: true }), pos, d.n, micro, d.por) : []; };
      const melhor = d.arr === 'melhor' ? lugar() : null, ids = melhor || d.ids, salto = S.saltoPara(ids.length);
      manda({ id: d.id, parte: 1, ids: ids, r: f({ mods: por(ids), salto: salto }), base: S.referencia(d.c) });
      const m = melhor || lugar(), q = { mods: por(ids), passo: 60, salto: max(4, salto) };
      const sem = function (o) { return S.solidos(d.obs.filter(function (x) { return o && x !== o; }), T, ag); };
      const base = f(q), k = micro ? 2 : 1;
      manda({ id: d.id, parte: 2, melhor: m, outra: f({ mods: por(melhor ? S.emBloco(pos, ids.length) : m), salto: salto }), base: base.total, nua: f(Object.assign({}, q, { solidos: sem(null) })).total,
        obst: d.obs.map(function (o) {
          if (!sol.some(function (s) { return s.id === o.id; })) return { id: o.id, t: base.total, horas: new Array(24).fill(0) };
          const x = f(Object.assign({}, q, { solidos: sem(o) })), horas = new Array(24).fill(0);
          for (let i = 0; i < 12 * 24; i++) horas[i % 24] += x.mh[i * 3 + k] - base.mh[i * 3 + k];
          return { id: o.id, t: x.total, horas: horas };
        }) });
      manda({ id: d.id, parte: 3, mapa: S.mapaTelhado(S.pedidoMapa(d.c, sol, ag)) });
    };
    /** Pedido do mapa do sol (S.mapaTelhado): células de 35 cm, maiores nos telhados grandes (até umas 4 mil). */
    S.pedidoMapa = function (loc, solidos, aguas) {
      const area = aguas.reduce(function (a, g) { return a + (g.topo + g.base) * g.alt; }, 0);
      return { local: loc, solidos: solidos, aguas: aguas, lado: max(0.35, Math.sqrt(area / 4000)), passo: 60, salto: 6 };
    };

    return S;
  }

  App.Sombra = motor();
  /** Código para o Web Worker: recebe um pedido (S.trabalho) e devolve as partes do resultado. */
  App.Sombra.fonte = 'const S=(' + motor.toString() + ')();onmessage=function(e){S.trabalho(e.data,function(m){postMessage(m);});};';
})(window.App);
