/*
 * Anúncios de kits (Marketing): a arte para o Instagram/Facebook e o texto do anúncio, sempre no mesmo padrão visual (azul e
 * dourado, com o logotipo da empresa), a partir dos kits cadastrados — potência, módulos, inversor, geração média, conta ideal e
 * o preço sugerido pela fórmula da proposta, tudo editável. Modelos: kit em destaque, tabela de 2 ou 3 kits e kit híbrido.
 * Formatos: feed/anúncio 4:5 (1080 × 1350) e Stories/Reels 9:16 (1080 × 1920). A arte é desenhada aqui no navegador (canvas).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const A = {};

  A.MODELOS = [
    { v: 'destaque', t: 'Kit em destaque (um kit, com o preço)' },
    { v: 'tabela', t: 'Tabela de kits (2 ou 3, pela conta de luz)' },
    { v: 'hibrido', t: 'Kit híbrido com bateria (falta de luz)' }
  ];
  A.FORMATOS = [
    { v: 'feed', t: 'Feed e anúncio — 1080 × 1350 (4:5)', w: 1080, h: 1350 },
    { v: 'stories', t: 'Stories e Reels — 1080 × 1920 (9:16)', w: 1080, h: 1920 }
  ];
  const C = { azul: '#0B2A66', azul2: '#1E3A8A', fundo1: '#163E8C', fundo2: '#061A44', ouro: '#F6A81C', ouro2: '#FFC54D', branco: '#FFFFFF', claro: '#DCE6FA', cinza: '#3A4A6B' };
  A.CORES = C;
  const NOTA = 'Valores de referência, sujeitos a vistoria técnica e à disponibilidade. Financiamento sujeito a análise de crédito.';
  const PADROES = {
    destaque: { tag: 'KIT SOLAR RESIDENCIAL', chamada: 'Peça sua simulação pelo WhatsApp', inclusos: 'Estrutura, cabos e proteções\nProjeto, homologação e instalação' },
    tabela: { tag: 'KITS SOLARES INSTALADOS', titulo: 'Escolha o kit solar ideal para *a sua conta*', chamada: 'Mande sua conta de luz pelo WhatsApp', inclusos: 'Todos instalados: projeto, homologação, estrutura e inversor inclusos' },
    hibrido: { tag: 'KIT SOLAR HÍBRIDO', titulo: 'Faltou luz? *Sua casa continua ligada.*', chamada: 'Peça seu orçamento pelo WhatsApp',
      subtitulo: 'Energia solar com bateria de lítio: economia de dia e reserva para as cargas essenciais — geladeira, iluminação, internet e bombas.',
      inclusos: 'Inversor híbrido\nBateria de lítio\nProjeto, homologação e instalação' }
  };
  A.PADROES = PADROES;

  /* ------------------------------------------------------------ dados */

  A.novoKit = function () { return { kitId: '', nome: '', kwp: '', modulos: '', inversor: '', geracao: '', conta: '', preco: '', destaque: false }; };
  A.padrao = function (empresa) {
    return { modelo: 'destaque', formato: 'feed', kits: [A.novoKit()], tag: '', titulo: '', subtitulo: '', inclusos: '', chamada: '', whatsapp: (empresa && empresa.telefone) || '', validade: '', nota: '', fotoId: '' };
  };
  /** Estado gravado (Configurações › anuncios) completado com os padrões. */
  A.estado = function (salvo, empresa) {
    const st = Object.assign(A.padrao(empresa), salvo || {});
    st.kits = (Array.isArray(st.kits) && st.kits.length ? st.kits : [A.novoKit()]).map(function (k) { return Object.assign(A.novoKit(), k); });
    return st;
  };

  const n = function (v) { const x = U.num(v); return isFinite(x) ? x : 0; };
  /** "16.675" (reais sem centavos, para a arte). */
  A.reais = function (v) { return U.fmt(Math.round(n(v)), 0); };
  const kwpTxt = function (v) { return U.fmtSmart(n(v), 2); };
  const arred = function (v, passo) { return Math.round(n(v) / passo) * passo; };

  /**
   * Valores do anúncio a partir de um kit do cadastro: potência, módulos, inversor, geração média (kWh/mês, pela localidade e as
   * premissas), conta de luz que ele cobre (geração × tarifa, arredondada a R$ 50) e o preço final pela fórmula da proposta.
   */
  A.dadosDoKit = function (kit, ctx) {
    const Cc = App.Calc, K = App.Kit, eqs = ctx.equipamentos || [];
    const out = { kitId: kit.id, nome: '', kwp: '', modulos: '', inversor: '', geracao: '', conta: '', preco: '' };
    const porId = function (id) { return eqs.find(function (e) { return e.id === id; }) || null; };
    const item = function (tipos) {
      return (kit.itens || []).find(function (it) { const e = porId(it.equipamentoId); return tipos.indexOf(e ? e.tipo : it.tipo) >= 0 && n(it.qtd) > 0; }) || null;
    };
    const mod = item(['modulo']), eMod = mod && porId(mod.equipamentoId);
    const inv = item(['inversor', 'micro', 'hibrido']), eInv = inv && porId(inv.equipamentoId);
    const bat = item(['bateria']), eBat = bat && porId(bat.equipamentoId);
    if (mod) out.modulos = Math.round(n(mod.qtd)) + ' módulos' + (eMod && n(eMod.potencia) > 0 ? ' de ' + U.fmt(n(eMod.potencia), 0) + ' W' : '');
    if (inv) out.inversor = (n(inv.qtd) > 1 ? Math.round(n(inv.qtd)) + ' ' : '') + (eInv && eInv.tipo === 'micro' ? 'Microinversor' + (n(inv.qtd) > 1 ? 'es' : '') : eInv && eInv.tipo === 'hibrido' ? 'Inversor híbrido' : 'Inversor') +
      (eInv && n(eInv.potencia) > 0 ? ' de ' + U.fmtSmart(n(eInv.potencia), 2) + ' kW' : '');
    if (bat) out.bateria = (n(bat.qtd) > 1 ? Math.round(n(bat.qtd)) + '× ' : '') + 'Bateria' + (eBat && n(eBat.energia) > 0 ? ' de ' + U.fmtSmart(n(eBat.energia), 2) + ' kWh' : ' de lítio');
    let kwp = K && K.potencia ? n(K.potencia(kit, eqs)) : 0;
    try {
      const p = Cc.novaProposta(ctx);
      if (kit.tipo === 'hibrido') p.tipoSistema = 'hibrido';
      K.aplicar(p, kit, eqs);
      const r0 = Cc.calcular(Object.assign({}, p, { consumoMedio: 500 }), ctx);
      p.consumoMedio = Math.max(100, Math.round(r0.geracaoMensal || 500));
      const r = Cc.calcular(p, ctx);
      if (r.kwp > 0) kwp = r.kwp;
      if (r.geracaoMensal > 0) out.geracao = String(arred(r.geracaoMensal, 5));
      if (r.geracaoMensal > 0 && r.tarifa > 0) out.conta = String(arred(r.geracaoMensal * r.tarifa, 50));
      if (r.total > 0) out.preco = String(arred(r.total, 10));
    } catch (e) { /* sem cálculo (cadastro incompleto): ficam os dados do kit */ }
    if (kwp > 0) out.kwp = kwpTxt(kwp);
    out.nome = 'Kit ' + (kwp > 0 ? kwpTxt(kwp) + ' kWp' : (kit.nome || ''));
    return out;
  };

  /** Os kits que entram no anúncio (preenchidos), conforme o modelo: 1 (destaque e híbrido) ou até 3 (tabela). */
  A.kitsDoAnuncio = function (st) {
    const ks = (st.kits || []).filter(function (k) { return n(k.kwp) > 0 || String(k.nome || '').trim() || n(k.preco) > 0; });
    return st.modelo === 'tabela' ? ks.slice(0, 3) : ks.slice(0, 1);
  };

  /** Textos efetivos (os em branco = os do modelo). */
  A.textos = function (st) {
    const P = PADROES[st.modelo] || PADROES.destaque, k = A.kitsDoAnuncio(st)[0] || A.novoKit();
    const t = function (campo) { return String(st[campo] || '').trim() || P[campo] || ''; };
    let titulo = t('titulo'), subtitulo = t('subtitulo');
    if (st.modelo === 'destaque') {
      if (!titulo) titulo = n(k.kwp) > 0 ? '*' + kwpTxt(k.kwp) + ' kWp* instalado' : (k.nome || 'Kit solar instalado');
      if (!subtitulo && (n(k.geracao) > 0 || n(k.conta) > 0)) {
        subtitulo = (n(k.geracao) > 0 ? 'Gera em média ' + U.fmt(n(k.geracao), 0) + ' kWh/mês' : '') + (n(k.geracao) > 0 && n(k.conta) > 0 ? ' — ' : '') +
          (n(k.conta) > 0 ? 'ideal para contas de até R$ ' + A.reais(k.conta) : '');
      }
    }
    return { tag: t('tag'), titulo: titulo, subtitulo: subtitulo, chamada: t('chamada'), inclusos: t('inclusos').split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
      nota: String(st.nota || '').trim() || (st.modelo === 'hibrido' ? 'Autonomia conforme as cargas e a capacidade da bateria.' + (n(k.preco) > 0 ? ' ' + NOTA : '') : NOTA),
      validade: st.validade ? 'Condição válida até ' + U.dataBR(st.validade) : '', whatsapp: String(st.whatsapp || '').trim() };
  };

  /** Texto do anúncio (para colar no Gerenciador de Anúncios, no Instagram ou no WhatsApp). */
  A.texto = function (st) {
    const T = A.textos(st), ks = A.kitsDoAnuncio(st), k = ks[0] || A.novoKit(), L = [];
    const limpo = function (s) { return String(s || '').replace(/\*/g, ''); };
    const zap = T.whatsapp ? ' ' + T.whatsapp : '';
    if (st.modelo === 'tabela') {
      L.push('Qual kit solar combina com a sua conta de luz? ☀️', '');
      ks.forEach(function (x) {
        L.push((x.destaque ? '⭐ ' : '🔹 ') + (n(x.conta) > 0 ? 'Conta de até R$ ' + A.reais(x.conta) + ' → ' : '') + (x.nome || ('Kit ' + kwpTxt(x.kwp) + ' kWp')) +
          (n(x.preco) > 0 ? ' — R$ ' + A.reais(x.preco) + ' à vista' : ''));
      });
      L.push('', T.inclusos.join(' · ') + '.', '📲 ' + limpo(T.chamada) + zap + ': indicamos o kit certo e simulamos o financiamento.');
    } else if (st.modelo === 'hibrido') {
      L.push('⚡ ' + limpo(T.titulo), '', limpo(T.subtitulo), '');
      T.inclusos.forEach(function (s) { L.push('✅ ' + s); });
      if (n(k.preco) > 0) L.push('', '💰 A partir de R$ ' + A.reais(k.preco) + ' à vista' + (n(k.kwp) > 0 ? ' (' + kwpTxt(k.kwp) + ' kWp)' : '') + '.');
      L.push('', 'Dimensionamos pelas cargas que você quer manter ligadas.', '📲 ' + limpo(T.chamada) + zap + '.');
    } else {
      L.push('☀️ ' + (n(k.kwp) > 0 ? 'Kit solar ' + kwpTxt(k.kwp) + ' kWp — INSTALADO' : limpo(T.titulo)), '');
      if (T.subtitulo) L.push(limpo(T.subtitulo) + '.', '');
      [k.modulos && k.inversor ? k.modulos + ' + ' + k.inversor.charAt(0).toLowerCase() + k.inversor.slice(1) : (k.modulos || k.inversor)].concat(T.inclusos).filter(Boolean)
        .forEach(function (s) { L.push('✅ ' + s); });
      if (n(k.preco) > 0) L.push('', '💰 R$ ' + A.reais(k.preco) + ' à vista ou financiado.');
      L.push('📲 ' + limpo(T.chamada) + zap + ' e simule a parcela.');
    }
    if (T.validade) L.push('', '⏳ ' + T.validade + '.');
    L.push('', T.nota);
    return L.join('\n');
  };

  /* ------------------------------------------------------------ recursos: fontes, logotipo e foto */

  const FAMILIA = 'MontAnuncio', FONTE_BASE = 'https://cdn.jsdelivr.net/npm/@expo-google-fonts/montserrat@0.4.2/';
  const PESOS = { 500: '500Medium/Montserrat_500Medium.ttf', 700: '700Bold/Montserrat_700Bold.ttf', 800: '800ExtraBold/Montserrat_800ExtraBold.ttf', 900: '900Black/Montserrat_900Black.ttf' };
  let fontesP = null, familia = 'Arial, Helvetica, sans-serif';
  A.fontes = function () {
    if (fontesP) return fontesP;
    if (typeof FontFace === 'undefined' || !document.fonts) { fontesP = Promise.resolve(false); return fontesP; }
    fontesP = Promise.all(Object.keys(PESOS).map(function (w) {
      const f = new FontFace(FAMILIA, 'url(' + FONTE_BASE + PESOS[w] + ')', { weight: w });
      return f.load().then(function (ff) { document.fonts.add(ff); return true; });
    })).then(function () { familia = FAMILIA + ', Arial, sans-serif'; return true; }).catch(function () { fontesP = null; return false; });
    return fontesP;
  };

  /**
   * Logotipo sem o fundo (o fundo liso de JPEG — branco ou cinza — fica transparente) e recortado no desenho: fica bem no rodapé
   * branco da arte. Devolve um canvas.
   */
  A.logoLimpo = function (src) {
    return U.loadImage(src).then(function (im) {
      const w = im.naturalWidth, h = im.naturalHeight, cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const g = cv.getContext('2d');
      g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, w, h), px = d.data;
      const i0 = (2 * w + 2) * 4, fundo = [px[i0], px[i0 + 1], px[i0 + 2]], transp = px[i0 + 3] < 20;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (!transp) {
            const dist = Math.abs(px[i] - fundo[0]) + Math.abs(px[i + 1] - fundo[1]) + Math.abs(px[i + 2] - fundo[2]);
            if (dist < 36) px[i + 3] = 0; else if (dist < 90) px[i + 3] = Math.round(px[i + 3] * (dist - 36) / 54);
          }
          if (px[i + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
      }
      g.putImageData(d, 0, 0);
      if (x1 <= x0 || y1 <= y0) return cv;
      const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02), out = document.createElement('canvas');
      out.width = x1 - x0 + 1 + 2 * m; out.height = y1 - y0 + 1 + 2 * m;
      out.getContext('2d').drawImage(cv, x0 - m, y0 - m, out.width, out.height, 0, 0, out.width, out.height);
      return out;
    });
  };

  /** Recursos da arte: fontes, logotipo da empresa (ou o padrão) e a foto escolhida. */
  A.recursos = async function (st, empresa) {
    await A.fontes();
    let logo = null, foto = null;
    try { logo = await A.logoLimpo((empresa && empresa.logo) || App.LOGO_PADRAO); } catch (e) { logo = null; }
    if (st.fotoId && App.Fotos) { try { const f = await App.Fotos.obter(st.fotoId); if (f && f.dataURL) foto = await U.loadImage(f.dataURL); } catch (e) { foto = null; } }
    return { logo: logo, foto: foto };
  };

  /* ------------------------------------------------------------ desenho */

  function fonte(peso, tam) { return peso + ' ' + Math.round(tam) + 'px ' + familia; }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r); g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
  }
  // texto com trechos em dourado (*assim*) e quebra de linha pela largura
  function trechos(s, corBase, corDestaque) {
    const out = [];
    String(s || '').split('*').forEach(function (parte, i) {
      parte.split(/\s+/).filter(Boolean).forEach(function (p) { out.push({ p: p, c: i % 2 ? corDestaque : corBase }); });
    });
    return out;
  }
  function linhasRicas(g, tokens, larg) {
    const linhas = [];
    let atual = [], w = 0;
    const esp = g.measureText(' ').width;
    tokens.forEach(function (t) {
      const tw = g.measureText(t.p).width;
      if (atual.length && w + esp + tw > larg) { linhas.push(atual); atual = []; w = 0; }
      atual.push(t); w += (atual.length > 1 ? esp : 0) + tw;
    });
    if (atual.length) linhas.push(atual);
    return linhas;
  }
  /** Parágrafo (com *destaques*): mede (desenhar = false) ou desenha a partir de y (topo). Devolve a altura. */
  function paragrafo(g, s, x, y, larg, o, desenhar) {
    g.font = fonte(o.peso || 500, o.tam);
    const lh = o.tam * (o.lh || 1.25), ls = linhasRicas(g, trechos(s, o.cor || C.branco, o.destaque || C.ouro2), larg);
    if (desenhar) {
      g.textBaseline = 'alphabetic';
      const esp = g.measureText(' ').width;
      ls.forEach(function (linha, i) {
        const lw = linha.reduce(function (a, t, j) { return a + g.measureText(t.p).width + (j ? esp : 0); }, 0);
        let xx = o.alinhar === 'centro' ? x + (larg - lw) / 2 : (o.alinhar === 'direita' ? x + larg - lw : x);
        const base = y + i * lh + o.tam * 0.92;
        linha.forEach(function (t) { g.fillStyle = t.c; g.textAlign = 'left'; g.fillText(t.p, xx, base); xx += g.measureText(t.p).width + esp; });
      });
    }
    return ls.length * lh;
  }
  /** O maior tamanho (até tam) em que o texto cabe em `maxLinhas` linhas na largura. */
  function caber(g, s, larg, o, maxLinhas) {
    let t = o.tam;
    while (t > 18) {
      g.font = fonte(o.peso || 500, t);
      if (linhasRicas(g, trechos(s, '', ''), larg).length <= maxLinhas) return t;
      t -= 2;
    }
    return t;
  }

  const ZAP = new Path2D('M16 3C8.8 3 3 8.6 3 15.6c0 2.5.7 4.8 2 6.8L3.6 28.5l6.3-1.6c1.9 1 4 1.6 6.1 1.6 7.2 0 13-5.6 13-12.6S23.2 3 16 3zm0 23.1c-1.9 0-3.8-.5-5.4-1.5l-.4-.2-3.7 1 1-3.6-.3-.4c-1.1-1.7-1.7-3.7-1.7-5.7C5.5 10 10.2 5.4 16 5.4S26.5 10 26.5 15.6 21.8 26.1 16 26.1zm5.8-7.8c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.8-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.1 1.4 3.4c.2.2 2.4 3.6 5.8 5 .8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z');
  function check(g, cx, cy, r, estrela) {
    g.save();
    if (estrela) {
      g.fillStyle = C.ouro; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.azul; g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r * 0.26 : r * 0.62; g.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); }
      g.closePath(); g.fill();
    } else {
      g.strokeStyle = C.ouro; g.lineWidth = r * 0.14; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      g.lineWidth = r * 0.2; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(cx - r * 0.42, cy + r * 0.02); g.lineTo(cx - r * 0.1, cy + r * 0.34); g.lineTo(cx + r * 0.46, cy - r * 0.3); g.stroke();
    }
    g.restore();
  }
  function fundo(g, W, H) {
    const gr = g.createRadialGradient(W * 0.72, H * 0.22, 40, W * 0.6, H * 0.4, Math.max(W, H) * 0.95);
    gr.addColorStop(0, C.fundo1); gr.addColorStop(0.5, C.azul); gr.addColorStop(1, C.fundo2);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // trama de células solares bem leve no fundo
    g.save(); g.globalAlpha = 0.05; g.strokeStyle = '#FFFFFF'; g.lineWidth = 2;
    for (let x = -H; x < W; x += 70) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H * 0.55, 0); g.stroke(); }
    g.restore();
  }
  function tag(g, s, x, y, esc) {
    g.font = fonte(800, 30 * esc);
    const w = g.measureText(s).width + 52 * esc, h = 62 * esc;
    g.fillStyle = C.ouro; rr(g, x, y, w, h, h / 2); g.fill();
    g.fillStyle = C.azul; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s, x + 26 * esc, y + h / 2 + 2 * esc);
    return h;
  }
  function botao(g, s, x, y, w, h, esc) {
    g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 24 * esc; g.shadowOffsetY = 8 * esc;
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, C.ouro2); gr.addColorStop(1, C.ouro);
    g.fillStyle = gr; rr(g, x, y, w, h, 22 * esc); g.fill(); g.restore();
    let t = 40 * esc;
    g.font = fonte(900, t);
    while (g.measureText(s).width > w - 150 * esc && t > 22) { t -= 1; g.font = fonte(900, t); }
    const tw = g.measureText(s).width, ic = 46 * esc, tot = ic + 18 * esc + tw, x0 = x + (w - tot) / 2;
    g.save(); g.translate(x0, y + (h - ic) / 2); g.scale(ic / 32, ic / 32); g.fillStyle = C.azul; g.fill(ZAP); g.restore();
    g.fillStyle = C.azul; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(s, x0 + ic + 18 * esc, y + h / 2 + 2 * esc);
  }
  function rodape(g, W, H, hR, logo, T, esc) {
    const y = H - hR;
    g.fillStyle = C.branco; g.fillRect(0, y, W, hR);
    const pad = 56 * esc;
    let lx = pad;
    if (logo) {
      const lh = hR * 0.74, lw = Math.min(W * 0.42, lh * logo.width / logo.height), lh2 = lw * logo.height / logo.width;
      g.drawImage(logo, pad, y + (hR - lh2) / 2, lw, lh2);
      lx = pad + lw + 30 * esc;
    }
    const larg = W - pad - lx, partes = [T.whatsapp ? 'WhatsApp ' + T.whatsapp : '', T.nota].filter(Boolean);
    let tam = 21 * esc, alt;
    for (;;) {
      alt = partes.reduce(function (a, s, i) { return a + paragrafo(g, s, lx, 0, larg, { tam: i === 0 && T.whatsapp ? tam * 1.25 : tam, peso: i === 0 && T.whatsapp ? 800 : 500, cor: C.cinza, alinhar: 'direita', lh: 1.3 }, false); }, 0);
      if (alt <= hR - 24 * esc || tam < 14) break;
      tam -= 1;
    }
    let yy = y + (hR - alt) / 2;
    partes.forEach(function (s, i) {
      const o = { tam: i === 0 && T.whatsapp ? tam * 1.25 : tam, peso: i === 0 && T.whatsapp ? 800 : 500, cor: i === 0 && T.whatsapp ? C.azul : C.cinza, alinhar: 'direita', lh: 1.3 };
      yy += paragrafo(g, s, lx, yy, larg, o, true);
    });
  }
  function cobrir(g, im, x, y, w, h, raio) {
    const k = Math.max(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * k, ih = im.naturalHeight * k;
    g.save(); rr(g, x, y, w, h, raio); g.clip(); g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); g.restore();
    g.save(); g.strokeStyle = C.ouro; g.lineWidth = 6; rr(g, x, y, w, h, raio); g.stroke(); g.restore();
  }

  // módulos e inversor (ilustração do kit) num quadro w × h
  function ilustracaoKit(g, x, y, w, h) {
    g.save();
    const s = Math.min(w / 420, h / 520);
    g.translate(x + (w - 420 * s) / 2, y + (h - 520 * s) / 2); g.scale(s, s);
    // sol
    g.save(); g.translate(330, 70);
    const gs = g.createRadialGradient(0, 0, 4, 0, 0, 90); gs.addColorStop(0, 'rgba(255,214,110,.55)'); gs.addColorStop(1, 'rgba(255,214,110,0)');
    g.fillStyle = gs; g.beginPath(); g.arc(0, 0, 90, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.ouro2; g.beginPath(); g.arc(0, 0, 34, 0, Math.PI * 2); g.fill();
    g.strokeStyle = C.ouro2; g.lineWidth = 7; g.lineCap = 'round';
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; g.beginPath(); g.moveTo(Math.cos(a) * 46, Math.sin(a) * 46); g.lineTo(Math.cos(a) * 64, Math.sin(a) * 64); g.stroke(); }
    g.restore();
    // módulos (três, em escada)
    const modulo = function (mx, my, mw, mh) {
      g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 18; g.shadowOffsetY = 8;
      g.fillStyle = '#D5DDEA'; rr(g, mx, my, mw, mh, 6); g.fill(); g.restore();
      const gr = g.createLinearGradient(mx, my, mx + mw, my + mh); gr.addColorStop(0, '#2B56B8'); gr.addColorStop(0.55, '#16337A'); gr.addColorStop(1, '#0A1F4E');
      g.fillStyle = gr; g.fillRect(mx + 7, my + 7, mw - 14, mh - 14);
      g.strokeStyle = 'rgba(210,225,255,.45)'; g.lineWidth = 1.6;
      for (let i = 1; i < 6; i++) { const xx = mx + 7 + i * (mw - 14) / 6; g.beginPath(); g.moveTo(xx, my + 7); g.lineTo(xx, my + mh - 7); g.stroke(); }
      for (let j = 1; j < 10; j++) { const yy = my + 7 + j * (mh - 14) / 10; g.beginPath(); g.moveTo(mx + 7, yy); g.lineTo(mx + mw - 7, yy); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.moveTo(mx + 7, my + 7); g.lineTo(mx + mw * 0.55, my + 7); g.lineTo(mx + 7, my + mh * 0.45); g.closePath(); g.fill();
    };
    modulo(40, 120, 190, 330); modulo(110, 95, 190, 330); modulo(180, 70, 190, 330);
    // inversor
    g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 22; g.shadowOffsetY = 10;
    g.fillStyle = '#F4F6FA'; rr(g, 222, 268, 176, 214, 18); g.fill(); g.restore();
    g.strokeStyle = '#B8C2D6'; g.lineWidth = 3; rr(g, 222, 268, 176, 214, 18); g.stroke();
    g.fillStyle = '#0D1B3A'; rr(g, 262, 330, 96, 56, 8); g.fill();
    g.fillStyle = '#3BD16F'; g.beginPath(); g.arc(282, 404, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.ouro; g.beginPath(); g.arc(302, 404, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0D1B3A'; [262, 290, 318, 346].forEach(function (cx) { g.fillRect(cx, 482, 12, 16); });
    g.fillStyle = '#7BE3A0'; g.font = 'bold 22px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('5.0', 310, 359);
    g.restore();
  }

  // a casa ligada no bairro sem energia (kit híbrido) num quadro w × h
  function ilustracaoHibrido(g, x, y, w, h) {
    g.save();
    // a cena útil vai de y = 30 a 380 (o céu de cima fica de fora)
    const s = Math.min(w / 1080, h / 350), ox = x + (w - 1080 * s) / 2, oy = y + (h - 350 * s) / 2 - 30 * s;
    g.translate(ox, oy); g.scale(s, s);
    const P = function (d, fill, stroke, lw) { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(p); } };
    // casas apagadas
    ['M20 250 L110 180 L200 250 L200 360 L20 360 Z', 'M215 270 L290 212 L365 270 L365 360 L215 360 Z', 'M820 260 L905 195 L990 260 L990 360 L820 360 Z', 'M1000 280 L1060 235 L1120 280 L1120 360 L1000 360 Z']
      .forEach(function (d) { P(d, '#071535', '#16306A', 2); });
    [[60, 280], [128, 280], [250, 295], [855, 288], [920, 288]].forEach(function (q) { g.fillStyle = '#0B1C45'; g.fillRect(q[0], q[1], 32, 32); });
    // brilho
    const gb = g.createRadialGradient(590, 270, 10, 590, 270, 340); gb.addColorStop(0, 'rgba(255,210,122,.55)'); gb.addColorStop(1, 'rgba(255,210,122,0)');
    g.fillStyle = gb; g.beginPath(); g.ellipse(590, 270, 340, 160, 0, 0, Math.PI * 2); g.fill();
    // casa acesa: telhado, módulos, paredes, janelas, porta
    P('M400 200 L590 65 L780 200 Z', '#B24A2A', '#7A2D18', 3);
    const gp = g.createLinearGradient(470, 98, 712, 224); gp.addColorStop(0, '#2D5BC4'); gp.addColorStop(1, '#0F2C6E');
    P('M470 182 L590 98 L650 140 L530 224 Z', gp, '#C9D6F2', 2);
    P('M600 105 L712 183 L680 205 L568 127 Z', gp, '#C9D6F2', 2);
    g.strokeStyle = 'rgba(159,180,230,.8)'; g.lineWidth = 1.2;
    [[500, 161, 560, 203], [530, 140, 590, 182], [560, 119, 620, 161], [628, 125, 596, 147], [656, 144, 624, 166], [684, 164, 652, 186]].forEach(function (l) { g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); g.stroke(); });
    P('M420 198 H760 V360 H420 Z', '#F2E6CF', '#C9B48E', 3);
    [[450, 230], [652, 230]].forEach(function (q) { P('M' + q[0] + ' ' + q[1] + ' h78 v64 h-78 Z', '#FFD666', '#9C7A2E', 4); g.strokeStyle = '#9C7A2E'; g.lineWidth = 3; g.beginPath(); g.moveTo(q[0] + 39, q[1]); g.lineTo(q[0] + 39, q[1] + 64); g.stroke(); });
    P('M560 250 h60 v110 h-60 Z', '#6B3E22'); g.fillStyle = '#E8C063'; g.beginPath(); g.arc(608, 308, 4, 0, Math.PI * 2); g.fill();
    // bateria
    P('M780 250 h70 v104 h-70 Z', '#E9EEF6', '#9AA9C3', 3); P('M798 242 h34 v10 h-34 Z', '#9AA9C3');
    P('M792 266 h46 v72 h-46 Z', '#1B2D55');
    [[314, 1], [293, 1], [272, 0.45]].forEach(function (q) { g.globalAlpha = q[1]; g.fillStyle = '#3BD16F'; g.fillRect(797, q[0], 36, 18); g.globalAlpha = 1; });
    // chão, poste e raio
    P('M0 360 H1080 V380 H0 Z', '#05122F');
    g.strokeStyle = '#2A4277'; g.lineWidth = 7; g.beginPath(); g.moveTo(300, 360); g.lineTo(300, 150); g.moveTo(300, 160); g.lineTo(360, 160); g.stroke();
    P('M880 100 L852 164 L878 164 L856 220 L912 146 L884 146 L906 100 Z', C.ouro);
    g.restore();
  }

  /**
   * Desenha a arte no canvas (já com a largura e a altura do formato). rec: {logo, foto} de A.recursos.
   */
  A.desenhar = function (cv, st, rec) {
    rec = rec || {};
    const F = A.FORMATOS.find(function (f) { return f.v === st.formato; }) || A.FORMATOS[0];
    const W = F.w, H = F.h, g = cv.getContext('2d');
    cv.width = W; cv.height = H;
    const stories = F.v === 'stories', esc = stories ? 1.06 : 1;
    const T = A.textos(st), ks = A.kitsDoAnuncio(st), k = ks[0] || A.novoKit();
    fundo(g, W, H);
    const M = 64, larg = W - 2 * M, hRod = stories ? 190 : 124;
    // zonas livres dos Stories (o Instagram põe o perfil no alto e a resposta embaixo)
    let y = stories ? 190 : 58;
    const fimUtil = H - hRod - (stories ? 40 : 26);
    // ---- topo: etiqueta, título e subtítulo
    y += tag(g, T.tag, M, y, esc) + 24 * esc;
    const oTit = { tam: (st.modelo === 'tabela' ? 84 : 98) * esc, peso: 900, lh: 1.04 };
    oTit.tam = caber(g, T.titulo.replace(/\*/g, ''), larg, oTit, st.modelo === 'destaque' || (st.modelo === 'hibrido' && !stories) ? 2 : 3);
    y += paragrafo(g, T.titulo, M, y, larg, oTit, true) + 18 * esc;
    if (T.subtitulo) y += paragrafo(g, T.subtitulo, M, y, larg * (st.modelo === 'destaque' ? 0.96 : 1), { tam: 32 * esc, peso: 500, cor: C.claro, lh: 1.35 }, true) + 26 * esc;
    // ---- parte de baixo (de baixo para cima): rodapé, botão, validade
    rodape(g, W, H, hRod, rec.logo, T, esc);
    const hBot = 96 * esc;
    let yb = fimUtil - hBot;
    botao(g, T.chamada, M, yb, larg, hBot, esc);
    if (T.validade) {
      g.font = fonte(700, 28 * esc); g.fillStyle = C.ouro2; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText('⏳ ' + T.validade, W / 2, yb - 22 * esc);
      yb -= 58 * esc;
    }
    const meioTopo = y, meioFim = yb - 26 * esc, meioH = meioFim - meioTopo;
    if (st.modelo === 'tabela') desenharTabela(g, ks, T, M, meioTopo, larg, meioH, esc);
    else if (st.modelo === 'hibrido') desenharHibrido(g, k, T, M, meioTopo, larg, meioH, esc, rec.foto, W);
    else desenharDestaque(g, k, T, M, meioTopo, larg, meioH, esc, rec.foto, stories);
  };

  function lista(g, itens, x, y, larg, tam, desenhar, estrelaUltimo) {
    let yy = y;
    itens.forEach(function (s, i) {
      const r = tam * 0.72, estrela = estrelaUltimo && i === itens.length - 1;
      const h = paragrafo(g, s, x + r * 2 + 18, yy, larg - r * 2 - 18, { tam: tam, peso: 700, cor: estrela ? C.ouro2 : C.branco, lh: 1.22 }, desenhar);
      if (desenhar) check(g, x + r, yy + Math.min(h, tam * 1.22) / 2, r, estrela);
      yy += Math.max(h, r * 2) + tam * 0.42;
    });
    return yy - y;
  }

  function desenharDestaque(g, k, T, x, y, larg, h, esc, foto, stories) {
    const itens = [k.modulos, k.inversor, k.bateria].filter(Boolean).concat(T.inclusos);
    const preco = n(k.preco) > 0;
    // em Stories: ilustração em cima, preço e lista embaixo; no feed: preço e lista à esquerda, ilustração à direita
    if (stories) {
      // a ilustração (ou a foto) fica com o espaço que sobra do preço e da lista
      const hSelo = preco ? 150 * esc - 6 + 58 * esc + 28 : 0, hLista = lista(g, itens, x, 0, larg, 34, false);
      const hIl = Math.max(260, h - hSelo - hLista - 40);
      if (foto) cobrir(g, foto, x, y, larg, hIl, 28); else ilustracaoKit(g, x, y, larg, hIl);
      let yy = y + hIl + 26;
      if (preco) yy += selo(g, k, x, yy, larg, esc) + 28;
      lista(g, itens, x, yy, larg, 34, true);
      return;
    }
    const colE = larg * 0.58, colD = larg - colE - 20, xD = x + colE + 20;
    if (foto) cobrir(g, foto, xD, y, colD, h, 28); else ilustracaoKit(g, xD - 10, y - 10, colD + 40, h + 10);
    let yy = y;
    if (preco) yy += selo(g, k, x, yy, colE, esc) + 30;
    g.font = fonte(800, 34); g.fillStyle = C.branco; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('O kit inclui', x, yy + 32); yy += 52;
    let tam = 31;
    while (tam > 20 && lista(g, itens, x, yy, colE, tam, false) > y + h - yy) tam -= 1;
    lista(g, itens, x, yy, colE, tam, true);
  }

  // selo do preço: "R$ 16.675 à vista" e "ou financiado — simule a parcela"
  function selo(g, k, x, y, w, esc) {
    const hS = 150 * esc, hF = 58 * esc;
    g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 20; g.shadowOffsetY = 8;
    const gr = g.createLinearGradient(0, y, 0, y + hS); gr.addColorStop(0, C.ouro2); gr.addColorStop(1, C.ouro);
    g.fillStyle = gr; rr(g, x, y, w, hS, 26); g.fill(); g.restore();
    const v = A.reais(k.preco);
    let t = 104 * esc;
    const caixa = function () { g.font = fonte(900, t); const wv = g.measureText(v).width; g.font = fonte(800, t * 0.36); return wv + g.measureText('R$').width + g.measureText('à vista').width + 44; };
    while (caixa() > w - 40 && t > 40) t -= 2;
    const total = caixa(), x0 = x + (w - total) / 2, base = y + hS / 2 + t * 0.36;
    g.fillStyle = C.azul; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = fonte(800, t * 0.36); g.fillText('R$', x0, base);
    let xx = x0 + g.measureText('R$').width + 12;
    g.font = fonte(900, t); g.fillText(v, xx, base); xx += g.measureText(v).width + 14;
    g.font = fonte(800, t * 0.36); g.fillText('à vista', xx, base);
    // faixa do financiamento
    const yF = y + hS - 6;
    g.fillStyle = C.azul; rr(g, x + 18, yF, w - 36, hF, hF / 2); g.fill();
    g.strokeStyle = C.ouro; g.lineWidth = 3; rr(g, x + 18, yF, w - 36, hF, hF / 2); g.stroke();
    g.font = fonte(700, 26 * esc); g.fillStyle = C.branco; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ou financiado — simule a parcela', x + w / 2, yF + hF / 2 + 1);
    return hS - 6 + hF;
  }

  function desenharTabela(g, ks, T, x, y, larg, h, esc) {
    const nK = Math.max(1, ks.length), faixa = T.inclusos.length ? 70 * esc : 0, gap = 26 * esc;
    const hCard = Math.min(260 * esc, (h - faixa - gap * nK) / nK);
    let yy = y + 8;
    const temDestaque = ks.some(function (k) { return k.destaque; });
    ks.forEach(function (k, i) {
      const dest = k.destaque || (!temDestaque && nK === 3 && i === 1);
      const cx = dest ? x - 8 : x, cw = dest ? larg + 16 : larg;
      g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
      g.fillStyle = C.branco; rr(g, cx, yy, cw, hCard, 26); g.fill(); g.restore();
      if (dest) { g.strokeStyle = C.ouro; g.lineWidth = 8; rr(g, cx, yy, cw, hCard, 26); g.stroke(); }
      const colP = cw * 0.4, xp = cx + cw - colP;
      if (dest) {
        g.save(); rr(g, cx, yy, cw, hCard, 26); g.clip();
        const gr = g.createLinearGradient(0, yy, 0, yy + hCard); gr.addColorStop(0, C.ouro2); gr.addColorStop(1, C.ouro);
        g.fillStyle = gr; g.fillRect(xp, yy, colP, hCard); g.restore();
      } else { g.strokeStyle = '#D6DEEC'; g.lineWidth = 2; g.beginPath(); g.moveTo(xp, yy + 24); g.lineTo(xp, yy + hCard - 24); g.stroke(); }
      // nome e dados
      const xt = cx + 34, lt = cw - colP - 54;
      let ty = yy + 24 * esc;
      const tNome = Math.min(50 * esc, hCard * 0.2);
      ty += paragrafo(g, k.nome || ('Kit ' + kwpTxt(k.kwp) + ' kWp'), xt, ty, lt, { tam: tNome, peso: 900, cor: C.azul, lh: 1.05 }, true) + 8;
      const dados = [k.modulos, n(k.geracao) > 0 ? '≈ ' + U.fmt(n(k.geracao), 0) + ' kWh/mês' : '', n(k.conta) > 0 ? 'Conta de até R$ ' + A.reais(k.conta) : ''].filter(Boolean);
      const tD = Math.min(30 * esc, (yy + hCard - 18 - ty) / Math.max(1, dados.length) / 1.3);
      dados.forEach(function (s, j) { paragrafo(g, s, xt, ty + j * tD * 1.3, lt, { tam: tD, peso: j === 2 ? 800 : 600, cor: j === 2 ? C.azul2 : '#2A3550', lh: 1.1 }, true); });
      // preço
      if (n(k.preco) > 0) {
        const v = A.reais(k.preco);
        let t = Math.min(84 * esc, hCard * 0.42);
        g.font = fonte(900, t);
        while (g.measureText(v).width + t * 0.5 > colP - 30 && t > 28) { t -= 2; g.font = fonte(900, t); }
        const wv = g.measureText(v).width; g.font = fonte(800, t * 0.36); const wr = g.measureText('R$').width;
        const x0 = xp + (colP - wv - wr - 8) / 2, base = yy + hCard / 2 + t * 0.2;
        g.fillStyle = C.azul; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillText('R$', x0, base); g.font = fonte(900, t); g.fillText(v, x0 + wr + 8, base);
        g.font = fonte(700, t * 0.34); g.textAlign = 'center'; g.fillText('à vista', xp + colP / 2, base + t * 0.5);
      }
      if (dest) {
        const s = 'MAIS ESCOLHIDO';
        g.font = fonte(900, 26 * esc);
        const w = g.measureText(s).width + 44, hh = 44 * esc, px = cx + (cw - w) / 2, py = yy - hh / 2;
        g.fillStyle = C.ouro; rr(g, px, py, w, hh, hh / 2); g.fill();
        g.fillStyle = C.azul; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, px + w / 2, py + hh / 2 + 1);
      }
      yy += hCard + gap;
    });
    if (T.inclusos.length) {
      const s = T.inclusos.join(' · ');
      const tF = caber(g, s, larg - 90, { tam: 28 * esc, peso: 700 }, 2);
      const hF = paragrafo(g, s, x + 70, 0, larg - 90, { tam: tF, peso: 700, lh: 1.2 }, false);
      const yF = Math.min(yy, y + h - hF) ;
      g.save(); g.translate(x + 8, yF + hF / 2 - 26); g.fillStyle = C.ouro;
      g.fill(new Path2D('M26 2 L48 10 V26 C48 40 38 49 26 52 C14 49 4 40 4 26 V10 Z'));
      g.strokeStyle = C.azul; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(15, 27); g.lineTo(23, 35); g.lineTo(38, 19); g.stroke(); g.restore();
      paragrafo(g, s, x + 70, yF, larg - 90, { tam: tF, peso: 700, lh: 1.2, cor: C.branco }, true);
    }
  }

  function desenharHibrido(g, k, T, x, y, larg, h, esc, foto, W) {
    const itens = T.inclusos.concat(['Dimensionado sob medida para as suas cargas']);
    const preco = n(k.preco) > 0;
    let tam = 32 * esc;
    const hLista = function () { return lista(g, itens, x, 0, larg, tam, false, true); };
    while (tam > 22 && hLista() > h * 0.5) tam -= 1;
    const hL = hLista(), hP = preco ? 70 * esc : 0;
    const hIl = h - hL - hP - 30 * esc;
    if (foto) cobrir(g, foto, x, y, larg, hIl, 28); else ilustracaoHibrido(g, 0, y, W, hIl);
    let yy = y + hIl + 22 * esc;
    if (preco) {
      paragrafo(g, 'A partir de *R$ ' + A.reais(k.preco) + '* à vista' + (n(k.kwp) > 0 ? ' · ' + kwpTxt(k.kwp) + ' kWp' : ''), x, yy, larg, { tam: 40 * esc, peso: 800, cor: C.branco, destaque: C.ouro2 }, true);
      yy += hP;
    }
    lista(g, itens, x, yy, larg, tam, true, true);
  }

  /** PNG da arte (Blob). */
  A.png = function (cv) { return new Promise(function (res, rej) { cv.toBlob(function (b) { if (b) res(b); else rej(new Error('Não foi possível gerar a imagem.')); }, 'image/png'); }); };

  /** Nome do arquivo: "Anuncio - Kit 4,96 kWp - feed.png". */
  A.nomeArquivo = function (st) {
    const ks = A.kitsDoAnuncio(st), base = st.modelo === 'tabela' ? 'Tabela de kits' : (st.modelo === 'hibrido' ? 'Kit hibrido' : ((ks[0] && ks[0].nome) || 'Kit'));
    return ('Anuncio - ' + base + ' - ' + (st.formato === 'stories' ? 'stories' : 'feed') + '.png').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\\/:*?"<>|]/g, '');
  };

  App.Anuncios = A;
})(window.App);
