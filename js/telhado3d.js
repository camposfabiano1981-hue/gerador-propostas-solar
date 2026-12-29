/*
 * Desenho do telhado em 3D (App.Telhado3D): a casa, os módulos, os obstáculos, o sol e as sombras, com a biblioteca three.js (MIT)
 * carregada só quando precisa.
 *  - criar(o): a cena da tela Telhado 3D (gira, aproxima, escolhe e arrasta);
 *  - fotos(est, o): as imagens da página "As sombras no seu telhado" da proposta.
 * A geometria vem de App.Telhado.montar e a conta das sombras é a de App.Sombra: aqui só se desenha.
 * Eixos em metros: x = leste, y = altura, z = sul.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, S = App.Sombra, T = App.Telhado, RAD = Math.PI / 180;
  const X = {};

  /* ------------------------------------------------------------ biblioteca sob demanda */

  const BASE = 'https://cdn.jsdelivr.net/npm/three@0.147.0/';
  const LIBS = [
    [BASE + 'build/three.min.js', 'sha384-vV17nr/rMaJqmeZkFUzXLpHdQ+ME5QHKdydaqqN+3Ga39RJlNrTatJxHwGV4ml2C'],
    [BASE + 'examples/js/controls/OrbitControls.js', 'sha384-I0DMsfimAPIqWT8lF+oA997gRgdUi3jhidoTq3fN0zmn35smXZukD01FLnsPRU9i']
  ];
  function script(l) {
    return new Promise(function (res, rej) {
      const s = document.createElement('script');
      s.src = l[0]; s.integrity = l[1]; s.crossOrigin = 'anonymous'; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { s.remove(); rej(new Error('falha ao carregar ' + l[0])); };
      document.head.appendChild(s);
    });
  }
  let promessa = null;
  /** Carrega a biblioteca 3D (uma vez; depois fica guardada no aparelho). */
  X.carregar = function () {
    if (window.THREE && window.THREE.OrbitControls) return Promise.resolve(window.THREE);
    if (!promessa) {
      promessa = script(LIBS[0]).then(function () { return script(LIBS[1]); }).then(function () { return window.THREE; }).catch(function (e) {
        promessa = null;
        console.warn('biblioteca 3D:', e && e.message);
        throw new Error('Não foi possível carregar o desenho em 3D. Verifique a internet e tente de novo.');
      });
    }
    return promessa;
  };

  /* ------------------------------------------------------------ cores */

  const hex = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); };
  const lim = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  /** Escalas: luz perdida no módulo (claro → escuro) e sol que chega ao telhado (escuro → claro). */
  X.PERDA = ['#fff1d8', '#fcc06a', '#e8650f', '#7a2a0c'].map(hex);
  X.LUZ = ['#2d1b57', '#a5314f', '#ef8a1d', '#fff0a8'].map(hex);
  X.rampa = function (R, t) {
    t = lim(t, 0, 1) * (R.length - 1);
    const i = Math.min(R.length - 2, Math.floor(t));
    return R[i].map(function (x, k) { return Math.round(x + (R[i + 1][k] - x) * (t - i)); });
  };
  X.css = function (c) { return 'rgb(' + c.join() + ')'; };
  X.faixa = function (R) { return 'linear-gradient(90deg,' + R.map(X.css).join() + ')'; };
  const FONTE = '"Segoe UI",system-ui,Roboto,"DejaVu Sans",Arial,sans-serif';
  // céu: altura do sol, cor de cima e cor do horizonte
  const CEU = [[-6, '#18233f', '#3a4a72'], [1, '#6b82aa', '#f0b98a'], [10, '#88b2da', '#f4e4cb'], [28, '#8fc0e8', '#e4eff7'], [91, '#84b9e6', '#e4eff7']];

  function pano(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }

  /* ------------------------------------------------------------ coberturas: desenho, repetições por metro (u, v) e cor da borda */

  const COBERTURAS = {
    ceramica: { px: [200, 160], ku: 1, kv: 1.25, borda: 0x8d4a34, f: function (g, w, h) {       // 1,0 × 0,8 m: 5 canais × 2 fiadas
      for (let i = 0; i < 5; i++) {
        const q = g.createLinearGradient(i * 40, 0, i * 40 + 40, 0);
        q.addColorStop(0, '#8f4731'); q.addColorStop(0.35, '#d07a59'); q.addColorStop(0.6, '#bf6748'); q.addColorStop(1, '#8a432e');
        g.fillStyle = q; g.fillRect(i * 40, 0, 40, h);
      }
      [0, 80].forEach(function (y) { g.fillStyle = 'rgba(60,22,12,.42)'; g.fillRect(0, y, w, 5); g.fillStyle = 'rgba(255,214,190,.20)'; g.fillRect(0, y + 5, w, 4); });
    } },
    fibro: { px: [200, 256], ku: 1 / 0.885, kv: 1 / 1.7, borda: 0x8f9496, f: function (g, w, h) {   // 5 ondas de 177 mm × 1,70 m
      for (let i = 0; i < 5; i++) {
        const q = g.createLinearGradient(i * 40, 0, i * 40 + 40, 0);
        q.addColorStop(0, '#989da0'); q.addColorStop(0.4, '#cfd3d4'); q.addColorStop(0.62, '#c0c5c7'); q.addColorStop(1, '#949a9d');
        g.fillStyle = q; g.fillRect(i * 40, 0, 40, h);
      }
      g.fillStyle = 'rgba(60,66,70,.45)'; g.fillRect(0, 0, w, 4); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(0, 4, w, 3);
    } },
    metal: { px: [200, 100], ku: 1, kv: 1, borda: 0xa7b1ba, f: function (g, w, h) {
      g.fillStyle = '#c3ccd4'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) { g.fillStyle = '#98a4af'; g.fillRect(i * 50, 0, 5, h); g.fillStyle = '#e6ebef'; g.fillRect(i * 50 + 5, 0, 7, h); }
    } },
    shingle: { px: [240, 136], ku: 1, kv: 1 / 0.56, borda: 0x4b4f55, f: function (g, w, h) {      // 1,0 × 0,56 m: 4 fiadas
      const tons = ['#5a5f66', '#666b73', '#52575e', '#60656c', '#585d64', '#6a6f77'];
      for (let j = 0; j < 4; j++) for (let i = -1; i < 4; i++) {
        g.fillStyle = tons[(i + 1 + j * 3) % 6]; g.fillRect(i * 80 + (j % 2) * 40, j * 34, 79, 33);
        g.fillStyle = 'rgba(20,22,26,.5)'; g.fillRect(i * 80 + (j % 2) * 40, j * 34, 79, 3);
      }
    } },
    laje: { px: [128, 128], ku: 0.5, kv: 0.5, borda: 0xe7dfd0, f: function (g, w, h, rnd) {
      g.fillStyle = '#c9c7c1'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,255,255' : '90,86,78') + ',.10)'; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
    } }
  };

  /* ------------------------------------------------------------ a cena */

  /**
   * Cria a cena. o: {tela (canvas), palco (elemento que dá o tamanho; sem ele, a cena só tira fotos), aoMover() a cada quadro}.
   * Falha (exceção) quando o aparelho não tem WebGL.
   */
  X.criar = function (o) {
    const THREE = window.THREE, tela = o.tela, palco = o.palco || null;
    const r = new THREE.WebGLRenderer({ canvas: tela, antialias: true, alpha: true });
    r.setPixelRatio(palco ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const cena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1.6, 0.5, 200);
    const amb = new THREE.HemisphereLight(0xe4eeff, 0xcbbd9f, 0.62), luz = new THREE.DirectionalLight(0xfff3dc, 0.62);
    luz.castShadow = true; luz.shadow.mapSize.set(2048, 2048); luz.shadow.normalBias = 0.04;
    cena.add(amb, luz, luz.target);
    const g = {};
    ['lote', 'foto', 'casa', 'mods', 'vagas', 'mapa', 'obst', 'arcos', 'dia', 'sol'].forEach(function (k) { g[k] = new THREE.Group(); cena.add(g[k]); });
    const anis = Math.min(8, r.capabilities.getMaxAnisotropy()), letras = {}, cobre = {};
    let C = null, ids = [], mods = [], obs = [], medida = null, chaoDe = '', arcoDe = '', arcoFixo = '', pintado = '', alturaTela = 600, coberto = 0, vivo = true, sujo = false, visto = false, morta = false;

    // foto de satélite no lugar do terreno desenhado (App.Satelite.chao): a mesma imagem cobre o chão e o telhado dos vizinhos
    let fundo = null, fundoDe = '', fundoMapa = null, fundoR = 0;
    let semente = 7;
    const rnd = function () { return (semente = (semente * 16807) % 2147483647) / 2147483647; };
    const textura = function (c, rep) { const x = new THREE.CanvasTexture(c); if (rep) x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = anis; return x; };
    const cobertura = function (k) {
      const q = COBERTURAS[k];
      if (!cobre[k]) cobre[k] = textura(pano(q.px[0], q.px[1], function (c, w, h) { q.f(c, w, h, rnd); }), true);
      return { map: cobre[k], ku: q.ku, kv: q.kv, borda: q.borda };
    };
    const janela = textura(pano(120, 120, function (c, w, h) {
      c.fillStyle = '#d9d2c4'; c.fillRect(0, 0, w, h); c.fillStyle = '#c6bdab'; c.fillRect(0, h - 5, w, 5); c.fillStyle = '#fbf8f1'; c.fillRect(28, 30, 64, 56);
      c.fillStyle = '#5d7c99'; c.fillRect(33, 35, 25, 46); c.fillRect(62, 35, 25, 46); c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(33, 35, 25, 14); c.fillRect(62, 35, 25, 14);
    }), true);

    const cor = function (c, x) { return new THREE.MeshLambertMaterial(Object.assign({ color: c }, x)); };
    function limpar(q) {
      while (q.children.length) {
        const f = q.children[0]; q.remove(f);
        f.traverse(function (x) {
          if (x.geometry && !x.isSprite && !x.geometry.userData.fixa) x.geometry.dispose();
          if (x.isInstancedMesh) x.dispose();
          [].concat(x.material || []).forEach(function (m) { [m.map, m.alphaMap].forEach(function (t) { if (t && t.userData && t.userData.solta) t.dispose(); }); m.dispose(); });
        });
      }
    }
    function malha(P, UV, grupos) {
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      if (UV) q.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      (grupos || []).forEach(function (x, i) { q.addGroup(x[0], x[1], i); });
      q.computeVertexNormals();
      return q;
    }
    function bloco(onde, w, h, d, x, y, z, c, sombra) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cor(c));
      m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = sombra !== false; onde.add(m);
      return m;
    }

    /* ---------------- tamanhos: terreno, alcance das sombras e câmera acompanham a casa e os obstáculos */

    function medir() {
      const t = C.T, hu = (t.tipo === 'quatro' ? Math.max(t.comp, t.larg) : t.comp) / 2, hv = t.larg / 2;
      const topo = C.ag.reduce(function (a, q) { return Math.max(a, q.o[1]); }, 0) + (C.fil ? 1 : 0);
      let longe = 0, alc = 0;
      obs.forEach(function (q) {
        const d = Math.hypot(q.u, q.v) + (q.tipo === 'predio' ? Math.hypot(q.larg, q.prof) : q.copa || q.diam || q.lado || 1) / 2;
        longe = Math.max(longe, d); alc = Math.max(alc, Math.hypot(d, q.alt + (q.base || 0) + (T.noTelhado(q.tipo) ? topo : 0)));
      });
      const raio = Math.hypot(hu, hv, topo), lu = Math.max(9, hu + 2), lt = Math.max(9, hv + 3.4), lf = Math.max(10.8, hv + 5.2);
      medida = { hu: hu, hv: hv, topo: topo, raio: raio, lu: lu, lt: lt, lf: lf, k: Math.max(1, (lf + 15) / 30, (lu + 14) / 30, (longe + 8) / 30), kr: Math.max(1, raio / 10.3) };
      const A = Math.max(24, raio + 8, Math.min(longe + 3, raio + 45)), L = Math.max(70, alc + 15, raio + 25), s = luz.shadow.camera;
      medida.luz = L;
      if (s.right !== A || s.far !== L + A * 1.6 + 20) {
        Object.assign(s, { left: -A, right: A, top: A, bottom: -A, near: 2, far: L + A * 1.6 + 20 }); s.updateProjectionMatrix();
        luz.shadow.bias = -0.05 / s.far;
      }
      cam.near = 0.5 * Math.min(4, medida.k); cam.far = Math.max(200, 330 * medida.k); cam.updateProjectionMatrix();
    }

    /** O chão: lote com calçada e rua à frente da casa; no solo, só o campo. Com os vizinhos do satélite, sem o lote de desenho (não é o deles). */
    function chao() {
      const m = medida, solo = C.T.tipo === 'solo', real = obs.some(function (x) { return x.sat; }), a = [solo, real, m.k, m.lu, m.lt, m.lf, m.hu, m.hv].map(function (x) { return +(+x).toFixed(2); }).join();
      g.lote.rotation.y = -C.T.az * RAD; g.lote.visible = !fundo; g.foto.visible = !!fundo;
      if (fundo) {
        const L = Math.ceil(56 * m.k / 6) * 6, b = fundo.chave + '|' + L;
        if (b === fundoDe) return;
        fundoDe = b; fundoR = L; limpar(g.foto); if (fundoMapa) fundoMapa.dispose();
        fundoMapa = textura(pano(1536, 1536, function (q, W) { fundo.pinta(q, W, L); }));
        const fim = textura(pano(128, 128, function (q) { const d = q.createRadialGradient(64, 64, 42, 64, 64, 63); d.addColorStop(0, '#fff'); d.addColorStop(1, '#000'); q.fillStyle = d; q.fillRect(0, 0, 128, 128); })); fim.userData.solta = true;
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2 * L, 2 * L).rotateX(-Math.PI / 2), cor(0xffffff, { map: fundoMapa, alphaMap: fim, transparent: true, emissive: 0x3a3a3a, emissiveMap: fundoMapa }));
        p.receiveShadow = true; g.foto.add(p);
        return;
      }
      if (a === chaoDe) return;
      chaoDe = a; limpar(g.lote); semente = 7;
      const R = 38 * m.k, c = pano(1216, 1216, function (q, W, H) {
        const k = W / (2 * R), PX = function (u) { return (u + R) * k; }, PY = function (v) { return (R - v) * k; };
        const ret = function (u0, v0, u1, v1, f) { q.fillStyle = f; q.fillRect(PX(u0), PY(v1), (u1 - u0) * k, (v1 - v0) * k); };
        ret(-R, -R, R, R, '#aebf8d');
        for (let i = 0; i < 5000; i++) { q.fillStyle = rnd() > 0.5 ? 'rgba(255,255,230,.12)' : 'rgba(70,95,45,.12)'; q.fillRect(rnd() * W, rnd() * H, 5, 5); }
        if (solo || real) ret(-m.hu - 0.6, -m.hv - 0.6, m.hu + 0.6, m.hv + 0.6, solo ? '#cfc7b4' : '#d9d4c8');
        else {
          const f = m.lf;
          ret(-m.lu, -m.lt, m.lu, f, '#c0cf9f'); ret(-m.hu - 0.4, -m.hv - 1, m.hu + 0.4, m.hv + 1, '#d9d4c8');
          ret(-R, f, R, f + 2.4, '#d6d1c6'); ret(-R, f + 2.4, R, f + 2.7, '#b6b1a6'); ret(-R, f + 2.7, R, f + 10.2, '#8d929a'); ret(-R, f + 10.2, R, f + 10.5, '#b6b1a6'); ret(-R, f + 10.5, R, f + 12.6, '#d6d1c6');
          ret(-m.lu + 2.6, m.hv + 0.8, -m.lu + 6.6, f + 2.7, '#d9d4c8'); ret(-0.2, m.hv + 0.8, 1.2, f, '#d9d4c8');
          q.strokeStyle = 'rgba(120,112,98,.35)'; q.lineWidth = 1.5;
          for (let u = -R; u < R; u += 1.6) { q.beginPath(); q.moveTo(PX(u), PY(f)); q.lineTo(PX(u), PY(f + 2.4)); q.stroke(); }
          for (let u = -R + 1; u < R; u += 4) ret(u, f + 6.35, u + 2, f + 6.55, '#f3efe2');
        }
        q.globalCompositeOperation = 'destination-in';
        const d = q.createRadialGradient(W / 2, H / 2, W * 0.303, W / 2, H / 2, W * 0.487);
        d.addColorStop(0, '#000'); d.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = d; q.fillRect(0, 0, W, H);
      });
      const t = textura(c); t.userData.solta = true;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2 * R, 2 * R).rotateX(-Math.PI / 2), cor(0xffffff, { map: t, transparent: true }));
      p.receiveShadow = true; g.lote.add(p);
      // muros do lote: abaixo do telhado, não fazem sombra nos módulos
      if (solo || real || C.T.beiral < 2.3) return;
      const mv = (m.lf - m.lt) / 2, cv = m.lf + m.lt;
      [-1, 1].forEach(function (s) { bloco(g.lote, 0.15, 1.9, cv, s * m.lu, 0.95, -mv, 0xe9e1d2); });
      bloco(g.lote, 2 * m.lu, 1.9, 0.15, 0, 0.95, m.lt, 0xe9e1d2);
    }

    /** Uma água com espessura; o desenho da cobertura só na face de cima. */
    function placa(A, esp, ku, kv) {
      const p = function (s, t, d) { return [0, 1, 2].map(function (k) { return A.o[k] + A.s[k] * s + A.t[k] * t - A.n[k] * d; }); };
      const q = [[-A.topo, 0], [A.topo, 0], [A.base, A.alt], [-A.base, A.alt]], c = q.map(function (x) { return p(x[0], x[1], 0); }), b = q.map(function (x) { return p(x[0], x[1], esp); });
      const uv = q.map(function (x) { return [x[0] * ku, -x[1] * kv]; }), P = [], V = [], z = [0, 0];
      const tri = function (x, y, w, i, j, k) { P.push.apply(P, x.concat(y, w)); V.push.apply(V, i.concat(j, k)); };
      tri(c[0], c[1], c[2], uv[0], uv[1], uv[2]); tri(c[0], c[2], c[3], uv[0], uv[2], uv[3]);
      tri(b[0], b[2], b[1], z, z, z); tri(b[0], b[3], b[2], z, z, z);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(c[i], b[i], b[j], z, z, z); tri(c[i], b[j], c[j], z, z, z); }
      return malha(P, V, [[0, 6], [6, P.length / 3 - 6]]);
    }

    function casa(cob, aberta) {
      const t = C.T, b = 0.55, H = t.beiral, tg = Math.tan(t.inc * RAD), hx = medida.hu - b, hz = medida.hv - b, laje = t.tipo === 'laje';
      limpar(g.casa);
      if (t.tipo === 'solo') return;
      const q = cobertura(laje ? 'laje' : cob), borda = cor(q.borda);
      C.ag.forEach(function (A) {
        const m = new THREE.Mesh(placa(A, laje ? 0.25 : 0.11, q.ku, q.kv), [cor(0xffffff, { map: q.map }), borda]);
        m.castShadow = m.receiveShadow = true; g.casa.add(m);
      });
      const w = new THREE.Group(); w.rotation.y = -t.az * RAD; g.casa.add(w);
      // altura da parede em cada ponto do fundo (z = −v)
      const y = function (z) {
        return t.tipo === 'duas' ? H + (t.larg / 2 - Math.abs(z)) * tg - 0.13 : t.tipo === 'uma' ? H + (z + t.larg / 2) * tg - 0.13 : t.tipo === 'quatro' ? H + b * tg - 0.13 : H - 0.2;
      };
      if (aberta) {                                           // carport: só os pilares
        const n = Math.max(2, Math.round(2 * hx / 5) + 1);
        for (let i = 0; i < n; i++) [-hz, hz].forEach(function (z) { const a = y(z); bloco(w, 0.16, a, 0.16, -hx + 2 * hx * i / (n - 1), a / 2, z, 0xa7b1ba); });
        return;
      }
      if (H > 0.4) {
        // paredes: o perfil (fundo × altura) esticado no comprimento da casa
        const f = new THREE.Shape();
        f.moveTo(hz, 0); f.lineTo(hz, y(-hz)); if (t.tipo === 'duas') f.lineTo(0, y(0)); f.lineTo(-hz, y(hz)); f.lineTo(-hz, 0);
        const par = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 2 * hx, bevelEnabled: false }).translate(0, 0, -hx).rotateY(Math.PI / 2), cor(0xf4ead8));
        par.castShadow = par.receiveShadow = true; w.add(par);
        bloco(w, 2 * hx + 0.04, 0.35, 2 * hz + 0.04, 0, 0.175, 0, 0xcdbb9d, false);
      }
      if (H >= 2.4) {
        const andares = Math.max(1, Math.floor((H - 0.2) / 2.8)), nu = lim(Math.round(2 * hx / 7), 2, 16), nv = lim(Math.round(2 * hz / 5), 2, 12);
        const reparte = function (n, l, k) { return Array.from({ length: n }, function (_, i) { return l * k * (2 * i / (n - 1) - 1); }); };
        for (let a = 0; a < andares; a++) [1, -1].forEach(function (s) {
          const alt = 1.65 + 2.8 * a;
          reparte(nu, hx, 0.64).forEach(function (u) { bloco(w, 1.7, 1.25, 0.1, u, alt, -s * hz, 0xffffff, false); bloco(w, 1.5, 1.05, 0.14, u, alt, -s * hz, 0x6f8ea8, false); });
          reparte(nv, hz, 0.45).forEach(function (v) { bloco(w, 0.1, 1.25, 1.7, s * hx, alt, -v, 0xffffff, false); bloco(w, 0.14, 1.05, 1.5, s * hx, alt, -v, 0x6f8ea8, false); });
        });
        bloco(w, 1, 2.15, 0.12, nu % 2 ? 2 : 0.5, 1.08, -hz, 0x7a4a2b, false);
      }
      if (laje && t.platibanda > 0) {
        const e = 0.15, Y = H + t.platibanda / 2;
        [-1, 1].forEach(function (s) { bloco(w, t.comp, t.platibanda, e, 0, Y, s * (t.larg / 2 - e / 2), 0xf4ead8); bloco(w, e, t.platibanda, t.larg, s * (t.comp / 2 - e / 2), Y, 0, 0xf4ead8); });
      }
    }

    /* ---------------- módulos: um desenho por módulo em uma textura só */

    let at = null;
    function atlas(n) {
      const q = n <= 40 ? { c: 8, l: 5 } : n <= 160 ? { c: 16, l: 10 } : { c: 32, l: 20 };
      if (!at) { const c = document.createElement('canvas'); c.width = 2048; c.height = 1280; at = { g: c.getContext('2d'), t: textura(c), c: 0 }; }
      if (at.c !== q.c) { at.c = q.c; at.p = 2048 / q.c; pintado = ''; }
    }
    /** Lugar do módulo k na textura: [x, y, largura, altura]. */
    function cela(k, p) {
      const L = at.p, d = p.w > p.h, a = L, b = Math.round(L * 0.477), w = d ? a : b, h = d ? b : a;
      return [(k % at.c) * L + (L - w) / 2, Math.floor(k / at.c) * L + (L - h) / 2, w, h];
    }
    function placas() {
      limpar(g.mods);
      const N = mods.length;
      if (!N) return;
      atlas(N);
      const P = [], V = [], q = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cor(0xd5dbe2), N), M = new THREE.Matrix4(), vet = function (a) { return new THREE.Vector3(a[0], a[1], a[2]); };
      mods.forEach(function (p, k) {
        const s = vet(p.s), n = vet(p.n), t = vet(p.t).negate();
        M.makeBasis(s.multiplyScalar(p.w), n.multiplyScalar(0.04), t.multiplyScalar(p.h)); M.setPosition(p.c[0], p.c[1], p.c[2]); q.setMatrixAt(k, M);
        const e = function (a, b) { return [0, 1, 2].map(function (i) { return p.c[i] + p.n[i] * 0.024 + p.s[i] * a * p.w / 2 + p.t[i] * b * p.h / 2; }); };
        const c = cela(k, p), uv = function (a, b) { return [(c[0] + a * c[2]) / 2048, 1 - (c[1] + b * c[3]) / 1280]; };
        const TL = e(1, -1), TR = e(-1, -1), BR = e(-1, 1), BL = e(1, 1);
        P.push.apply(P, TL.concat(BL, BR, TL, BR, TR)); V.push.apply(V, uv(0, 0).concat(uv(0, 1), uv(1, 1), uv(0, 0), uv(1, 1), uv(1, 0)));
      });
      q.castShadow = q.receiveShadow = true; g.mods.add(q);
      const geo = malha(P, V), a = new THREE.Mesh(geo, cor(0xffffff, { map: at.t })), b = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ map: at.t }));
      a.receiveShadow = true; a.name = 'vivo'; b.name = 'calor'; b.visible = false; g.mods.add(a, b);
      if (C.fil) {                                           // pernas dos suportes, na laje e no solo
        const L = [], y0 = C.ag[0].o[1];
        mods.forEach(function (p) {
          [-0.8, 0.8].forEach(function (s) { [-0.85, 0.85].forEach(function (t) {
            const e = [0, 1, 2].map(function (i) { return p.c[i] + p.s[i] * s * p.w / 2 + p.t[i] * t * p.h / 2; });
            L.push(e[0], e[1], e[2], e[0], y0, e[2]);
          }); });
        });
        g.mods.add(new THREE.LineSegments(malha(L), new THREE.LineBasicMaterial({ color: 0x5f6b78 })));
      }
    }
    /** Pinta os módulos: normais ou, com vals (fração perdida por módulo), na escala de perda. Devolve o topo da escala. */
    function pintar(vals) {
      if (!mods.length) return 0;
      const q = at.g, L = at.p, z = L / 256, calor = !!vals && vals.length === mods.length, topo = calor ? Math.max(0.10, Math.max.apply(null, vals)) : 0;
      const assina = calor ? '' : at.c + mods.map(function (p) { return p.w > p.h ? 'd' : 'p'; }).join('');
      if (calor || assina !== pintado) {
        q.clearRect(0, 0, 2048, 1280);
        mods.forEach(function (p, k) {
          const c = cela(k, p), x = c[0], y = c[1], w = c[2], h = c[3], d = w > h, nx = d ? 22 : 6, ny = d ? 6 : 22;
          if (calor) q.fillStyle = X.css(X.rampa(X.PERDA, vals[k] / topo));
          else { const f = q.createLinearGradient(x, y, x + w, y + h); f.addColorStop(0, '#3a63b4'); f.addColorStop(1, '#274a94'); q.fillStyle = f; }
          q.fillRect(x, y, w, h);
          if (L >= 128) {
            q.strokeStyle = calor ? 'rgba(60,25,5,.16)' : 'rgba(214,227,250,.42)'; q.lineWidth = Math.max(0.6, z); q.beginPath();
            for (let i = 1; i < nx; i++) { q.moveTo(x + w * i / nx, y); q.lineTo(x + w * i / nx, y + h); }
            for (let i = 1; i < ny; i++) { q.moveTo(x, y + h * i / ny); q.lineTo(x + w, y + h * i / ny); }
            q.stroke();
          }
          if (!calor) { q.fillStyle = 'rgba(224,234,252,.75)'; if (d) q.fillRect(x + w / 2 - 2 * z, y, 4 * z, h); else q.fillRect(x, y + h / 2 - 2 * z, w, 4 * z); }
          q.strokeStyle = '#e8edf3'; q.lineWidth = Math.max(2, 7 * z); q.strokeRect(x + 2 * z, y + 2 * z, w - 4 * z, h - 4 * z);
          if (calor) {
            q.fillStyle = vals[k] / topo > 0.62 ? '#fff' : '#3b1a08'; q.font = '700 ' + Math.round(54 * z) + 'px ' + FONTE; q.textAlign = 'center'; q.textBaseline = 'middle';
            q.fillText(U.fmt(100 * vals[k], 0) + '%', x + w / 2, y + h / 2);
          }
        });
        at.t.needsUpdate = true; pintado = calor ? '-' : assina;
      }
      g.mods.children.forEach(function (m) { if (m.name === 'vivo') m.visible = !calor; if (m.name === 'calor') m.visible = calor; });
      return topo;
    }

    /* ---------------- marcas sobre o telhado: posições livres, módulos em uso e o melhor lugar */

    const ponto = function (p, a, x, y) { return [0, 1, 2].map(function (i) { return p.c[i] + p.n[i] * a + p.s[i] * x + p.t[i] * y; }); };
    const quadro = function (P, p, a, x0, y0, x1, y1) { const A = ponto(p, a, x0, y0), B = ponto(p, a, x1, y0), D = ponto(p, a, x1, y1), F = ponto(p, a, x0, y1); P.push.apply(P, A.concat(B, D, A, D, F)); return [A, B, D, F]; };
    const cheio = function (P, p, a) { return quadro(P, p, a, -p.w * 0.485, -p.h * 0.485, p.w * 0.485, p.h * 0.485); };
    /** Moldura de um módulo: quatro faixas de largura e (m) na altura a sobre o plano. */
    const moldura = function (P, p, a, e) { const x = p.w * 0.49, y = p.h * 0.49; quadro(P, p, a, -x, -y, x, -y + e); quadro(P, p, a, -x, y - e, x, y); quadro(P, p, a, -x, -y, -x + e, y); quadro(P, p, a, x - e, -y, x, y); };
    function marcar(m) {
      limpar(g.vagas);
      const usa = new Set(ids), bom = new Set(m.lugar && m.melhor ? m.melhor : []), P = [], L = [], F = [], B = [], Bf = [];
      if (m.lugar || m.editando) C.pos.forEach(function (p) {
        const on = usa.has(p.i);
        if (bom.has(p.i)) { cheio(B, p, 0.08); moldura(Bf, p, 0.10, 0.09); }
        if (m.lugar && on) moldura(F, p, 0.12, 0.045);
        if (!m.editando) return;
        if (on) { if (!m.lugar) moldura(F, p, 0.09, 0.06); return; }
        const q = cheio(P, p, 0.09);
        for (let i = 0; i < 4; i++) L.push.apply(L, q[i].concat(q[(i + 1) % 4]));
      });
      const mat = function (c, op) { return new THREE.MeshBasicMaterial(Object.assign({ color: c, side: THREE.DoubleSide }, op ? { transparent: true, opacity: op, depthWrite: false } : {})); };
      if (P.length) g.vagas.add(new THREE.Mesh(malha(P), mat(0xffffff, 0.30)));
      if (L.length) g.vagas.add(new THREE.LineSegments(malha(L), new THREE.LineBasicMaterial({ color: 0xffffff })));
      if (B.length) g.vagas.add(new THREE.Mesh(malha(B), mat(0x2563eb, 0.20)), new THREE.Mesh(malha(Bf), mat(0x2563eb)));
      if (F.length) g.vagas.add(new THREE.Mesh(malha(F), mat(m.lugar ? 0x0f1f4d : 0xf6a81c)));
    }

    /** O sol do ano no telhado inteiro (S.mapaTelhado), em cores. Devolve os extremos da escala, em kWh/m². */
    function mapa(l) {
      limpar(g.mapa);
      if (!l || l.length !== C.ag.length) return null;
      const todos = [];
      l.forEach(function (m) { m.v.forEach(function (x) { if (x >= 0) todos.push(x); }); });
      todos.sort(function (x, y) { return x - y; });
      if (!todos.length) return null;
      // a escala vai do sombreado (5% das células) ao mais claro; com sol quase igual em todo o telhado, fica clara
      const b = todos[todos.length - 1], a = Math.min(todos[Math.floor(todos.length * 0.05)], b * 0.8);
      C.ag.forEach(function (A, i) {
        const m = l[i], nx = m.nx, ny = m.ny, d = new Uint8Array(nx * ny * 4), M = Math.max(A.base, A.topo), V = Array.from(m.v);
        // fora da água (nos cantos dos triângulos) vale a célula mais próxima: a cor chega até a borda
        const linhas = [];
        for (let j = 0; j < ny; j++) {
          const q = V.slice(j * nx, j * nx + nx), p = q.findIndex(function (x) { return x >= 0; });
          if (p >= 0) for (let k = 0, u = q[p]; k < nx; k++) { if (q[k] >= 0) u = q[k]; q[k] = u; }
          linhas.push(p >= 0 ? q : null);
        }
        const boa = linhas.find(Boolean);
        for (let j = 0, u = boa; j < ny; j++) {
          u = linhas[j] || u;
          for (let k = 0; k < nx; k++) { const c = X.rampa(X.LUZ, ((u ? u[k] : b) - a) / (b - a || 1)), q = (j * nx + k) * 4; d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] = 255; }
        }
        const t = new THREE.DataTexture(d, nx, ny); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; t.userData.solta = true;
        const p = function (s, y) { return [0, 1, 2].map(function (k) { return A.o[k] + A.s[k] * s + A.t[k] * y + A.n[k] * 0.05; }); }, uv = function (s, y) { return [(s + M) / (2 * M), y]; };
        const c = [p(-A.topo, 0), p(A.topo, 0), p(A.base, A.alt), p(-A.base, A.alt)], w = [uv(-A.topo, 0), uv(A.topo, 0), uv(A.base, 1), uv(-A.base, 1)];
        g.mapa.add(new THREE.Mesh(malha(c[0].concat(c[1], c[2], c[0], c[2], c[3]), w[0].concat(w[1], w[2], w[0], w[2], w[3])), new THREE.MeshBasicMaterial({ map: t })));
      });
      return { min: a, max: b };
    }

    /* ---------------- obstáculos */

    function copa(rx, ry) {
      const q = new THREE.IcosahedronGeometry(1, 4), p = q.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.07 * Math.sin(7 * x + 3 * z) * Math.cos(6 * y - 2 * x) + 0.05 * Math.sin(13 * z + 5 * y);
        p.setXYZ(i, x * rx * k, y * ry * k, z * rx * k);
      }
      q.computeVertexNormals();
      return q;
    }
    function obstaculos(sel) {
      limpar(g.obst);
      obs.forEach(function (x) {
        const G = new THREE.Group(), t = S.noTerreno(C.T, x.u, x.v), y0 = S.alturaEm(C.T, C.ag, t.x, t.z);
        const add = function (geo, m, y) { const q = new THREE.Mesh(geo, m); q.position.y = y; q.castShadow = q.receiveShadow = true; G.add(q); };
        G.userData.id = x.id; G.position.set(t.x, 0, t.z); G.rotation.y = -C.T.az * RAD;
        let raio = 1, base = 0;
        if (x.tipo === 'arvore') {
          const q = x.copa / 2, ry = Math.min(x.alt * 0.42, q * 1.15);
          add(copa(q, ry), cor(0x5c9440, { flatShading: true }), x.alt - ry);
          add(new THREE.CylinderGeometry(0.13, 0.2, x.alt - ry, 10), cor(0x7b5a3c), (x.alt - ry) / 2); raio = q;
        } else if (x.tipo === 'caixa') {
          const q = x.diam / 2, y = y0 + x.base;
          add(new THREE.CylinderGeometry(q, q * 0.9, x.alt, 28), cor(0x2f86cf), y + x.alt / 2);
          add(new THREE.CylinderGeometry(q * 0.55, q * 1.06, 0.14, 28), cor(0x5aa6e4), y + x.alt + 0.05);
          if (x.base > 0.05) add(new THREE.BoxGeometry(x.diam * 0.72, x.base + 0.3, x.diam * 0.72), cor(0xeee3d0), y0 + x.base / 2 - 0.15);
          raio = q * 1.4; base = y0;
        } else if (x.tipo === 'chamine') {
          add(new THREE.BoxGeometry(x.lado, x.alt + 0.3, x.lado), cor(0xb2654b), y0 + x.alt / 2 - 0.15);
          add(new THREE.BoxGeometry(x.lado * 1.25, 0.1, x.lado * 1.25), cor(0xd8d2c6), y0 + x.alt); raio = x.lado; base = y0;
        } else if (x.tipo === 'poste') {
          add(new THREE.CylinderGeometry(0.11, 0.15, x.alt, 10), cor(0xb9b6ae), x.alt / 2); add(new THREE.BoxGeometry(1.9, 0.12, 0.12), cor(0x8d7a62), x.alt - 0.5); raio = 0.7;
        } else {
          const jan = function (n) {
            const q = janela.clone(); q.needsUpdate = true; q.repeat.set(Math.max(1, Math.round(n / 3)), Math.max(1, Math.round(x.alt / 3))); q.userData = { solta: true };
            return cor(0xffffff, { map: q });
          }, a = jan(x.larg), b = jan(x.prof), c = cor(0xbfb6a5);
          const q = (C.T.az + (x.giro || 0)) * RAD, ar = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(x.larg, x.alt, x.prof)), new THREE.LineBasicMaterial({ color: 0x3f4a5f }));
          add(new THREE.BoxGeometry(x.larg, x.alt, x.prof), [b, b, c, c, a, a], x.alt / 2); raio = Math.hypot(x.larg, x.prof) / 2;
          G.rotation.y = -q;
          ar.position.y = x.alt / 2; ar.visible = false; ar.raycast = function () {}; G.add(ar);
          G.userData.predio = { x: t.x, z: t.z, c: Math.cos(q), s: Math.sin(q), a: x.larg / 2, b: x.prof / 2, h: x.alt, mats: [a, b, c], arestas: ar, vidro: false };
          if (x.sat && fundo && fundoMapa) {                     // o telhado do vizinho é o da foto, na altura informada
            const P = [], V = [], topo = cor(0xffffff, { map: fundoMapa, emissive: 0x3a3a3a, emissiveMap: fundoMapa });
            [[-1, 1], [1, 1], [1, -1], [-1, 1], [1, -1], [-1, -1]].forEach(function (e) {
              const i = e[0] * x.larg / 2, j = e[1] * x.prof / 2, X0 = t.x + i * Math.cos(q) - j * Math.sin(q), Z0 = t.z + i * Math.sin(q) + j * Math.cos(q);
              P.push(i, 0, j); V.push((X0 + fundoR) / (2 * fundoR), (fundoR - Z0) / (2 * fundoR));
            });
            add(malha(P, V), topo, x.alt + 0.02); G.userData.predio.mats.push(topo);
          }
        }
        if (x.id === sel) {
          const q = new THREE.Mesh(new THREE.RingGeometry(raio + 0.25, raio + 0.6, 48).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0xf6a81c, transparent: true, opacity: 0.95, depthTest: !T.noTelhado(x.tipo), side: THREE.DoubleSide }));
          q.position.y = base ? base + 0.1 : 0.06; G.add(q);
        }
        g.obst.add(G);
      });
    }

    /** Prédio entre a câmera e o telhado (com tudo, também as paredes) fica de vidro, com as arestas: o telhado e a sombra continuam à vista. */
    function vidros(tudo) {
      const l = g.obst.children.filter(function (G) { return G.userData.predio; }), o = cam.position, P = [];
      if (!l.length) return;
      [-0.8, 0, 0.8].forEach(function (i) { [-0.8, 0, 0.8].forEach(function (j) { const t = S.noTerreno(C.T, i * medida.hu, j * medida.hv); P.push([t.x, S.alturaEm(C.T, C.ag, t.x, t.z), t.z]); }); });
      if (tudo) [-1, 1].forEach(function (i) { [-1, 0, 1].forEach(function (j) { const t = S.noTerreno(C.T, j * medida.hu, i * medida.hv); P.push([t.x, C.T.beiral, t.z], [t.x, C.T.beiral / 2, t.z]); }); });
      l.forEach(function (G) {
        const q = G.userData.predio, no = function (x, z) { return [(x - q.x) * q.c + (z - q.z) * q.s, (z - q.z) * q.c - (x - q.x) * q.s]; }, A = no(o.x, o.z);
        const tapa = q.h > C.T.beiral && P.some(function (p) {   // a linha da câmera ao ponto do telhado atravessa a caixa do prédio?
          const B = no(p[0], p[2]);
          let de = 0, ate = 1;
          return [[A[0], B[0], -q.a, q.a], [A[1], B[1], -q.b, q.b], [o.y, p[1], 0, q.h]].every(function (e) {
            const d = e[1] - e[0];
            if (Math.abs(d) < 1e-6) return e[0] > e[2] && e[0] < e[3];
            const m = (e[2] - e[0]) / d, n = (e[3] - e[0]) / d;
            de = Math.max(de, Math.min(m, n)); ate = Math.min(ate, Math.max(m, n));
            return de < ate;
          });
        });
        if (tapa === q.vidro) return;
        q.vidro = q.arestas.visible = tapa;
        q.mats.forEach(function (m) { m.transparent = tapa; m.opacity = tapa ? 0.3 : 1; m.depthWrite = !tapa; m.needsUpdate = true; });
      });
    }

    /* ---------------- o sol: luz, sombras, trajetos e a cor do céu */

    function letreiro(txt, c) {
      if (!letras[txt]) letras[txt] = new THREE.CanvasTexture(pano(192, 64, function (q) {
        q.font = '700 36px ' + FONTE; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineWidth = 7; q.strokeStyle = 'rgba(15,31,77,.8)'; q.lineJoin = 'round';
        q.strokeText(txt, 96, 33); q.fillStyle = c; q.fillText(txt, 96, 33);
      }));
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: letras[txt], depthWrite: false }));
      s.center.set(0.5, -0.15); s.userData.px = [78, 26];
      return s;
    }
    const TRECHOS = 60;
    let bola = null, tubo = null, disco = null;
    /** Trajetos do sol: o do dia (dourado, com as horas) e os de 21 de junho e 21 de dezembro (brancos). */
    function trajetos(loc, dia) {
      const kr = medida.kr, R = 23 * kr, onde = function (s) { return new THREE.Vector3(s.x * R, s.y * R, s.z * R); }, lugar = [loc.lat, loc.lon, loc.fuso, kr.toFixed(3)].join();
      const meio = Math.abs(dia - 172) <= 8 ? 172 : Math.abs(dia - 355) <= 8 ? 355 : 0;
      if (!bola) {
        bola = new THREE.SphereGeometry(1, 12, 8); tubo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
        bola.userData.fixa = tubo.userData.fixa = true;
      }
      const arco = function (q, n, c, px) {
        const h = S.nascerPor(loc, n), l = [], t = [], Y = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i <= TRECHOS; i++) l.push(onde(S.sol(loc, n, h.nascer + (h.por - h.nascer) * i / TRECHOS)));
        for (let i = 0; i < TRECHOS; i++) {
          const d = l[i + 1].clone().sub(l[i]), k = d.length();
          t.push({ p: l[i].clone().add(l[i + 1]).multiplyScalar(0.5), q: new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()), k: k * 1.03 });
        }
        const m = new THREE.InstancedMesh(tubo, new THREE.MeshBasicMaterial({ color: c }), TRECHOS);
        m.frustumCulled = false; m.userData = { trechos: t, px: px }; q.add(m);
        return h;
      };
      if (arcoFixo !== lugar + meio) {
        arcoFixo = lugar + meio; limpar(g.arcos);
        [[172, '21 jun'], [355, '21 dez']].forEach(function (x) {
          if (x[0] === meio) return;
          const q = arco(g.arcos, x[0], 0xffffff, 1.4), l = letreiro(x[1], '#fff');
          l.position.copy(onde(S.sol(loc, x[0], q.meio))); g.arcos.add(l);
        });
      }
      if (arcoDe === lugar + '|' + dia) return;
      arcoDe = lugar + '|' + dia; limpar(g.dia);
      const q = arco(g.dia, dia, 0xf6a81c, 2.6);
      for (let h = Math.ceil(q.nascer); h < q.por; h++) {
        const p = onde(S.sol(loc, dia, h)), b = new THREE.Mesh(bola, new THREE.MeshBasicMaterial({ color: 0xf6a81c }));
        b.userData.px = 3.6; b.position.copy(p); g.dia.add(b);
        if (h % 3 === 0) { const l = letreiro(h + 'h', '#FFE2A6'); l.position.copy(p); g.dia.add(l); }
      }
    }
    /** Trajetos, horas e sol com o mesmo tamanho na tela, perto ou longe da câmera: um fio que não tapa o telhado. */
    function afinar() {
      const k = 2 * Math.tan(cam.fov / 2 * RAD) / alturaTela, M = new THREE.Matrix4(), e = new THREE.Vector3(), longe = function (p) { return cam.position.distanceTo(p) * k; };
      [g.arcos, g.dia].forEach(function (G) { G.children.forEach(function (x) {
        const px = x.userData.px;
        if (x.isInstancedMesh) {
          x.userData.trechos.forEach(function (t, i) { const w = longe(t.p) * px / 2; x.setMatrixAt(i, M.compose(t.p, t.q, e.set(w, t.k, w))); });
          x.instanceMatrix.needsUpdate = true;
        } else if (x.isSprite) x.scale.set(longe(x.position) * px[0], longe(x.position) * px[1], 1);
        else x.scale.setScalar(longe(x.position) * px);
      }); });
      if (disco) disco.scale.setScalar(longe(disco.position) * 13);
    }
    /** Põe o sol no lugar. x: {loc, dia, hora, vivo (com sombras; senão, luz neutra para ver o ano)}. Devolve a posição do sol. */
    function sol(x) {
      const s = x.vivo ? S.sol(x.loc, x.dia, x.hora) : S.sol(x.loc, 266, 11.2), y = Math.max(0.02, s.y), k = x.vivo ? lim((s.alt + 0.5) / 9, 0, 1) : 1, L = medida.luz;
      vivo = !!x.vivo;
      luz.position.set(s.x * L, y * L, s.z * L); luz.intensity = (0.68 - 0.14 * y) * k; luz.castShadow = vivo; amb.intensity = 0.36 + (0.26 - 0.14 * y) * k;
      if (palco) {
        let i = 1;
        while (i < CEU.length - 1 && s.alt > CEU[i][0]) i++;
        const a = CEU[i - 1], b = CEU[i], t = lim((s.alt - a[0]) / (b[0] - a[0]), 0, 1), mix = function (j) { const p = hex(a[j]), q = hex(b[j]); return X.css(p.map(function (v, m) { return Math.round(v + (q[m] - v) * t); })); };
        palco.style.setProperty('--c1', mix(1)); palco.style.setProperty('--c2', mix(2));
      }
      if (vivo && palco) {
        trajetos(x.loc, x.dia);
        const kr = medida.kr, R = 23 * kr;
        if (!disco) {
          disco = new THREE.Group(); disco.add(new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd23f })));
          const h = new THREE.CanvasTexture(pano(128, 128, function (q) { const f = q.createRadialGradient(64, 64, 8, 64, 64, 62); f.addColorStop(0, 'rgba(255,224,120,.95)'); f.addColorStop(1, 'rgba(255,214,90,0)'); q.fillStyle = f; q.fillRect(0, 0, 128, 128); }));
          h.userData.solta = true;
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: h, depthWrite: false })); sp.scale.set(4.8, 4.8, 1); disco.add(sp); g.sol.add(disco);
        }
        disco.position.set(s.x * R, s.y * R, s.z * R); disco.visible = s.alt > -2;
      }
      return s;
    }

    /* ---------------- câmera */

    /** Direção da casa para a câmera: rumo (de onde se olha) e altura, em graus. */
    const direcao = function (az, alt) { return new THREE.Vector3(Math.sin(az * RAD) * Math.cos(alt * RAD), Math.sin(alt * RAD), -Math.cos(az * RAD) * Math.cos(alt * RAD)); };
    /** Distância em que a casa inteira cabe no quadro: até a parte m da altura e mh da largura. */
    function distancia(dir, alvo, asp, m, mh) {
      const tv = Math.tan(cam.fov / 2 * RAD), th = tv * asp * mh, lado = new THREE.Vector3(0, 1, 0).cross(dir);
      if (lado.length() < 0.01) lado.set(1, 0, 0);
      lado.normalize();
      const cima = dir.clone().cross(lado), H = C.T.tipo === 'solo' ? 1.2 : C.T.beiral + (C.T.platibanda || 0);
      let d = 0;
      [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { [0, H, medida.topo].forEach(function (y) {
        const v = y === medida.topo && y !== H && C.T.tipo !== 'uma' ? 0 : b * medida.hv, t = S.noTerreno(C.T, a * medida.hu, v), p = new THREE.Vector3(t.x, y, t.z).sub(alvo), z = p.dot(dir);
        d = Math.max(d, z + Math.abs(p.dot(lado)) / th, z + Math.abs(p.dot(cima)) / (tv * m));
      }); }); });
      return Math.max(9, d);
    }
    let ctl = null, obser = null;
    const centro = function () { return new THREE.Vector3(0, medida.topo * 0.47, 0); };
    /** Vista pronta: 'frente' (a água principal, em perspectiva) ou 'topo'. */
    function vista(q, longe) {
      const asp = cam.aspect, alvo = centro(), dir = q === 'topo' ? new THREE.Vector3(0, 1, 0.002).normalize() : direcao(C.T.az - 24, 38);
      let d = q === 'topo' ? distancia(dir, alvo, asp, 0.69, 0.85) : distancia(dir, alvo, asp, asp < 1.05 || asp >= 1.4 ? 0.95 : 0.84, asp < 1.05 ? 0.96 : 0.86);
      // árvores e postes do lote também aparecem: a câmera recua (até 35%) e mira entre eles e a casa
      d *= lim(Math.max.apply(null, ocupa(dir, alvo, d, asp).map(function (x) { return (x[3] - x[2]) / 2 / 0.95; })), 1, 1.35);
      const m = desvio(dir, alvo, d, asp), lado = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
      alvo.addScaledVector(lado, m[0]).addScaledVector(dir.clone().cross(lado), m[1]);
      d *= longe || 1;
      ctl.minDistance = Math.min(7, d * 0.4); ctl.maxDistance = Math.max(62, d * 2.4);
      ctl.target.copy(alvo); cam.position.copy(alvo).addScaledVector(dir, d); ctl.update(); pedir();
    }
    function pedir() { if (palco && !sujo && !morta) { sujo = true; requestAnimationFrame(desenha); } }
    function desenha() {
      sujo = false;
      if (morta || !C) return;
      // de cima, o trajeto do sol taparia o telhado
      const p = cam.position, q = ctl.target, v = vivo && Math.atan2(p.y - q.y, Math.hypot(p.x - q.x, p.z - q.z)) < 64 * RAD;
      g.arcos.visible = g.dia.visible = g.sol.visible = v;
      if (v) afinar();
      vidros();
      r.render(cena, cam);
      if (o.aoMover) o.aoMover();
    }
    const tamanho = function () {
      const b = palco.getBoundingClientRect();
      if (!b.width || !b.height || morta) return;
      r.setSize(b.width, b.height, false); alturaTela = b.height; cam.aspect = b.width / b.height;
      if (coberto) cam.setViewOffset(b.width, b.height, 0, coberto / 2, b.width, b.height); else cam.clearViewOffset();
      if (!visto && C) { visto = true; vista('frente'); }
      pedir();
    };
    const voltou = function () { pintado = ''; setTimeout(pedir, 60); };
    if (palco) {
      ctl = new THREE.OrbitControls(cam, tela);
      ctl.maxPolarAngle = 86 * RAD; ctl.addEventListener('change', pedir);
      obser = new ResizeObserver(tamanho); obser.observe(palco);
      tela.addEventListener('webglcontextrestored', voltou);
    }

    /* ---------------- toque: o que está debaixo do dedo */

    function raio(ev) {
      const b = tela.getBoundingClientRect(), k = new THREE.Raycaster();
      cam.updateMatrixWorld();
      k.setFromCamera({ x: (ev.clientX - b.left) / b.width * 2 - 1, y: 1 - (ev.clientY - b.top) / b.height * 2 }, cam);
      return k;
    }
    /** {obs: id do obstáculo} ou {pos: posição do telhado} no ponto tocado (o mais perto da câmera; com atravessa, o prédio de vidro não conta). */
    function alvo(ev, atravessa) {
      cena.updateMatrixWorld();                              // o que acabou de ser refeito ainda não foi desenhado: sem isto, estaria na origem
      const k = raio(ev), or = k.ray.origin, d = k.ray.direction;
      let m = { d: Infinity };
      k.intersectObjects(g.obst.children, true).some(function (h) {
        let q = h.object;
        while (q && !q.userData.id) q = q.parent;
        if (!q || (atravessa && q.userData.predio && q.userData.predio.vidro)) return false;
        m = { d: h.distance, obs: q.userData.id };
        return true;
      });
      const t = k.intersectObjects(g.casa.children, true)[0], dt = t ? t.distance + 0.4 : Infinity;
      C.pos.forEach(function (p) {
        const dn = p.n[0] * d.x + p.n[1] * d.y + p.n[2] * d.z;
        if (dn > -0.02) return;
        const q = (p.n[0] * (p.c[0] - or.x) + p.n[1] * (p.c[1] - or.y) + p.n[2] * (p.c[2] - or.z)) / dn;
        if (q <= 0 || q > m.d || q > dt) return;
        const x = [or.x + d.x * q - p.c[0], or.y + d.y * q - p.c[1], or.z + d.z * q - p.c[2]], pr = function (a) { return Math.abs(a[0] * x[0] + a[1] * x[1] + a[2] * x[2]); };
        if (pr(p.s) < p.w / 2 && pr(p.t) < p.h / 2) m = { d: q, pos: p.i };
      });
      return m;
    }
    /** Ponto do plano horizontal de altura y debaixo do dedo: {x, z} ou null. */
    function noPlano(ev, y) { return raio(ev).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3()); }

    /* ---------------- fotos para a proposta */

    /**
     * Onde a casa e os obstáculos do lote caem no quadro (−1 a 1): [para o lado, para cima], cada um com o mínimo e o máximo da casa e o
     * mínimo e o máximo com os obstáculos. Prédio vizinho e o que está fora do lote não contam.
     */
    function ocupa(dir, alv, d, asp, predios) {
      const tv = Math.tan(cam.fov / 2 * RAD), lado = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), cima = dir.clone().cross(lado), t = C.T;
      return [[lado, tv * asp], [cima, tv]].map(function (e) {
        const x = [0, 0, 0, 0];
        const ver = function (u, v, y, r, i) {
          const q = S.noTerreno(t, u, v), p = new THREE.Vector3(q.x, y, q.z).sub(alv), z = (d - p.dot(dir)) * e[1], k = p.dot(e[0]);
          for (let j = i; j < 4; j += 2) { x[j] = Math.min(x[j], (k - r) / z); x[j + 1] = Math.max(x[j + 1], (k + r) / z); }
        };
        [-1, 1].forEach(function (a) { ver(a * medida.hu, 0, medida.topo, 0, 0); [-1, 1].forEach(function (b) { ver(a * medida.hu, b * medida.hv, 0, 0, 0); ver(a * medida.hu, b * medida.hv, t.beiral, 0, 0); }); });
        obs.forEach(function (o) {
          if (o.tipo === 'predio') { if (predios && o.alt > t.beiral) [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { ver(o.u + a * o.larg / 2, o.v + b * o.prof / 2, o.alt, 0, 2); }); }); return; }
          if (Math.abs(o.u) > medida.lu + 1 || o.v > medida.lf + 1 || o.v < -medida.lt - 1) return;
          const q = S.noTerreno(t, o.u, o.v), y = S.alturaEm(t, C.ag, q.x, q.z);
          ver(o.u, o.v, T.noTelhado(o.tipo) ? y : 0.3, 0.3, 2); ver(o.u, o.v, T.noTelhado(o.tipo) ? y + (o.base || 0) + o.alt : o.alt * 0.75, o.tipo === 'arvore' ? o.copa / 2 : 0.4, 2);
        });
        return x;
      });
    }
    /** Quanto puxar o centro do quadro para o lado e para baixo (m), para caberem também os obstáculos do lote, sem cortar a casa. */
    function desvio(dir, alv, d, asp, predios) {
      const tv = Math.tan(cam.fov / 2 * RAD), l = [[tv * asp, 0.4], [tv, 0.3]];
      return ocupa(dir, alv, d, asp, predios).map(function (x, i) {
        const s = (x[2] + x[3]) / 2 - (x[0] + x[1]) / 2;
        return (s < 0 ? Math.max(s, x[1] - 0.95, -l[i][1]) : Math.min(s, x[0] + 0.95, l[i][1])) * d * l[i][0];
      });
    }
    /** Foto de w × h (com o céu ao fundo), da direção dada; extra(ctx2d, w, h) desenha por cima. Devolve o JPEG (data URL). */
    function foto(w, h, c, extra) {
      const alv = centro(), dir = direcao(c.az, c.alt), asp = w / h, d = distancia(dir, alv, asp, 0.94, 0.86) * (obs.some(function (x) { return x.tipo === 'predio' && x.alt > C.T.beiral && Math.hypot(x.u, x.v) < 20; }) ? 1.22 : 1);
      cam.aspect = asp; cam.updateProjectionMatrix();
      const m = desvio(dir, alv, d, asp, true), lado = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
      alv.addScaledVector(lado, m[0]).addScaledVector(dir.clone().cross(lado), m[1]);
      cam.position.copy(alv).addScaledVector(dir, d); cam.lookAt(alv);
      r.setSize(w * 2, h * 2, false);
      ['arcos', 'dia', 'sol', 'vagas'].forEach(function (k) { g[k].visible = false; });
      vidros(true);
      r.render(cena, cam);
      return pano(w, h, function (q) {
        const f = q.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#a9cdea'); f.addColorStop(1, '#eaf2f8'); q.fillStyle = f; q.fillRect(0, 0, w, h);
        q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high'; q.drawImage(r.domElement, 0, 0, w, h);
        if (extra) extra(q, w, h);
      }).toDataURL('image/jpeg', 0.9);
    }

    const api = {
      grupos: g,
      /** A casa e o terreno. x: {cob: App.Telhado.cobertura, aberta: carport, leve: arrastando (o chão espera o fim)}. */
      telhado: function (montada, lista, x) { C = montada; obs = lista || []; if (x.foto !== undefined && (x.foto && x.foto.chave) !== (fundo && fundo.chave)) { fundo = x.foto; fundoDe = chaoDe = ''; } medir(); casa(x.cob, x.aberta); if (!x.leve || !(fundo ? fundoDe : chaoDe)) chao(); else g.lote.rotation.y = -C.T.az * RAD; if (palco && !visto) tamanho(); pedir(); },
      obstaculos: function (montada, lista, sel, leve) { C = montada; obs = lista || []; medir(); obstaculos(sel); if (!leve) chao(); pedir(); },
      modulos: function (montada, l) { C = montada; ids = l.slice(); mods = ids.map(function (i) { return C.pos[i]; }); placas(); pintar(null); pedir(); },
      pintar: function (vals) { const t = pintar(vals); pedir(); return t; },
      mostrarModulos: function (v) { g.mods.visible = v; pedir(); },
      marcar: function (m) { marcar(m); pedir(); },
      mapa: function (l) { const e = mapa(l); pedir(); return e; },
      sol: function (x) { const s = sol(x); pedir(); return s; },
      /** Um quadro cobre px da parte de baixo da tela: a cena sobe para o meio do que ficou à vista. */
      margem: function (px) { if (px !== coberto) { coberto = px; if (visto) tamanho(); } },
      vista: vista, pedir: pedir, alvo: alvo, noPlano: noPlano, foto: foto,
      girar: function (v) { if (ctl) ctl.enabled = v; },
      /** Rumo para onde a câmera olha, em radianos a partir do norte. */
      rumo: function () { return ctl ? Math.atan2(ctl.target.x - cam.position.x, -(ctl.target.z - cam.position.z)) : 0; },
      fechar: function () {
        if (morta) return;
        morta = true;
        if (obser) obser.disconnect();
        if (ctl) ctl.dispose();
        tela.removeEventListener('webglcontextrestored', voltou);
        Object.keys(g).forEach(function (k) { limpar(g[k]); });
        Object.keys(letras).forEach(function (k) { letras[k].dispose(); });
        Object.keys(cobre).forEach(function (k) { cobre[k].dispose(); });
        janela.dispose(); if (fundoMapa) fundoMapa.dispose(); if (at) at.t.dispose(); if (bola) { bola.dispose(); tubo.dispose(); }
        r.dispose();
        if (r.forceContextLoss) r.forceContextLoss();
      }
    };
    return api;
  };

  /* ------------------------------------------------------------ fotos da proposta */

  /** De onde fotografar: de frente para a água com mais módulos, no ângulo em que menos coisa fica na frente deles. */
  function camera(C, mods) {
    const conta = {};
    mods.forEach(function (m) { conta[m.agua] = (conta[m.agua] || 0) + 1; });
    const ia = Object.keys(conta).sort(function (a, b) { return conta[b] - conta[a]; })[0], az = C.fil || ia == null ? C.T.az : C.ag[ia].az;
    const solidos = C.sol.map(function (s) { return Object.assign({}, s, { tr: 0 }); });
    let m = null;
    [41, 50, 60].forEach(function (alt) { [-22, 22, -42, 42].forEach(function (lado) {
      const a = (az + lado) * RAD, e = alt * RAD, v = S.instante(mods, solidos, false, { x: Math.sin(a) * Math.cos(e), y: Math.sin(e), z: -Math.cos(a) * Math.cos(e) });
      const nota = v.reduce(function (s, x) { return s + x; }, 0) / (v.length || 1) + (alt - 41) * 0.003 + (Math.abs(lado) - 22) * 0.001;
      if (!m || nota < m.nota - 0.01) m = { nota: nota, az: az + lado, alt: alt };
    }); });
    return m;
  }

  function setaNorte(q, w, az) {
    const R = 58, ang = -(az + 180) * RAD;
    q.save(); q.translate(w - R - 28, R + 28);
    q.fillStyle = 'rgba(255,255,255,.92)'; q.beginPath(); q.arc(0, 0, R, 0, 7); q.fill();
    q.rotate(ang); q.fillStyle = '#1E3A8A'; q.beginPath(); q.moveTo(0, -30); q.lineTo(13, 12); q.lineTo(0, 4); q.lineTo(-13, 12); q.fill();
    q.translate(0, -43); q.rotate(-ang); q.font = '700 24px ' + FONTE; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('N', 0, 0); q.restore();
  }
  function escalaSol(q) {
    const L = 430, x = 28, y = 28, caixa = function (a, b, w, h, e) { q.beginPath(); q.moveTo(a + e, b); q.arcTo(a + w, b, a + w, b + h, e); q.arcTo(a + w, b + h, a, b + h, e); q.arcTo(a, b + h, a, b, e); q.arcTo(a, b, a + w, b, e); q.fill(); };
    q.fillStyle = 'rgba(255,255,255,.92)'; caixa(x, y, L, 92, 14);
    const f = q.createLinearGradient(x + 22, 0, x + L - 22, 0); X.LUZ.forEach(function (c, i) { f.addColorStop(i / 3, X.css(c)); });
    q.fillStyle = f; caixa(x + 22, y + 18, L - 44, 22, 6);
    q.fillStyle = '#374151'; q.font = '400 24px ' + FONTE; q.textBaseline = 'middle'; q.textAlign = 'left'; q.fillText('menos sol', x + 22, y + 64); q.textAlign = 'right'; q.fillText('mais sol no ano', x + L - 22, y + 64);
  }

  X.HORAS = [9, 12, 15];
  let ultima = null;   // as últimas fotos: PDF, Word e visualização da mesma proposta usam as mesmas
  /**
   * Imagens da página da proposta. est: o estudo (p.telhado3d, com res); o: {telhado: tipo de telhado da proposta}.
   * → {telhado: o sol do ano no telhado, com os módulos; horas: [{hora, img, n (módulos com sombra)}] do dia em que o sol é mais baixo; dia}.
   */
  X.fotos = async function (est, o) {
    const chave = JSON.stringify([est.tel, est.obs, est.mont, est.arr, est.chaves, est.local, est.res.n, est.res.comp, est.res.larg, o.telhado]);
    if (ultima && ultima.chave === chave) return ultima.fotos;
    await X.carregar();
    const C = T.montar(est, { comp: est.res.comp, larg: est.res.larg }), ids = T.escolher(est, C, est.res.n), mods = ids.map(function (i) { return C.pos[i]; });
    const obs = est.obs.filter(function (x) { return !x.sat || x.alt > est.tel.beiral + 0.01; });      // vizinho baixo não faz sombra: fica fora da imagem
    if (!mods.length) throw new Error('Nenhum módulo no telhado do estudo.');
    const cena = X.criar({ tela: document.createElement('canvas') }), loc = est.local, c = camera(C, mods), dia = T.solsticio(loc.lat);
    try {
      cena.telhado(C, obs, { cob: T.cobertura(o.telhado), aberta: o.telhado === 'Carport' });
      cena.obstaculos(C, obs, null);
      cena.modulos(C, ids);
      cena.mapa(S.mapaTelhado(S.pedidoMapa(loc, C.sol, C.ag)));
      cena.sol({ loc: loc, vivo: false });
      const fotos = { dia: dia, telhado: cena.foto(1650, 800, c, function (q, w) { setaNorte(q, w, c.az); escalaSol(q); }), horas: [] };
      cena.mapa(null);
      X.HORAS.forEach(function (h) {
        const s = cena.sol({ loc: loc, dia: dia, hora: h, vivo: true });
        fotos.horas.push({ hora: h, img: cena.foto(780, 560, c), n: s.alt > 0 ? S.instante(mods, C.sol, C.fil, s).filter(function (x) { return x > 0.02; }).length : mods.length });
      });
      ultima = { chave: chave, fotos: fotos };
      return fotos;
    } finally { cena.fechar(); }
  };

  App.Telhado3D = X;
})(window.App);
