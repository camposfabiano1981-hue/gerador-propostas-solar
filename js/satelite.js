/*
 * Telhado pelo satélite (App.Satelite): a pessoa acha a casa do cliente na foto e toca nela, e o comprimento, a largura e a direção do telhado
 * entram sozinhos no Telhado 3D, com as construções vizinhas em volta.
 *  - medidas: contornos de edificações da Microsoft (dados/contornos, CDLA-Permissive 2.0), nas cidades que têm os arquivos;
 *  - foto: World Imagery da Esri, com os nomes das ruas por cima, pela chave da conta da empresa (App.Mapas) ou, sem ela, pelo endereço aberto.
 *    Serve para achar a casa e de chão no desenho em 3D: nada é medido nem desenhado sobre ela;
 *  - as duas imagens têm alguns metros de diferença: na tela, os contornos são encaixados na foto pelas bordas. O que fica guardado é a posição
 *    do contorno, sem esse ajuste.
 * A inclinação do telhado e as alturas não aparecem no satélite: continuam informadas. Planos em metros: x = leste, y = norte, a partir da casa.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, S = App.Sombra, h = U.h, RAD = Math.PI / 180;
  const G = {};

  const lim = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  const d1 = function (x) { return Math.round(x * 10) / 10; };
  const volta360 = function (a) { return ((a % 360) + 360) % 360; };

  /* ------------------------------------------------------------ do globo para o plano */

  const FINO = 21, MUNDO = Math.pow(2, FINO) * 256;        // "pixels do mundo": os do zoom 21 dos mapas da web (uns 7 cm em Corumbá)
  G.mundo = function (lat, lon) { return { x: (lon + 180) / 360 * MUNDO, y: (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * MUNDO }; };
  G.globo = function (x, y) { return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / MUNDO))) / RAD, lon: x / MUNDO * 360 - 180 }; };

  /** Metros por grau de longitude (x) e de latitude (y), no elipsoide WGS84. */
  G.grau = function (lat) {
    const f = lat * RAD;
    return { x: 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f), y: 111132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f) };
  };
  /** Metros por pixel do mundo na latitude, para leste (x) e para o norte (y). */
  G.escala = function (lat) { const g = G.grau(lat); return { x: g.x * 360 / MUNDO, y: g.y * 360 * Math.cos(lat * RAD) / MUNDO }; };

  /** Plano em metros em volta de um ponto: do pixel do mundo (X, Y) para leste e norte, e a volta. Vale para alguns quilômetros. */
  G.plano = function (lat, lon) {
    const o = G.mundo(lat, lon), e = G.escala(lat);
    return {
      x: function (X) { return (X - o.x) * e.x; }, y: function (Y) { return (o.y - Y) * e.y; },
      X: function (x) { return o.x + x / e.x; }, Y: function (y) { return o.y - y / e.y; }
    };
  };

  /** Bloco de contornos guardado (dados/contornos: diferenças em pixels do mundo a partir do canto x0, y0) → [[[X, Y], …], …]. */
  G.decifrar = function (l, x0, y0) {
    return l.map(function (q) {
      const P = [];
      let x = x0, y = y0;
      for (let i = 0; i < q.length; i += 2) { x += q[i]; y += q[i + 1]; P.push([x, y]); }
      return P;
    });
  };

  /* ------------------------------------------------------------ geometria dos contornos */

  G.area = function (P) {
    let a = 0;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1];
    return Math.abs(a) / 2;
  };

  /** O ponto está dentro do contorno? */
  G.contem = function (P, x, y) {
    let d = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[i], b = P[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) d = !d;
    }
    return d;
  };
  /** Distância do ponto à borda do contorno. */
  G.borda = function (P, x, y) {
    let m = Infinity;
    P.forEach(function (p, i) {
      const q = P[(i + 1) % P.length], dx = q[0] - p[0], dy = q[1] - p[1], t = lim(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      m = Math.min(m, Math.hypot(p[0] + dx * t - x, p[1] + dy * t - y));
    });
    return m;
  };

  const girar = function (P, ang) { const c = Math.cos(ang), s = Math.sin(ang); return P.map(function (p) { return [p[0] * c + p[1] * s, p[1] * c - p[0] * s]; }); };
  const caixa = function (P) {
    const q = [Infinity, Infinity, -Infinity, -Infinity];
    P.forEach(function (p) { q[0] = Math.min(q[0], p[0]); q[1] = Math.min(q[1], p[1]); q[2] = Math.max(q[2], p[0]); q[3] = Math.max(q[3], p[1]); });
    return q;
  };
  /** Retângulo pelos eixos virados de ang: a é o lado maior e ang o rumo dele (a partir do leste, para o norte, de 0 a π). */
  const retangulo = function (q, ang, area) {
    const w = q[2] - q[0], l = q[3] - q[1], u = (q[0] + q[2]) / 2, v = (q[1] + q[3]) / 2, c = Math.cos(ang), s = Math.sin(ang), pi = Math.PI;
    return { x: u * c - v * s, y: u * s + v * c, a: Math.max(w, l), b: Math.min(w, l), ang: (((w >= l ? ang : ang + pi / 2) % pi) + pi) % pi, cheio: area / (w * l || 1) };
  };

  /** Menor retângulo em volta do contorno: {x, y, a, b, ang, cheio (parte do retângulo que a casa ocupa)}. */
  G.emVolta = function (P) {
    let m = null;
    P.forEach(function (p, i) {
      const q = P[(i + 1) % P.length], dx = q[0] - p[0], dy = q[1] - p[1];
      if (Math.hypot(dx, dy) < 0.5) return;
      const ang = Math.atan2(dy, dx), c = caixa(girar(P, ang)), ar = (c[2] - c[0]) * (c[3] - c[1]);
      if (!m || ar < m.ar - 0.01) m = { ar: ar, c: c, ang: ang };
    });
    return m ? retangulo(m.c, m.ang, G.area(P)) : null;
  };

  /** Maior retângulo dentro do contorno, nos eixos virados de ang: o corpo principal de uma casa em L ou em T. */
  G.parteMaior = function (P, ang) {
    const Q = girar(P, ang), c = caixa(Q), w = c[2] - c[0], l = c[3] - c[1], e = Math.max(0.2, Math.max(w, l) / 180), nx = Math.max(1, Math.round(w / e)), ny = Math.max(1, Math.round(l / e));
    const ex = w / nx, ey = l / ny, alt = new Array(nx).fill(0);
    let m = null;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) alt[i] = G.contem(Q, c[0] + (i + 0.5) * ex, c[1] + (j + 0.5) * ey) ? alt[i] + 1 : 0;
      const pilha = [];                                    // maior retângulo do histograma desta linha
      for (let i = 0; i <= nx; i++) {
        const a = i < nx ? alt[i] : 0;
        let ini = i;
        while (pilha.length && pilha[pilha.length - 1][1] >= a) {
          const t = pilha.pop(), ar = (i - t[0]) * ex * t[1] * ey;
          if (!m || ar > m.ar) m = { ar: ar, c: [c[0] + t[0] * ex, c[1] + (j + 1 - t[1]) * ey, c[0] + i * ex, c[1] + (j + 1) * ey] };
          ini = t[0];
        }
        pilha.push([ini, a]);
      }
    }
    return m && m.ar > 0 ? retangulo(m.c, ang, m.ar) : null;
  };

  /** Os telhados possíveis no contorno: a casa toda e, quando ela não é um retângulo, a parte maior. {toda, maior (ou null), area}. */
  G.casa = function (P) {
    const t = G.emVolta(P);
    if (!t) return null;
    const m = t.cheio < 0.86 ? G.parteMaior(P, t.ang) : null;
    return { toda: t, maior: m && m.a * m.b < 0.93 * t.a * t.b ? m : null, area: G.area(P) };
  };

  /**
   * Medidas do telhado no retângulo: a cumeeira no lado maior (com vira, no menor) e a água principal para o lado mais perto do norte
   * (no hemisfério norte, do sul). → {comp, larg, az}.
   */
  G.telhado = function (r, vira, lat) {
    const ang = r.ang + (vira ? Math.PI / 2 : 0), alvo = lat > 0 ? 180 : 0;
    let az = volta360(-ang / RAD);
    if (Math.abs(((az - alvo + 540) % 360) - 180) > 90) az = volta360(az + 180);
    return { comp: d1(vira ? r.b : r.a), larg: d1(vira ? r.a : r.b), az: Math.round(az) % 360 };
  };

  /** Das opções da casa ({qual: 'maior' | 'toda', vira}), a que mais se parece com o telhado do estudo; sem telhado, a primeira. */
  G.comoEsta = function (c, tel, lat) {
    let m = null;
    (c.maior ? ['maior', 'toda'] : ['toda']).forEach(function (q) {
      [false, true].forEach(function (vira) {
        const t = G.telhado(c[q], vira, lat), lado = tel ? Math.abs(((t.az - tel.az + 540) % 360) - 180) : 0;
        const e = tel ? Math.abs(t.comp - tel.comp) + Math.abs(t.larg - tel.larg) + Math.min(lado, 180 - lado) / 10 : 0;
        if (!m || e < m.e - 0.01) m = { e: e, qual: q, vira: vira };
      });
    });
    return { qual: m.qual, vira: m.vira };
  };

  G.PERTO = 20;     // vizinhos até esta distância da casa (m) entram no desenho
  G.MAXV = 20;

  /**
   * Os vizinhos como obstáculos do estudo, no lugar e na direção deles, com a altura dada (enquanto não passam do beiral da casa, não fazem
   * sombra no telhado). casa: {x, y}; tel: o telhado (com az); lista: contornos; eu: o contorno da casa (ou null).
   */
  G.vizinhos = function (casa, tel, lista, eu, alt) {
    const l = [], hu = tel.comp / 2, hv = tel.larg / 2, MAIOR = 80, LONGE = App.Telhado.LONGE;
    const naCasa = function (x, y) { return S.naCasa(tel, x - casa.x, -(y - casa.y)); };
    const invade = function (r) {                          // quanto o retângulo do vizinho entra na casa, em metros
      const c = Math.cos(r.ang), s = Math.sin(r.ang);
      let m = 0;
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
        const a = r.a * i / 8, b = r.b * j / 8, q = naCasa(r.x + a * c - b * s, r.y + a * s + b * c);
        m = Math.max(m, Math.min(hu - Math.abs(q.u), hv - Math.abs(q.v)));
      }
      return m;
    };
    lista.forEach(function (P) {
      if (P === eu || G.area(P) < 12) return;
      const cx = P.reduce(function (a, p) { return a + p[0]; }, 0) / P.length, cy = P.reduce(function (a, p) { return a + p[1]; }, 0) / P.length;
      if (Math.hypot(cx - casa.x, cy - casa.y) > 160) return;
      let d = Infinity;
      P.forEach(function (p, i) {
        const q = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])));
        for (let k = 0; k < n; k++) { const t = naCasa(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n); d = Math.min(d, Math.hypot(Math.max(0, Math.abs(t.u) - hu), Math.max(0, Math.abs(t.v) - hv))); }
      });
      if (d > G.PERTO) return;
      let r = G.emVolta(P);
      if (!r) return;
      if (r.cheio < 0.75 || invade(r) > 0.4) r = G.parteMaior(P, r.ang) || r;
      const k = invade(r);
      if (k > 1.5 || r.b < 1.5) return;                    // contorno repetido ou sobre a própria casa
      if (r.a > MAIOR) {                                   // galpão muito comprido: fica o trecho mais perto da casa
        const c = Math.cos(r.ang), s = Math.sin(r.ang), t = lim((casa.x - r.x) * c + (casa.y - r.y) * s, (MAIOR - r.a) / 2, (r.a - MAIOR) / 2);
        r = Object.assign({}, r, { x: r.x + t * c, y: r.y + t * s, a: MAIOR, b: Math.min(MAIOR, r.b) });
      }
      const o = naCasa(r.x, r.y);
      if (Math.max(Math.abs(o.u), Math.abs(o.v)) > LONGE) return;
      l.push({ d: d, r: r });
    });
    return l.sort(function (a, b) { return a.d - b.d; }).slice(0, G.MAXV).map(function (q) {
      const r = q.r, p = naCasa(r.x, r.y);
      let g = (((90 - r.ang / RAD) - (tel.az + 90) + 45) % 180 + 180) % 180 - 45, larg = r.a, prof = r.b;   // −45 a 135: acima de 45, o lado maior é o fundo
      if (g > 45) { g -= 90; larg = r.b; prof = r.a; }
      return { id: 'o' + U.uid(), tipo: 'predio', u: d1(p.u), v: d1(p.v), larg: d1(larg), prof: d1(prof), alt: alt, giro: d1(g), sat: true };
    });
  };

  /** Vira a casa mantendo no lugar o que está no chão (com a foto por baixo, só a casa muda). */
  G.virar = function (tel, obs, az) {
    const de = Object.assign({}, tel);
    tel.az = volta360(az);
    obs.forEach(function (o) {
      if (App.Telhado.noTelhado(o.tipo)) return;
      const p = S.noTerreno(de, o.u, o.v), q = S.naCasa(tel, p.x, p.z);
      o.u = Math.round(q.u * 100) / 100; o.v = Math.round(q.v * 100) / 100;
      if (o.tipo !== 'predio') return;
      let g = ((U.numOr(o.giro, 0) + de.az - tel.az + 45) % 180 + 180) % 180 - 45;
      if (g > 45) { g -= 90; const t = o.larg; o.larg = o.prof; o.prof = t; }
      o.giro = d1(g);
    });
  };

  /**
   * Os obstáculos do estudo depois de escolher a casa: os do telhado ficam; os do chão que a pessoa pôs ficam no mesmo lugar do terreno,
   * a não ser que a casa seja outra; os vizinhos são os novos, com a altura já informada para os que continuam. antes e depois: {tel, sat};
   * obs: os obstáculos de antes; novos: os vizinhos da casa escolhida.
   */
  G.trocarCasa = function (antes, depois, obs, novos) {
    const p = antes.sat && G.plano(antes.sat.lat, antes.sat.lon), q = p && G.mundo(depois.sat.lat, depois.sat.lon), dx = p ? p.x(q.x) : 0, dz = p ? -p.y(q.y) : 0;
    const outra = Math.hypot(dx, dz) > 15, lugar = function (o, tel) { return S.noTerreno(tel, o.u, o.v); };
    const l = [];
    obs.forEach(function (o) {
      if (App.Telhado.noTelhado(o.tipo)) { if (!outra) l.push(App.Telhado.dentro(o, depois.tel)); return; }
      if (outra) return;
      const t = lugar(o, antes.tel), x = t.x - dx, z = t.z - dz;
      if (!o.sat) { const c = S.naCasa(depois.tel, x, z); l.push(App.Telhado.dentro(Object.assign(o, { u: c.u, v: c.v }), depois.tel)); return; }
      const n = novos.find(function (v) { const e = lugar(v, depois.tel); return Math.hypot(e.x - x, e.z - z) < 3; });
      if (n) n.alt = o.alt;
    });
    return l.concat(novos);
  };

  /**
   * Quanto mover os contornos (em pixels da foto) para caírem sobre as bordas dela: o deslocamento em que as cores mais mudam de um lado
   * para o outro dos contornos. d: ImageData; L: contornos em pixels da foto. → {x, y, certo (o pico se destaca)}.
   */
  G.encaixe = function (d, L) {
    const W = d.width, H = d.height, px = d.data, gx = new Float32Array(W * H), gy = new Float32Array(W * H);
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = j * W + i;
      let m = -1;
      for (let c = 0; c < 3; c++) {
        const a = (px[(k + 1) * 4 + c] - px[(k - 1) * 4 + c]) / 2, b = (px[(k + W) * 4 + c] - px[(k - W) * 4 + c]) / 2, q = a * a + b * b;
        if (q > m) { m = q; gx[k] = a; gy[k] = b; }
      }
    }
    let P = [];
    L.forEach(function (C) {
      C.forEach(function (p, i) {
        const q = C[(i + 1) % C.length], dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy);
        if (c < 4) return;
        for (let t = 0.4; t < c; t += 0.8) P.push([p[0] + dx * t / c, p[1] + dy * t / c, dy / c, -dx / c]);
      });
    });
    if (P.length < 200) return { x: 0, y: 0, certo: false };
    const salto = Math.max(1, Math.floor(P.length / 6000));
    P = P.filter(function (_, i) { return i % salto === 0; });
    const nota = function (dx, dy, pulo) {
      let s = 0, n = 0;
      for (let k = 0; k < P.length; k += pulo, n++) {
        const p = P[k], x = p[0] + dx - 0.5, y = p[1] + dy - 0.5, i = Math.floor(x), j = Math.floor(y);
        if (i < 0 || j < 0 || i > W - 2 || j > H - 2) continue;
        const a = x - i, b = y - j, q = j * W + i, w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
        s += Math.min(40, Math.abs((gx[q] * w0 + gx[q + 1] * w1 + gx[q + W] * w2 + gx[q + W + 1] * w3) * p[2] + (gy[q] * w0 + gy[q + 1] * w1 + gy[q + W] * w2 + gy[q + W + 1] * w3) * p[3]));
      }
      return s / n;
    };
    const N = [], pulo = Math.max(1, Math.floor(P.length / 2500));       // primeiro de metro em metro, com parte dos pontos; depois fino, com todos
    let m = { v: -1, x: 0, y: 0 };
    for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) { const v = nota(x, y, pulo); N.push(v); if (v > m.v) m = { v: v, x: x, y: y }; }
    const o = N.slice().sort(function (a, b) { return a - b; }), med = o[o.length >> 1], dp = Math.sqrt(N.reduce(function (a, v) { return a + (v - med) * (v - med); }, 0) / N.length);
    if (!(dp > 0) || m.v - med < 3 * dp) return { x: 0, y: 0, certo: false };
    const c = m;
    m = { v: -1, x: 0, y: 0 };
    for (let y = -0.75; y <= 0.75; y += 0.25) for (let x = -0.75; x <= 0.75; x += 0.25) { const v = nota(c.x + x, c.y + y, 1); if (v > m.v) m = { v: v, x: c.x + x, y: c.y + y }; }
    return { x: m.x, y: m.y, certo: true };
  };

  /* ------------------------------------------------------------ a foto, em blocos */

  let conta = '';                                          // a chave da conta da Esri (Configurações › Empresa); '' = o endereço aberto
  /** Lê a chave ao abrir a foto. Se ela mudou, o que estava guardado é pedido de novo. */
  function lerConta() {
    const c = App.Mapas.config().esriKey;
    if (c !== conta) { conta = c; guarda.clear(); infos.clear(); chaos.clear(); }
  }
  const daEsri = function (camada, caminho) { return App.Mapas.urlEsri(conta, camada, caminho); };
  /** Sem a chave, a Esri não fica sabendo de que site vem o pedido. A chave, porém, só vale no endereço autorizado: aí vai o do site, sem a página. */
  const quemPede = function () { return conta ? 'origin' : 'no-referrer'; };
  const COMUM = 17, FINA = 19;                             // a foto vai até o zoom 17 em toda parte e, em algumas cidades, até o 19
  const lado = function (z) { return MUNDO / Math.pow(2, z); };      // lado do bloco, em pixels do mundo
  const tela = function (w, a) { const c = document.createElement('canvas'); c.width = w; c.height = a; return c; };

  /** Realce leve das bordas: a foto mais a diferença entre ela e a versão borrada. d: ImageData → três cores por pixel. */
  function realce(d) {
    const W = d.width, H = d.height, P = [0.3205, 0.2327, 0.0891, 0.018], meio = new Float32Array(W * H * 3), s = new Float32Array(W * H * 3), D = d.data;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let n = 0; n < 3; n++) {
      let v = P[0] * D[(j * W + i) * 4 + n];
      for (let r = 1; r < 4; r++) v += P[r] * (D[(j * W + Math.max(0, i - r)) * 4 + n] + D[(j * W + Math.min(W - 1, i + r)) * 4 + n]);
      meio[(j * W + i) * 3 + n] = v;
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let n = 0; n < 3; n++) {
      let v = P[0] * meio[(j * W + i) * 3 + n];
      for (let r = 1; r < 4; r++) v += P[r] * (meio[(Math.max(0, j - r) * W + i) * 3 + n] + meio[(Math.min(H - 1, j + r) * W + i) * 3 + n]);
      const o = D[(j * W + i) * 4 + n];
      s[(j * W + i) * 3 + n] = o + 0.9 * (o - v);
    }
    return s;
  }
  function nitida(im) {
    const c = tela(256, 256), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, 256, 256), s = realce(d);
    for (let i = 0, k = 0; i < d.data.length; i += 4, k += 3) { d.data[i] = s[k]; d.data[i + 1] = s[k + 1]; d.data[i + 2] = s[k + 2]; }
    g.putImageData(d, 0, 0);
    return c;
  }

  /** Amplia a foto com nitidez (interpolação cúbica, sem os degraus do zoom do navegador). d: ImageData; k: vezes. → canvas. */
  G.ampliar = function (d, k) {
    const W = d.width, H = d.height, w = W * k, a = -0.75, peso = [], D = realce(d);
    for (let f = 0; f < k; f++) {
      const t = (f + 0.5) / k + (f + 0.5 < k / 2 ? 0.5 : -0.5), q = [1 + t, t, 1 - t, 2 - t];
      peso.push({ i: f + 0.5 < k / 2 ? -1 : 0, w: q.map(function (x) { return x <= 1 ? ((a + 2) * x - (a + 3)) * x * x + 1 : ((a * x - 5 * a) * x + 8 * a) * x - 4 * a; }) });
    }
    const meio = new Float32Array(w * H * 3), c = tela(w, H * k);
    for (let j = 0; j < H; j++) for (let x = 0; x < w; x++) {
      const p = peso[x % k], i = Math.floor(x / k) + p.i;
      for (let n = 0; n < 3; n++) { let s = 0; for (let m = 0; m < 4; m++) s += p.w[m] * D[(j * W + lim(i + m - 1, 0, W - 1)) * 3 + n]; meio[(j * w + x) * 3 + n] = s; }
    }
    const g = c.getContext('2d'), out = g.createImageData(w, H * k);
    for (let y = 0; y < H * k; y++) {
      const p = peso[y % k], j = Math.floor(y / k) + p.i, l = [0, 1, 2, 3].map(function (m) { return lim(j + m - 1, 0, H - 1) * w * 3; });
      for (let x = 0, q = y * w * 4; x < w; x++, q += 4) {
        for (let n = 0; n < 3; n++) out.data[q + n] = p.w[0] * meio[l[0] + x * 3 + n] + p.w[1] * meio[l[1] + x * 3 + n] + p.w[2] * meio[l[2] + x * 3 + n] + p.w[3] * meio[l[3] + x * 3 + n];
        out.data[q + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
    return c;
  };

  const guarda = new Map(), ouvintes = new Set(), agora = function () { return performance.now(); };
  const chaveDe = function (camada, z, x, y) { return camada + '/' + z + '/' + x + '/' + y; };
  /**
   * Bloco da foto ('foto') ou das ruas ('ruas'), pedido na primeira vez: {im, tela (o que se desenha), erro, pronta (promessa do bloco)}. O que
   * falhou é pedido de novo depois de alguns segundos; a foto que não existe naquele zoom, não.
   */
  function bloco(camada, z, x, y) {
    const k = chaveDe(camada, z, x, y);
    let b = guarda.get(k);
    if (b && !(b.erro && agora() - b.erro > 8000)) { guarda.delete(k); guarda.set(k, b); return b; }
    b = { im: null, tela: null, erro: 0, pronta: null };
    guarda.set(k, b);
    if (guarda.size > 260) guarda.delete(guarda.keys().next().value);
    b.pronta = new Promise(function (ok) {
      const im = new Image(), extra = camada === 'ruas' || z > COMUM;
      const fim = function (falhou) { clearTimeout(t); im.onload = im.onerror = null; if (falhou) b.erro = falhou; ok(b); ouvintes.forEach(function (f) { f(); }); };
      const t = setTimeout(function () { fim(agora()); }, 20000);
      im.crossOrigin = 'anonymous'; im.referrerPolicy = quemPede();
      im.onload = function () { b.im = im; b.tela = extra ? im : nitida(im); fim(0); };
      im.onerror = function () { fim(extra && navigator.onLine !== false ? Infinity : agora()); };
      im.src = daEsri(camada, '/tile/' + z + '/' + y + '/' + x + (extra && camada === 'foto' ? '?blankTile=false' : ''));
    });
    return b;
  }
  const prontos = function (z, x0, y0, x1, y1) {           // os blocos da foto que cobrem o retângulo (pixels do mundo), quando chegarem
    const s = lado(z), l = [];
    for (let x = Math.floor(x0 / s); x * s < x1; x++) for (let y = Math.floor(y0 / s); y * s < y1; y++) l.push(bloco('foto', z, x, y).pronta);
    return Promise.all(l);
  };
  /** Recorte da foto no zoom z, pixel a pixel, com os blocos já guardados: {c (canvas), x0, y0, f (pixels do mundo por pixel), falta}. */
  function recorte(z, x0, y0, x1, y1, fundo) {
    const f = lado(z) / 256, a = Math.floor(x0 / f), b = Math.floor(y0 / f), c = tela(Math.ceil(x1 / f) - a, Math.ceil(y1 / f) - b), g = c.getContext('2d', { willReadFrequently: true });
    let falta = 0;
    if (fundo) { g.fillStyle = fundo; g.fillRect(0, 0, c.width, c.height); }
    for (let x = Math.floor(a / 256); x * 256 < a + c.width; x++) for (let y = Math.floor(b / 256); y * 256 < b + c.height; y++) {
      const t = guarda.get(chaveDe('foto', z, x, y));
      if (t && t.im) g.drawImage(t.im, x * 256 - a, y * 256 - b); else falta++;
    }
    return { c: c, x0: a * f, y0: b * f, f: f, falta: falta };
  }

  const infos = new Map();
  /** Pela conta, a Esri não informa a data: o zoom mais fino sai de pedir um bloco de cada, no ponto (o que diz "sem foto aqui" tem 2,5 KB). */
  function maisFino(lat, lon, sinal) {
    const m = G.mundo(lat, lon);
    return Promise.all([FINA, FINA - 1].map(function (z) {
      const s = lado(z);
      return fetch(daEsri('foto', '/tile/' + z + '/' + Math.floor(m.y / s) + '/' + Math.floor(m.x / s) + '?blankTile=false'), { signal: sinal, referrerPolicy: quemPede() })
        .then(function (r) { return r.ok && /image/.test(r.headers.get('content-type') || '') ? r.arrayBuffer().then(function (b) { return b.byteLength > 2600; }) : false; });
    })).then(function (t) { return { ate: t[0] ? FINA : t[1] ? FINA - 1 : COMUM, data: function () { return ''; } }; });
  }
  /** Data de cada zoom e zoom mais fino da foto no lugar, pela própria Esri: {ate, data(z) → 'dd/mm/aaaa' ou ''}. Sem resposta: até o 17, sem data. */
  G.sobre = function (lat, lon) {
    const la = lat.toFixed(3), lo = lon.toFixed(3), k = la + ',' + lo, d = function (x) { return (Number(x) || 0); };
    if (!infos.has(k)) {
      const ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 12000);
      infos.set(k, (conta ? maisFino(d(la), d(lo), ctl.signal) : fetch(daEsri('foto', '/identify?f=json&geometryType=esriGeometryPoint&geometry=' + lo + ',' + la + '&sr=4326&layers=all:4&tolerance=0&mapExtent=' +
        [d(lo) - 0.001, d(la) - 0.001, d(lo) + 0.001, d(la) + 0.001].map(function (x) { return x.toFixed(4); }).join() + '&imageDisplay=400,400,96&returnGeometry=false'), { signal: ctl.signal, referrerPolicy: quemPede() })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(G.lerSobre))
        .catch(function (e) { console.warn('data da foto de satélite:', e && e.message); infos.delete(k); return G.lerSobre(null); }).finally(function () { clearTimeout(t); }));
    }
    return infos.get(k);
  };
  G.lerSobre = function (j) {
    const l = ((j && j.results) || []).map(function (r) {
      const a = r.attributes || {}, d = String(a['DATE (YYYYMMDD)'] || '').match(/^(\d{4})(\d\d)(\d\d)$/);
      return { de: Number(a.FROM_CACHE_LEVEL), ate: Number(a.TO_CACHE_LEVEL), data: d ? d[3] + '/' + d[2] + '/' + d[1] : '' };
    }).filter(function (x) { return isFinite(x.de) && isFinite(x.ate); });
    return {
      ate: lim(l.reduce(function (m, x) { return Math.max(m, x.ate); }, COMUM), COMUM, FINA),
      data: function (z) { const x = l.find(function (y) { return z >= y.de && z <= y.ate; }); return x ? x.data : ''; }
    };
  };
  /** Créditos exigidos pelas fontes, com a data da foto. x: {data, ruas, contornos}. */
  G.credito = function (x) {
    const e = App.Mapas.ESRI[conta ? 'conta' : 'aberto'];
    return 'Powered by Esri · Foto: ' + e.creditoFoto + (x.data ? ', ' + x.data : '') + (x.ruas ? ' · Ruas: ' + e.creditoRuas : '') + (x.contornos ? ' · Contornos: Microsoft' : '');
  };

  /* ------------------------------------------------------------ os contornos, em blocos */

  G.CONTORNOS = 'dados/contornos/';
  let indice = null;
  const lerJson = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); };
  function lerIndice() {
    if (!indice) {
      indice = lerJson(G.CONTORNOS + 'indice.json?v=' + (App.VERSAO_APP || '')).then(function (d) {
        return { versao: d.versao, blocos: d.blocos.map(function (n) { const q = n.split('-').map(Number), s = lado(q[0]); return { nome: n, x0: q[1] * s, y0: q[2] * s, s: s, pede: null }; }) };
      });
      indice.catch(function () { indice = null; });
    }
    return indice;
  }
  /**
   * Contornos em volta do retângulo (pixels do mundo): {casas: [{P, x, y (centro), r (raio)}], coberta (há contornos até uns 3 km)}. Cada bloco é
   * lido uma vez só.
   */
  G.contornos = async function (x0, y0, x1, y1) {
    const I = await lerIndice(), toca = function (b, m) { return b.x0 < x1 + m && b.x0 + b.s > x0 - m && b.y0 < y1 + m && b.y0 + b.s > y0 - m; };
    const l = await Promise.all(I.blocos.filter(function (b) { return toca(b, 0); }).map(function (b) {
      if (!b.pede) {
        b.pede = lerJson(G.CONTORNOS + b.nome + '.json?v=' + I.versao).then(function (d) {
          return G.decifrar(d, b.x0, b.y0).map(function (P) { const c = caixa(P); return { P: P, x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2, r: Math.hypot(c[2] - c[0], c[3] - c[1]) / 2 }; });
        });
        b.pede.catch(function () { b.pede = null; });
      }
      return b.pede;
    }));
    return { casas: [].concat.apply([], l), coberta: I.blocos.some(function (b) { return toca(b, 45000); }) };
  };

  const QUADRA = lado(COMUM) * 2, encaixes = new Map();    // o encaixe é por área de 2 × 2 blocos do zoom 17 (uns 580 m)
  /** Encaixe dos contornos na foto na área do ponto: {v: null enquanto não sai, ou {x, y (pixels do mundo), certo}, pronta (promessa)}. */
  function encaixeEm(X, Y) {
    const a = Math.floor(X / QUADRA), b = Math.floor(Y / QUADRA), k = a + ',' + b;
    let e = encaixes.get(k);
    if (e) return e;
    e = { v: null, pronta: null };
    encaixes.set(k, e);
    e.pronta = (async function () {
      const x0 = a * QUADRA, y0 = b * QUADRA, x1 = x0 + QUADRA, y1 = y0 + QUADRA;
      let v = { x: 0, y: 0, certo: false };
      try {
        const c = (await Promise.all([G.contornos(x0, y0, x1, y1), prontos(COMUM, x0, y0, x1, y1)]))[0].casas.filter(function (q) { return q.x >= x0 && q.x < x1 && q.y >= y0 && q.y < y1; });
        const r = recorte(COMUM, x0, y0, x1, y1);
        if (r.falta) encaixes.delete(k);                   // sem a foto inteira, tenta de novo depois
        else if (c.length) {
          const q = G.encaixe(r.c.getContext('2d').getImageData(0, 0, r.c.width, r.c.height), c.map(function (z) { return z.P.map(function (p) { return [(p[0] - x0) / r.f, (p[1] - y0) / r.f]; }); }));
          v = { x: q.x * r.f, y: q.y * r.f, certo: q.certo };
        }
      } catch (x) { encaixes.delete(k); console.warn('encaixe dos contornos:', x && x.message); }
      e.v = v;
      return e;
    })();
    return e;
  }
  /** O encaixe a usar no ponto: o da área dele ou, quando ele não ficou claro, a média das áreas vizinhas já calculadas. null = ainda calculando. */
  function desvio(X, Y) {
    const e = encaixeEm(X, Y);
    if (!e.v || e.v.certo) return e.v;
    const a = Math.floor(X / QUADRA), b = Math.floor(Y / QUADRA), l = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = encaixes.get((a + i) + ',' + (b + j)); if (q && q.v && q.v.certo) l.push(q.v); }
    return l.length ? { x: l.reduce(function (s, q) { return s + q.x; }, 0) / l.length, y: l.reduce(function (s, q) { return s + q.y; }, 0) / l.length, certo: false } : e.v;
  }

  /* ------------------------------------------------------------ a foto como chão do desenho em 3D */

  const chaos = new Map(), LONGE = 170, FUNDO = '#7d8a68';
  /**
   * A foto em volta da casa ({lat, lon}), com ela no centro: {chave, credito, pinta(ctx, lado em pixels, raio em metros)}; sem internet, null.
   * Guarda as últimas, para a volta à tela e o desfazer.
   */
  G.chao = function (c) {
    const k = c.lat + ',' + c.lon;
    lerConta();
    if (!chaos.has(k)) {
      if (chaos.size > 3) chaos.delete(chaos.keys().next().value);
      const p = fazerChao(c).catch(function (e) { console.warn('foto de satélite:', e && e.message); return null; });
      chaos.set(k, p);
      p.then(function (x) { if (!x) chaos.delete(k); });
    }
    return chaos.get(k);
  };
  async function fazerChao(c) {
    const o = G.mundo(c.lat, c.lon), e = G.escala(c.lat), info = G.sobre(c.lat, c.lon), enc = encaixeEm(o.x, o.y).pronta;
    await enc;
    const d = desvio(o.x, o.y) || { x: 0, y: 0 }, X = o.x + d.x, Y = o.y + d.y, ate = (await info).ate;
    const em = function (r) { return [X - r / e.x, Y - r / e.y, X + r / e.x, Y + r / e.y]; }, buscar = function (z, r) { return prontos.apply(null, [z].concat(em(r))); };
    await Promise.all([buscar(COMUM, LONGE), ate > COMUM ? buscar(ate, 66) : null]);
    if (recorte.apply(null, [COMUM].concat(em(40))).falta) return null;
    const tem = await G.contornos.apply(null, em(40)).then(function (q) { return q.coberta; }, function () { return false; });
    return {
      chave: c.lat + ',' + c.lon, credito: G.credito({ data: (await info).data(ate), contornos: tem }),
      pinta: function (q, W, R) {
        const k = W / (2 * R), pinta = function (r, img, n) { q.drawImage(img, W / 2 + (r.x0 - X) * e.x * k, W / 2 + (r.y0 - Y) * e.y * k, img.width * r.f * e.x * k / n, img.height * r.f * e.y * k / n); };
        q.fillStyle = FUNDO; q.fillRect(0, 0, W, W);
        q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high';
        const r = recorte.apply(null, [COMUM].concat(em(R + 6), FUNDO)), n = lim(Math.floor(640 / r.c.width), 1, 4);
        pinta(r, G.ampliar(r.c.getContext('2d').getImageData(0, 0, r.c.width, r.c.height), n), n);
        if (ate > COMUM) { const f = recorte.apply(null, [ate].concat(em(Math.min(R + 6, 66)))); pinta(f, f.c, 1); }
        const g = q.getImageData(0, 0, W, W), b = g.data;  // grão fino: de perto, o chão não parece um borrão
        let s = 7;
        for (let i = 0; i < b.length; i += 4) { s = (s * 16807) % 2147483647; const x = (s / 2147483647 - 0.5) * 22; b[i] += x; b[i + 1] += x; b[i + 2] += x; }
        q.putImageData(g, 0, 0);
      }
    };
  }

  /* ------------------------------------------------------------ escolher a casa */

  const m1 = function (x) { return U.fmt(x, 1) + ' m'; };
  const VISTA = { estado: 900, cidade: 600, cep: 220 };    // largura da foto na abertura (m), pelo que se sabe do lugar; no ponto certo, 105
  const CASAS = 1.1;                                       // a partir desta aproximação (pontos da tela por metro) os contornos aparecem
  const AMARELO = '#FFDD40', OURO = '#F6A81C';

  /**
   * O mapa com a foto, as ruas e os contornos, em tela cheia no celular. o: {sat: {lat, lon, contorno} (a casa já escolhida) ou null, ponto: {lat,
   * lon, origem} (onde abrir sem ela), cidade, tel: o telhado do estudo, aoUsar(r)}. r: {comp, larg, az (sem eles, o ponto não tem
   * contorno), lat, lon, contorno, vizinhos(tel, alt) → obstáculos}.
   */
  G.escolher = function (o) {
    lerConta();
    const calmo = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, solo = !!o.tel && o.tel.tipo === 'solo';
    const de = o.sat || o.ponto, origem = o.sat ? 'satelite' : o.ponto.origem;
    let w = 0, alt = 0, dp = 1, v = Object.assign({ k: 3 }, G.mundo(de.lat, de.lon)), esc = G.escala(de.lat), fechado = false, aberto = false, sujo = false, anda = 0, teclado = false;
    let casa = null, qual = 'toda', vira = false, solto = null, marca = !o.sat && !VISTA[origem] ? G.mundo(de.lat, de.lon) : null;
    let casas = [], coberta = null, sobre = null, ondeSobre = null, estado = 'buscando', mexeu = false, ve = false, versao = 0, mosaico = null, erro = '', recusada = false;

    /* peças */
    const bt = function (r, f, cls) { return h('button.btn' + (cls || ''), { type: 'button', onclick: f }, r); };
    const foto = h('canvas', { tabindex: 0, role: 'application', 'aria-label': 'Foto de satélite com o contorno das casas. Toque numa casa para pegar as medidas. No teclado, use as setas, mais e menos, e Enter para escolher.' });
    const ficha = h('section.t3d-sat-ficha', { 'aria-live': 'polite' }), credito = h('small'), titulo = h('b', solo ? 'Toque no terreno' : 'Toque na casa');
    const txt = h('input', { type: 'text', inputmode: 'text', enterkeyhint: 'go', autocomplete: 'off', placeholder: 'Link do Google Maps ou coordenada', 'aria-label': 'Ir para: link do Google Maps ou latitude e longitude' });
    const bGps = h('button.gps', { type: 'button', 'aria-label': 'Ir para onde estou, pelo GPS', title: 'Onde estou (GPS)', onclick: gps });
    bGps.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';
    const fontes = h('button.fontes', { type: 'button', 'aria-expanded': 'false', onclick: function () { fontes.setAttribute('aria-expanded', String(fontes.classList.toggle('aberto'))); } }, credito);
    const dlg = h('dialog.t3d-sat', { 'aria-label': 'Escolher a casa na foto de satélite' },
      h('header', titulo, h('form', { onsubmit: function (e) { e.preventDefault(); procurar(); } }, txt, h('button.ir', { type: 'submit' }, 'Ir'), bGps),
        h('button.sair', { type: 'button', 'aria-label': 'Fechar', onclick: function () { fechar(); } }, '✕')),
      h('div.t3d-sat-foto', foto, h('div.zoom', h('button', { type: 'button', 'aria-label': 'Aproximar', onclick: function () { zoom(1.6); } }, '+'), h('button', { type: 'button', 'aria-label': 'Afastar', onclick: function () { zoom(1 / 1.6); } }, '−')), fontes), ficha);
    const ctx = foto.getContext('2d'), base = tela(1, 1), bx = base.getContext('2d');

    /* da vista para a tela (pixels do mundo → pontos da tela) e a volta */
    const X = function (x) { return (x - v.x) * esc.x * v.k + w / 2; }, Y = function (y) { return (y - v.y) * esc.y * v.k + alt / 2; };
    const MX = function (px) { return v.x + (px - w / 2) / (esc.x * v.k); }, MY = function (py) { return v.y + (py - alt / 2) / (esc.y * v.k); };
    const cabe = function () { v.k = lim(v.k, 0.12, 26); v.x = lim(v.x, 0, MUNDO); v.y = lim(v.y, 0.1 * MUNDO, 0.9 * MUNDO); esc = G.escala(G.globo(v.x, v.y).lat); };
    const pedir = function () { if (!sujo && !fechado) { sujo = true; requestAnimationFrame(desenha); } };
    const chegou = function () { versao++; pedir(); };
    ouvintes.add(chegou);

    /* ---------------- a foto */

    /** Junta em base os blocos que cobrem a vista. Enquanto um não chega (ou não existe), vale o que houver de outro zoom. */
    function montar() {
      const L = Math.log2(v.k * dp * esc.x * Math.pow(2, FINO)), z = lim(Math.floor(L + 0.35), 12, sobre ? sobre.ate : COMUM), s = lado(z);
      const a = Math.floor(MX(0) / s), b = Math.floor(MX(w) / s), c = Math.floor(MY(0) / s), d = Math.floor(MY(alt) / s), nova = [z, a, b, c, d, versao].join();
      if (mosaico && mosaico.nova === nova) return mosaico;
      base.width = (b - a + 1) * 256; base.height = (d - c + 1) * 256;
      let tem = 0, mal = 0, n = 0;
      for (let x = a; x <= b; x++) for (let y = c; y <= d; y++) {
        const t = bloco('foto', z, x, y), px = (x - a) * 256, py = (y - c) * 256;
        n++;
        if (t.tela) { bx.drawImage(t.tela, px, py); tem++; continue; }
        if (t.erro && z > COMUM) bloco('foto', z - 1, x >> 1, y >> 1);
        let achou = false;
        for (let i = 1; i <= 6 && z - i >= 10 && !achou; i++) {
          const p = guarda.get(chaveDe('foto', z - i, x >> i, y >> i)), f = 256 >> i;
          if (p && p.tela) { bx.drawImage(p.tela, (x - ((x >> i) << i)) * f, (y - ((y >> i) << i)) * f, f, f, px, py, 256, 256); achou = true; }
        }
        for (let i = 0; i < 4; i++) {
          const p = guarda.get(chaveDe('foto', z + 1, x * 2 + i % 2, y * 2 + (i >> 1)));
          if (p && p.tela) { bx.drawImage(p.tela, px + i % 2 * 128, py + (i >> 1) * 128, 128, 128); achou = true; }
        }
        if (achou) tem++; else if (t.erro) mal++;
      }
      mosaico = { nova: nova, z: z, x0: a * s, y0: c * s, f: s / 256 };
      const novo = tem ? 'pronta' : mal === n ? 'falhou' : 'buscando';
      if (novo !== estado) {
        estado = novo; mostrar();
        if (novo === 'falhou' && conta) App.Mapas.testarEsri(conta).then(function (t) { if (!fechado && t.recusada) { recusada = true; mostrar(); } });
      }
      return mosaico;
    }
    function pintarFoto() {
      const m = montar(), a = lim((MX(0) - m.x0) / m.f - 3, 0, base.width), b = lim((MY(0) - m.y0) / m.f - 3, 0, base.height), c = lim((MX(w) - m.x0) / m.f + 3, 0, base.width), d = lim((MY(alt) - m.y0) / m.f + 3, 0, base.height);
      if (c - a < 1 || d - b < 1) return;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(base, a, b, c - a, d - b, X(m.x0 + a * m.f), Y(m.y0 + b * m.f), (c - a) * m.f * esc.x * v.k, (d - b) * m.f * esc.y * v.k);
    }
    /** Nomes das ruas e números, perto do tamanho original (de muito perto, somem). Pela conta, os blocos têm o dobro de pixels: valem os do nível de baixo. */
    function ruas() {
      const L = Math.log2(v.k * esc.x * Math.pow(2, FINO)), q = conta ? 1 : 0, z = lim(Math.round(L), 13, 19) - q, s = lado(z);
      if (L - z - q > 1.1) return;
      for (let x = Math.floor(MX(0) / s); x * s < MX(w); x++) for (let y = Math.floor(MY(0) / s); y * s < MY(alt); y++) {
        const t = bloco('ruas', z, x, y);
        if (t.tela) ctx.drawImage(t.tela, X(x * s), Y(y * s), s * esc.x * v.k, s * esc.y * v.k);
      }
    }

    /* ---------------- os contornos e a casa */

    const ret = function () { return casa ? casa.c[qual] || casa.c.toda : null; };
    function caminho(P, d) { ctx.beginPath(); P.forEach(function (p, i) { ctx[i ? 'lineTo' : 'moveTo'](X(p[0] + d.x), Y(p[1] + d.y)); }); ctx.closePath(); }
    const fonte = function (px, peso) { return (peso || 700) + ' ' + px + 'px ' + getComputedStyle(dlg).fontFamily; };
    const faixa = function (x, y, l, a, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, l, a, r); else ctx.rect(x, y, l, a); ctx.fill(); };
    function placa(t, x, y) {
      ctx.font = fonte(14); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const l = ctx.measureText(t).width / 2 + 8;
      ctx.fillStyle = 'rgba(15,31,77,.92)'; faixa(x - l, y - 13, 2 * l, 26, 8);
      ctx.fillStyle = '#fff'; ctx.fillText(t, x, y + 0.5);
    }
    function desenha() {
      sujo = false;
      if (fechado || !w) return;
      if (ve !== v.k >= CASAS) { ve = !ve; if (!casa && !solto) mostrar(); }
      ctx.setTransform(dp, 0, 0, dp, 0, 0);
      ctx.fillStyle = '#2b3327'; ctx.fillRect(0, 0, w, alt);
      pintarFoto(); ruas();
      if (casa) { ctx.fillStyle = 'rgba(10,18,45,.34)'; ctx.fillRect(0, 0, w, alt); }
      const grosso = lim(v.k / 4, 1.1, 2.2), nx = 1 / (esc.x * v.k), ny = 1 / (esc.y * v.k);
      ctx.lineJoin = 'round';
      if (v.k >= CASAS && !solo) casas.forEach(function (c) {
        if ((casa && casa.de === c) || Math.abs(c.x - v.x) > (w / 2 + 30) * nx + c.r || Math.abs(c.y - v.y) > (alt / 2 + 30) * ny + c.r) return;
        const d = desvio(c.x, c.y);
        if (!d) return;
        caminho(c.P, d);
        ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = grosso + 2; ctx.stroke();
        ctx.strokeStyle = casa ? 'rgba(255,221,64,.55)' : AMARELO; ctx.lineWidth = grosso; ctx.stroke();
      });
      const r = ret();
      if (r) aCasa(r);
      const p = solto || marca;
      if (p) {
        const x = X(p.x), y = Y(p.y);
        ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = OURO; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
      }
      if (teclado) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(w / 2 - 12, alt / 2); ctx.lineTo(w / 2 + 12, alt / 2); ctx.moveTo(w / 2, alt / 2 - 12); ctx.lineTo(w / 2, alt / 2 + 12); ctx.stroke(); }
      // norte e escala
      const passo = [2, 5, 10, 20, 50, 100, 200, 500].find(function (m) { return m * v.k >= 52; }) || 1000, l = passo * v.k;
      ctx.fillStyle = 'rgba(15,31,77,.82)'; faixa(10, 10, Math.max(l, 44) + 44, 34, 10);
      ctx.fillStyle = OURO; ctx.beginPath(); ctx.moveTo(26, 15); ctx.lineTo(32, 27); ctx.lineTo(26, 24); ctx.lineTo(20, 27); ctx.fill();
      ctx.font = fonte(11); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff'; ctx.fillText('N', 26, 39);
      ctx.fillRect(42, 32, l, 3); ctx.font = fonte(13, 600); ctx.textAlign = 'left'; ctx.fillText(U.fmt(passo, 0) + ' m', 42, 26);
      const c = G.credito({ data: sobre && mosaico ? sobre.data(mosaico.z) : '', ruas: true, contornos: !!coberta });
      if (credito.textContent !== c) { credito.textContent = c; medirFontes(); }
      buscarEmVolta();
    }
    /** A foto acesa dentro da casa, o contorno dela e o retângulo do telhado, com a cumeeira, a água principal e as medidas. */
    function aCasa(r) {
      const L = casa.plano, d = desvio(casa.de.x, casa.de.y) || { x: 0, y: 0 }, t = G.telhado(r, vira, casa.lat), c = Math.cos(r.ang), s = Math.sin(r.ang);
      const T = function (q) { return [X(L.X(q[0]) + d.x), Y(L.Y(q[1]) + d.y)]; };                  // metros da casa → tela
      const p = function (i, j) { return [r.x + i * r.a / 2 * c - j * r.b / 2 * s, r.y + i * r.a / 2 * s + j * r.b / 2 * c]; };
      const linha = function (l) { ctx.beginPath(); l.forEach(function (q, i) { const z = T(q); ctx[i ? 'lineTo' : 'moveTo'](z[0], z[1]); }); };
      ctx.save(); caminho(casa.de.P, d); ctx.clip(); pintarFoto(); ctx.restore();
      caminho(casa.de.P, d); ctx.strokeStyle = AMARELO; ctx.lineWidth = 2; ctx.stroke();
      linha([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]); ctx.closePath(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.setLineDash([8, 6]); linha(vira ? [p(0, -1), p(0, 1)] : [p(-1, 0), p(1, 0)]); ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
      const q = t.larg / 2 * 0.72, A = T([r.x, r.y]), B = T([r.x + Math.sin(t.az * RAD) * q, r.y + Math.cos(t.az * RAD) * q]), f = Math.atan2(B[1] - A[1], B[0] - A[0]);
      ctx.strokeStyle = ctx.fillStyle = OURO; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(B[0] + 13 * Math.cos(f), B[1] + 13 * Math.sin(f)); ctx.lineTo(B[0] + 10 * Math.cos(f + 2.2), B[1] + 10 * Math.sin(f + 2.2)); ctx.lineTo(B[0] + 10 * Math.cos(f - 2.2), B[1] + 10 * Math.sin(f - 2.2)); ctx.fill();
      // medidas ao lado de cada lado, do lado de fora e sempre para baixo ou para a direita
      const fora = function (i, j) { const m = p(i, j), k = Math.hypot(m[0] - r.x, m[1] - r.y) || 1, n = [(m[0] - r.x) / k, (r.y - m[1]) / k], e = Math.abs(n[0]) * 32 + Math.abs(n[1]) * 13 + 9, z = T(m); return [z[0] + n[0] * e, z[1] + n[1] * e]; };
      const a = [fora(0, -1), fora(0, 1)].sort(function (i, j) { return j[1] - i[1]; })[0], b = [fora(-1, 0), fora(1, 0)].sort(function (i, j) { return j[0] - i[0]; })[0];
      placa(m1(d1(r.a)), a[0], a[1]); placa(m1(d1(r.b)), b[0], b[1]);
    }

    /* ---------------- o que a vista precisa: contornos, encaixe e data da foto */

    let espera = 0, pedida = '';
    function buscarEmVolta() {
      if (!espera) espera = setTimeout(function () { espera = 0; if (!fechado) emVolta(); }, 160);
    }
    async function emVolta() {
      const m = 120 / esc.x, r = [MX(0) - m, MY(0) - m, MX(w) + m, MY(alt) + m], k = v.k < CASAS ? 'longe' : r.map(function (x) { return Math.round(x / 1500); }).join();
      if (!ondeSobre || Math.hypot(ondeSobre.x - v.x, ondeSobre.y - v.y) * esc.x > 700) {
        const c = G.globo(v.x, v.y);
        ondeSobre = { x: v.x, y: v.y };
        G.sobre(c.lat, c.lon).then(function (s) { if (!fechado) { sobre = s; chegou(); } });
      }
      if (k === pedida) return;
      pedida = k;
      try {
        const q = k === 'longe' ? await G.contornos(v.x, v.y, v.x, v.y) : await G.contornos.apply(null, r);
        if (fechado || k !== pedida) return;
        const mudou = coberta !== q.coberta;
        if (k !== 'longe') casas = q.casas;
        coberta = q.coberta;
        const s = QUADRA / 2, l = [];
        if (k !== 'longe' && casas.length) for (let x = r[0]; x < r[2] + s; x += s) for (let y = r[1]; y < r[3] + s; y += s) l.push(encaixeEm(Math.min(x, r[2]), Math.min(y, r[3])).pronta);
        if (mudou && !casa && !solto) mostrar();
        await Promise.all(l);
        if (fechado || k !== pedida) return;
        if (inicio && k !== 'longe' && inicio.x > r[0] && inicio.x < r[2] && inicio.y > r[1] && inicio.y < r[3]) { const f = inicio.f; inicio = null; f(); }
        pedir();
      } catch (e) { console.warn('contornos:', e && e.message); if (k === pedida) pedida = ''; coberta = coberta || false; mostrar(); }
    }

    /* ---------------- movimento */

    /** Leva a vista ao ponto e à aproximação pedidos, com movimento curto; para longe, vai direto. */
    function irPara(x, y, k) {
      const d = Object.assign({}, v), t0 = agora(), eu = ++anda;
      if (calmo || Math.hypot(x - v.x, y - v.y) * esc.x > 1500) { v = { x: x, y: y, k: k }; cabe(); pedir(); return; }
      const passo = function (t) {
        if (eu !== anda || fechado) return;
        const p = lim((t - t0) / 260, 0, 1), e = 1 - Math.pow(1 - p, 3);
        v = { k: d.k * Math.pow(k / d.k, e), x: d.x + (x - d.x) * e, y: d.y + (y - d.y) * e }; cabe(); desenha();
        if (p < 1) requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    }
    function zoom(f, x, y) {
      anda++;
      const px = x == null ? w / 2 : x, py = y == null ? alt / 2 : y, a = MX(px), b = MY(py);
      v.k = lim(v.k * f, 0.12, 26); v.x = a - (px - w / 2) / (esc.x * v.k); v.y = b - (py - alt / 2) / (esc.y * v.k); cabe(); pedir();
    }
    const larga = function (m) { return Math.min(w / m, alt / (m * 0.72), 7); };         // aproximação em que cabem m metros de largura

    /** O contorno sob o ponto (pixels do mundo, na foto) ou, até perto pontos da tela, o mais próximo. */
    function contornoEm(x, y, perto) {
      let m = null;
      casas.forEach(function (c) {
        if (Math.hypot(c.x - x, c.y - y) > c.r + 400) return;
        const d = desvio(c.x, c.y) || { x: 0, y: 0 };
        if (G.contem(c.P, x - d.x, y - d.y)) { const q = G.area(c.P); if (!m || m.longe || q < m.q) m = { c: c, q: q }; return; }
        if (m && !m.longe) return;
        const e = G.borda(c.P, x - d.x, y - d.y) * esc.x * v.k;
        if (e < (m ? m.longe : perto)) m = { c: c, longe: e };
      });
      return m && m.c;
    }
    function tocar(px, py) {
      const x = MX(px), y = MY(py);
      mexeu = true; erro = ''; marca = null;
      const c = solo || v.k < CASAS ? null : contornoEm(x, y, 12);
      if (c && escolheu(c)) return;
      if (v.k < CASAS) { mostrar(); irPara(x, y, larga(160)); return; }                     // de longe, o toque aproxima
      casa = null; solto = { x: x, y: y }; mostrar(); pedir();
    }
    function escolheu(c, tel) {
      const g = G.globo(c.x, c.y), L = G.plano(g.lat, g.lon), P = c.P.map(function (p) { return [L.x(p[0]), L.y(p[1])]; }), q = G.casa(P);
      if (!q || q.toda.b < 2) return false;
      casa = { de: c, P: P, c: q, plano: L, lat: g.lat, lon: g.lon }; solto = marca = null;
      const m = G.comoEsta(q, tel, g.lat); qual = m.qual; vira = m.vira;
      mostrar();
      requestAnimationFrame(function () {
        if (fechado) return;
        medir();
        const t = q.toda, d = desvio(c.x, c.y) || { x: 0, y: 0 };
        irPara(L.X(t.x) + d.x, L.Y(t.y) + d.y, lim(Math.min(w * 0.34, alt * 0.42) / t.a, 0.3, 10));
      });
      return true;
    }

    /* ---------------- procurar o lugar */

    function avisar(t) { erro = t; casa = solto = null; mostrar(); }
    /** Leva a foto a uma coordenada; com exato, já escolhe a casa que estiver ali. */
    function levar(c, exato) {
      const q = G.mundo(c.lat, c.lon);
      mexeu = true; erro = ''; casa = solto = null; marca = q; mostrar();
      irPara(q.x, q.y, larga(105));
      inicio = exato && !solo ? { x: q.x, y: q.y, f: function () {
        const m = casas.find(function (z) { return Math.abs(z.x - q.x) < z.r && Math.abs(z.y - q.y) < z.r && G.contem(z.P, q.x, q.y); });
        if (m && !casa && !solto) escolheu(m);
      } } : null;
      pedida = ''; pedir();
    }
    function procurar() {
      const t = txt.value.trim(), q = App.Coordenadas.lerLatLon(t);
      if (q) { txt.blur(); levar(q, true); return; }
      avisar(!t ? 'Cole o link do Google Maps ou digite a latitude e a longitude da casa.'
        : /goo\.gl|maps\.app/i.test(t) ? 'Este link curto não mostra a posição. No Google Maps, toque e segure na casa, copie os números que aparecem (latitude e longitude) e cole aqui.'
          : 'Não entendi essa localização. Cole o link do Google Maps ou digite a latitude e a longitude.');
    }
    async function gps() {
      bGps.disabled = true;
      try { const q = await App.Coordenadas.posicaoAtual(); if (!fechado) levar(q, false); } catch (e) { if (!fechado) avisar(e.message); }
      bGps.disabled = false;
    }

    /* ---------------- a ficha */

    function mostrar() {
      const r = ret(), l = [], chave = function (n, on, f) { return h('button', { type: 'button', 'aria-pressed': on == null ? null : String(on), onclick: f }, n); };
      const semFoto = estado === 'falhou' && h('p', { role: 'alert' }, h('b', 'A foto não abriu. '), recusada ? App.Mapas.RECUSADA : 'Confira a internet ou tente daqui a pouco.', casa || solto ? null : (recusada ? ' Enquanto isso' : ' Sem a foto') + ', digite o comprimento e a largura do telhado.');
      if (semFoto && !casa && !solto) {
        l.push(semFoto, h('div.acoes', bt('Tentar de novo', deNovo, '.primario'), bt('Digitar as medidas', function () { fechar(); })));
      } else if (r) {
        const t = G.telhado(r, vira, casa.lat), op = casa.c.maior;
        l.push(h('div.medidas', h('b', U.fmt(t.comp, 1) + ' × ' + U.fmt(t.larg, 1) + ' m'), h('span', 'Medida aproximada. A água principal olha para o ' + S.rumo(t.az) + ' (' + t.az + '°).')));
        l.push(h('div.t3d-opcoes', op ? [chave('Parte maior', qual === 'maior', function () { qual = 'maior'; mostrar(); pedir(); }), chave('Casa toda', qual === 'toda', function () { qual = 'toda'; mostrar(); pedir(); })] : null,
          chave('Girar a cumeeira', null, function () { vira = !vira; mostrar(); pedir(); })));
        l.push(h('p.ajuda', (op ? 'O telhado não é um retângulo só. ' : '') + 'A linha tracejada é a cumeeira. Se na casa ela corre para o outro lado, gire.'), bt('Usar esta casa', usar, '.primario'));
      } else if (solto) {
        l.push(solo ? h('p', 'O centro dos módulos fica neste ponto. Toque em outro lugar para mudar.')
          : h('p', h('b', coberta ? 'Aqui não há contorno. ' : 'Esta região não tem os contornos das casas. '), coberta ? 'Toque em outra casa, ou use este ponto e digite o comprimento e a largura.' : 'Use este ponto e digite o comprimento e a largura do telhado.'),
        bt('Usar este ponto', usar, '.primario'));
      } else if (erro) l.push(h('p', { role: 'alert' }, erro));
      else {
        const abriu = mexeu || estado === 'buscando' ? '' : { cidade: 'A foto abriu no centro de ' + (o.cidade || 'sua cidade') + '. ', estado: 'A foto abriu na capital do estado. ', cep: 'A foto abriu no CEP do cliente. ' }[origem] || '';
        l.push(h('p', estado === 'buscando' ? 'Buscando a foto…'
          : solo ? abriu + 'Arraste até o terreno e toque no centro de onde ficam os módulos.'
            : coberta === false ? abriu + 'Esta região não tem os contornos das casas: toque no meio do telhado para usar a foto e digite as medidas.'
              : abriu + (VISTA[origem] && !mexeu ? 'Cole em cima o link do Google Maps da casa, ou arraste até ela e toque.' : v.k < CASAS ? 'Aproxime até ver o contorno das casas.'
                : 'Arraste a foto até a casa e toque nela. O comprimento, a largura e a direção do telhado entram sozinhos.')));
      }
      if (semFoto && (casa || solto)) l.unshift(semFoto, bt('Tentar de novo', deNovo));
      ficha.replaceChildren.apply(ficha, l);
    }
    /** Pede de novo o que falhou, com a chave das Configurações relida. */
    function deNovo() {
      recusada = false; lerConta();
      Array.from(guarda).forEach(function (x) { if (x[1].erro) guarda.delete(x[0]); });
      pedida = ''; ondeSobre = null; estado = 'buscando'; mostrar(); chegou();
    }
    function usar() {
      const r = ret(), d = solto && (desvio(solto.x, solto.y) || { x: 0, y: 0 });
      if (!r && !solto) return;
      const g = r ? G.globo(casa.plano.X(r.x), casa.plano.Y(r.y)) : G.globo(solto.x - d.x, solto.y - d.y), c = { lat: U.round(g.lat, 6), lon: U.round(g.lon, 6) };
      const L = G.plano(c.lat, c.lon), eu = casa && casa.de, q = G.mundo(c.lat, c.lon);
      const perto = casas.filter(function (z) { return z !== eu && Math.hypot(z.x - q.x, z.y - q.y) * esc.x < 170; }).map(function (z) { return z.P.map(function (p) { return [L.x(p[0]), L.y(p[1])]; }); });
      fechar();
      o.aoUsar(Object.assign(r ? G.telhado(r, vira, c.lat) : {}, c, { contorno: !!r, vizinhos: function (tel, a) { return G.vizinhos({ x: 0, y: 0 }, tel, perto, null, a); } }));
    }
    function fechar() {
      if (fechado) return;
      fechado = true; ouvintes.delete(chegou); clearTimeout(espera); ob.disconnect(); window.removeEventListener('hashchange', fechar);
      if (dlg.open) dlg.close();
      dlg.remove();
    }

    /* ---------------- toque: um dedo arrasta ou escolhe; dois aproximam */

    const dedos = new Map();
    let ini = null;
    const lugar = function (e) { const b = foto.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const mover = function (dx, dy) { v.x -= dx / (esc.x * v.k); v.y -= dy / (esc.y * v.k); cabe(); pedir(); };
    foto.addEventListener('pointerdown', function (e) {
      teclado = false; anda++; dedos.set(e.pointerId, lugar(e));
      try { foto.setPointerCapture(e.pointerId); } catch (x) { /* sem captura */ }
      ini = dedos.size === 1 ? { p: lugar(e), t: agora() } : null;
    });
    foto.addEventListener('pointermove', function (e) {
      const a = dedos.get(e.pointerId);
      if (!a) return;
      const p = lugar(e);
      if (dedos.size === 1) {
        if (ini && Math.hypot(p[0] - ini.p[0], p[1] - ini.p[1]) > 8) { ini = inicio = null; if (!mexeu) { mexeu = true; if (!casa && !solto && !erro) mostrar(); } }
        if (ini) return;
        mover(p[0] - a[0], p[1] - a[1]);
      } else {
        const q = Array.from(dedos).find(function (x) { return x[0] !== e.pointerId; })[1], d0 = Math.hypot(a[0] - q[0], a[1] - q[1]), d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        mover((p[0] - a[0]) / 2, (p[1] - a[1]) / 2);
        if (d0 > 5) zoom(d / d0, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
      dedos.set(e.pointerId, p);
    });
    const sai = function (e) { if (!dedos.delete(e.pointerId)) return; const i = ini; ini = null; if (i && e.type === 'pointerup' && agora() - i.t < 600) tocar(i.p[0], i.p[1]); };
    foto.addEventListener('pointerup', sai); foto.addEventListener('pointercancel', sai);
    foto.addEventListener('wheel', function (e) { e.preventDefault(); const p = lugar(e); zoom(Math.exp(-e.deltaY * 0.0016), p[0], p[1]); }, { passive: false });
    foto.addEventListener('keydown', function (e) {
      const m = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
      if (m) mover(m[0], m[1]); else if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4); else if (e.key === 'Enter' || e.key === ' ') tocar(w / 2, alt / 2); else return;
      e.preventDefault(); teclado = true; pedir();
    });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); fechar(); });
    dlg.addEventListener('close', fechar);
    window.addEventListener('hashchange', fechar);

    /** O que fazer quando os contornos em volta do ponto {x, y} chegarem. Na abertura: a casa do estudo volta escolhida, com a mesma parte e cumeeira. */
    let inicio = o.sat && !solo ? Object.assign(G.mundo(o.sat.lat, o.sat.lon), { f: function () {
      const q = G.mundo(o.sat.lat, o.sat.lon), m = o.sat.contorno && casas.filter(function (z) { return G.contem(z.P, q.x, q.y); }).sort(function (a, b) { return a.r - b.r; })[0];
      if (casa || solto || mexeu) return;
      if (!m || !escolheu(m, o.tel)) { const d = desvio(q.x, q.y) || { x: 0, y: 0 }; solto = { x: q.x + d.x, y: q.y + d.y }; mostrar(); }
    } }) : null;

    function medir() {
      const b = foto.parentElement.getBoundingClientRect();
      dp = Math.min(2, window.devicePixelRatio || 1);
      if (!b.width || !b.height || (b.width === w && b.height === alt)) return;
      w = b.width; alt = b.height; foto.width = Math.round(w * dp); foto.height = Math.round(alt * dp);
      if (!aberto) { aberto = true; v.k = larga(VISTA[origem] || 105); }
      cabe(); desenha(); medirFontes();
    }
    /** Os créditos cabem em duas linhas; se forem mais longos, o toque neles mostra tudo. */
    function medirFontes() { if (!fontes.classList.contains('aberto')) fontes.tabIndex = fontes.classList.toggle('longo', credito.scrollHeight > credito.clientHeight + 2) ? 0 : -1; }
    const ob = new ResizeObserver(medir);
    mostrar(); document.body.appendChild(dlg); dlg.showModal(); foto.focus({ preventScroll: true }); ob.observe(foto.parentElement); medir();
    return { fechar: fechar };
  };

  App.Satelite = G;
})(window.App);
