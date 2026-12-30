/*
 * Conteúdo da proposta como modelo de documento (parágrafos, tabelas e imagens), no layout do modelo GE.
 * O mesmo modelo é convertido em Word (js/docx.js) e em PDF (js/pdf.js), garantindo conteúdo idêntico nos dois formatos.
 *
 * Unidades seguem o WordprocessingML: espaçamentos e larguras em twips (1/20 pt, base 9.360 = largura útil do modelo),
 * tamanhos de fonte em meios-pontos (sz), bordas em oitavos de ponto e imagens em EMU.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const C = App.Calc;

  const COR = {
    AZUL: '1E3A8A', DOURADO: 'F59E0B', CINZA: '6B7280', GRAFITE: '374151',
    ZEBRA: 'EFF6FF', BRANCO: 'FFFFFF', DESTAQUE: 'DBEAFE', VERDE: '166534', VERMELHO: 'DC2626'
  };
  const AZUL = COR.AZUL, DOURADO = COR.DOURADO, CINZA = COR.CINZA, GRAFITE = COR.GRAFITE;
  const ZEBRA = COR.ZEBRA, BRANCO = COR.BRANCO, DESTAQUE = COR.DESTAQUE, VERDE = COR.VERDE, VERMELHO = COR.VERMELHO;

  /* ------------------------------------------------------------ nós do modelo */

  function lista(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }
  function R(texto, ro) { return { tipo: 'r', texto: texto == null ? '' : String(texto), ro: ro || {} }; }
  function P(filhos, po) { return { tipo: 'p', po: po || {}, filhos: lista(filhos) }; }
  function T(texto, po, ro) { return P([R(texto, ro)], po); }
  function vazio() { return P([], { after: 100 }); }
  function IMG(ref, cx, cy, nome) { return { tipo: 'img', ref: ref, cx: cx, cy: cy, nome: nome }; }
  function TC(filhos, o) { return { tipo: 'tc', o: o || {}, filhos: lista(filhos) }; }
  /** o: {naoQuebrar (a linha não se divide entre páginas), comProxima (fica na mesma página que a linha seguinte, ex.: título de grupo)} */
  function TR(celulas, cabecalho, o) { return { tipo: 'tr', cabecalho: !!cabecalho, celulas: celulas, naoQuebrar: !!(o && o.naoQuebrar), comProxima: !!(o && o.comProxima) }; }
  /** o: {jc: 'center' (tabela centralizada na página), manterJunto (a tabela inteira na mesma página)} */
  function TBL(larguras, linhas, o) {
    o = o || {};
    return { tipo: 'tbl', larguras: larguras, linhas: linhas, jc: o.jc || null, manterJunto: !!o.manterJunto };
  }

  function alinhar(jc) { return jc && jc !== 'left' ? { jc: jc } : null; }

  /**
   * Tabela de dados no padrão do modelo.
   * colunas: [{t, w, jc}] — cabeçalho azul, texto branco em negrito
   * linhas: [[cel, ...]] onde cel = string | {t, b, color, sz, jc, fill}; linha.fundo = cor de fundo da linha inteira
   * o: {sz, semCabecalho}
   */
  function tabela(colunas, linhas, o) {
    o = o || {};
    const rows = [];
    if (!o.semCabecalho) {
      rows.push(TR(colunas.map(function (c) {
        return TC(T(c.t, alinhar(c.jc), { b: true, color: BRANCO }), { w: c.w, fill: c.fill || AZUL });
      }), true));
    }
    linhas.forEach(function (lin, i) {
      const fill = i % 2 === 0 ? ZEBRA : BRANCO;
      rows.push(TR(lin.map(function (cel, j) {
        const c = typeof cel === 'object' && cel !== null ? cel : { t: cel };
        const col = colunas[j] || {};
        const jc = c.jc || col.jc;
        const ro = { b: c.b, color: c.color, sz: c.sz || o.sz, i: c.i };
        const conteudo = c.t === '' || c.t == null ? P([], alinhar(jc)) : T(c.t, alinhar(jc), ro);
        // atenção: não usar "lin.fill" (Array.prototype.fill) para a cor da linha
        return TC(conteudo, { w: col.w, fill: c.fill || lin.fundo || fill });
      })));
    });
    return TBL(colunas.map(function (c) { return c.w; }), rows);
  }

  /** Tabela chave/valor (1ª coluna em negrito; cabeçalho opcional). */
  function kv(larguras, linhas, cabecalho) {
    const cols = [{ t: cabecalho ? cabecalho[0] : '', w: larguras[0] }, { t: cabecalho ? cabecalho[1] : '', w: larguras[1] }];
    const lin = linhas.map(function (l) {
      const v = typeof l[1] === 'object' && l[1] !== null ? l[1] : { t: l[1] };
      return [{ t: l[0], b: true }, v];
    });
    return tabela(cols, lin, { semCabecalho: !cabecalho });
  }

  /** Tabela cujo cabeçalho é centralizado e as linhas seguem o alinhamento de cada coluna. */
  function tabelaCabecalhoCentral(cols, linhas, sz) {
    const rows = [TR(cols.map(function (c) {
      return TC(T(c.t, { jc: 'center' }, { b: true, color: BRANCO }), { w: c.w, fill: AZUL });
    }), true)];
    linhas.forEach(function (lin, i) {
      const fill = i % 2 === 0 ? ZEBRA : BRANCO;
      rows.push(TR(lin.map(function (cel, j) {
        const c = typeof cel === 'object' && cel !== null ? cel : { t: cel };
        const jc = c.jc || cols[j].jc;
        return TC(T(c.t, alinhar(jc), { b: c.b, color: c.color, sz: sz }), { w: cols[j].w, fill: fill });
      })));
    });
    return TBL(cols.map(function (c) { return c.w; }), rows);
  }

  function titulo(texto) {
    return T(texto, { keepNext: true, bottom: { sz: 8, space: 2, color: AZUL }, before: 300, after: 120 }, { b: true, color: AZUL, sz: 28 });
  }

  function encaixar(wImg, hImg, maxW, maxH) {
    const r = wImg / hImg;
    let cx = maxW, cy = Math.round(maxW / r);
    if (cy > maxH) { cy = maxH; cx = Math.round(maxH * r); }
    return { cx: cx, cy: cy };
  }

  /** Nº de casas decimais significativas (até 4) — tarifas como 0,9762 mantêm as 4 casas. */
  function decimais(v) {
    for (let d = 0; d <= 4; d++) if (Math.abs(v * Math.pow(10, d) - Math.round(v * Math.pow(10, d))) < 1e-9) return d;
    return 4;
  }

  function substituir(texto, vars) {
    return String(texto || '').replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
  }

  /* ------------------------------------------------------------ blocos visuais da proposta */

  const TONS = { azul: ['F8FAFF', 'DBEAFE', AZUL], verde: ['F0FDF4', 'BBF7D0', '15803D'], ouro: ['FFFBEB', 'FDE68A', 'B45309'] };

  /** Título de seção: número dourado e título azul, com subtítulo opcional; `quebra` começa em página nova e `topo` dispensa o espaço acima (início de página). */
  function tituloSecao(n, texto, sub, quebra, topo) {
    const out = [P([R(n + '   ', { b: true, color: DOURADO, sz: 44 }), R(texto, { b: true, color: AZUL, sz: 34 })],
      { keepNext: true, quebra: !!quebra, before: quebra || topo ? 0 : 360, after: sub ? 0 : 160 })];
    if (sub) out.push(T(sub, { keepNext: true, after: 200 }, { color: CINZA, sz: 20 }));
    return out;
  }

  function subtitulo(texto, antes) { return T(texto, { keepNext: true, before: antes != null ? antes : 260, after: 100 }, { b: true, color: AZUL, sz: 24 }); }

  function espaco(w) { return TC(P([], { after: 0 }), { w: w, semBorda: true }); }

  /** Cartão de indicador: rótulo, valor em destaque, complemento e nota em verde opcional (tom: azul, verde ou ouro). */
  function cartao(c, w) {
    const tom = TONS[c.tom || 'azul'];
    const filhos = [T(c.rot, { after: 20 }, { color: CINZA, sz: 17 }), T(c.valor, { after: 20 }, { b: true, color: tom[2], sz: c.sz || 34 }),
      c.sub ? T(c.sub, c.nota ? { after: 20 } : null, { color: '475569', sz: 16 }) : P([])];
    if (c.nota) filhos.push(T(c.nota, null, { b: true, color: '15803D', sz: 15 }));
    return TC(filhos,
    { w: w, fill: tom[0], borda: { sz: 6, cor: tom[1] }, mar: { t: 120, b: 120, l: 200, r: 140 }, vAlign: 'top' });
  }

  /** Cartões em grade (2 a 4 colunas), com espaço entre eles. */
  function grade(itens, colunas, celula) {
    const gap = 200;
    const wc = Math.floor((9360 - gap * (colunas - 1)) / colunas);
    const larg = [];
    for (let i = 0; i < colunas; i++) { if (i) larg.push(gap); larg.push(wc); }
    const linhas = [];
    for (let i = 0; i < itens.length; i += colunas) {
      if (i) linhas.push(TR(larg.map(function (w) { return TC(P([], { after: 0 }), { w: w, semBorda: true, mar: { t: 0, b: 0, l: 0, r: 0 } }); })));
      const cel = [];
      for (let j = 0; j < colunas; j++) {
        if (j) cel.push(espaco(gap));
        cel.push(itens[i + j] ? celula(itens[i + j], wc) : espaco(wc));
      }
      linhas.push(TR(cel, false, { naoQuebrar: true }));
    }
    return TBL(larg, linhas);
  }

  function somarDias(iso, n) {
    const d = new Date(String(iso || U.todayISO()) + 'T12:00:00');
    d.setDate(d.getDate() + (parseInt(n, 10) || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ------------------------------------------------------------ montagem */

  /**
   * Monta o modelo do documento.
   * @param logo {w, h} dimensões do logotipo em pixels (para manter a proporção)
   * @returns {{papel, k, corpo, cabecalho, rodape}}
   */
  function montar(p, r, ctx, cliente, logo, sombras) {
    const emp = ctx.empresa;
    const textos = Object.assign({}, ctx.textos, p.textos || {});
    const prem = r.premissas;
    const papel = emp.papel === 'a4' ? { w: 11906, h: 16838 } : { w: 12240, h: 15840 };
    const k = (papel.w - 2880) / 9360;
    // off-grid: sem rede (sem conta, concessionária e créditos); o retorno, quando há, é contra o gerador a diesel
    const og = r.offgridAtivo && r.offgrid && r.offgrid.meses ? r.offgrid : null;
    const hib = r.hibridoAtivo && r.hibrido && !og;
    const arm = r.armazenamentoAtivo ? r.hibrido : null;
    const cen = r.cen;
    const temArm = !!(arm && cen && cen.n > 0);
    const temFV = r.incluiFV && r.kwp > 0;
    const conc = r.concessionaria ? r.concessionaria.nome : '';
    const nomeCliente = (cliente && cliente.nome) || 'Cliente';
    const cidadeUF = [r.cidade, r.uf].filter(Boolean).join(' / ');
    const inv = temFV ? r.inversor : null, mod = temFV ? r.modulo : null;
    const bat = arm ? arm.bateria : null;
    const H = r.fin.horizonte;
    const tf = r.tarifas;
    const tou = r.modalidade.id !== 'conv';
    const grupoA = r.grupo === 'A';
    let sec = 0;
    const projetos = r.projetos || [];
    // a seção de projetos realizados (quando houver) desloca o dimensionamento para o item 4
    const imagens = {};

    const vars = {
      empresa: emp.razao, empresaCurta: emp.nomeCurto || emp.razao, cidadeEmpresa: [emp.cidade, emp.uf].filter(Boolean).join('/'),
      registroTipo: emp.registroTipo || '', registro: emp.registro || '', concessionaria: og ? 'distribuidora' : (conc || 'concessionária'),
      inversor: inv ? inv.fabricante : '', modulo: mod ? mod.fabricante : '', bateria: bat ? bat.fabricante : '',
      fdg: U.fmt(r.fdg, 3), fdgIcone: r.fdgOk ? '✅' : '⚠️', cliente: nomeCliente, cidade: r.cidade || ''
    };
    vars.fdi = vars.fdg; vars.fdiIcone = vars.fdgIcone; // marcadores antigos em textos personalizados
    // off-grid: sem as menções à homologação e às normas da concessionária nos textos padrão da empresa
    const semRede = function (x) {
      return typeof x !== 'string' ? x : x.replace(/\s+e\s+homologa\S*\s+(na\s+|junto à\s+|da\s+)?\{concessionaria\}/gi, '')
        .replace(/,?\s*homologa\S*\s+(na\s+|junto à\s+|da\s+)?\{concessionaria\}/gi, '').replace(/\s+e\s+da\s+\{concessionaria\}/gi, '');
    };
    const t = function (x) { return substituir(og ? semRede(x) : x, vars); };
    const rs = function (v) { return 'R$' + U.fmt(v, Math.max(2, decimais(v))); };

    const b = [];
    const f = r.fin;
    const a1 = f.anos[0];
    const wTexto = Math.round(5943600 * k); // largura útil em EMU
    const abrir = function (texto, sub, quebra, topo) { tituloSecao(String(++sec), texto, sub, quebra, topo).forEach(function (n) { b.push(n); }); };
    // destaques: 1º ano ou, com o ECR incluído e cobrado a partir do 2º ano, o 1º ano com o encargo (C.anoReferencia)
    const aRef = C.anoReferencia(f) || a1;
    const refEcr = aRef !== a1;
    const ecoMesRef = refEcr ? aRef.economiaMes : f.economiaMes1;
    const ecoAnoRef = refEcr ? aRef.economiaMes * 12 : f.economiaAno1;
    const reducao = C.reducaoConta(aRef);
    const pct = Math.round(reducao * 100);
    const validoAte = U.dataBR(somarDias(p.data, p.validadeDias || emp.validadeDias || 5));
    const fone = String(emp.telefone || '').trim();
    const garantiaAnos = function (e) { return e && U.num(e.garantia) > 0 ? U.fmtSmart(U.num(e.garantia), 0) + ' anos' : 'conforme fabricante'; };
    const nomeEq = function (e) { return e ? [e.fabricante, e.modelo].filter(Boolean).join(' ') : ''; };
    const reais = function (v) { return U.brl(Math.round(v)).replace(/,00$/, ''); }; // valor arredondado, sem centavos
    const valorCurto = function (v) { return Math.abs(v) >= 1e6 ? 'R$ ' + U.fmt(v / 1e6, 2) + (Math.abs(v) < 2e6 ? ' milhão' : ' milhões') : reais(v); };
    const pags = r.pagamentos || [];
    const pFin = pags.filter(function (pg) { return !/cart/i.test(pg.label) && pg.prazo !== '1x'; })
      .sort(function (x, y) { return (parseInt(y.prazo, 10) || 0) - (parseInt(x.prazo, 10) || 0); })[0];
    const maxParcelas = pags.reduce(function (m, pg) { return Math.max(m, parseInt(pg.prazo, 10) || 1); }, 1);
    const comDiesel = !!(og && !f.semComparacao);
    const semRot = temFV ? 'Sem energia solar' : 'Sem o sistema';
    const comRot = temFV ? (temArm ? 'Com energia solar e baterias' : 'Com energia solar') : 'Com o sistema';
    const disp = r.disponibilidade;

    /* ---------- CAPA */
    const lc = encaixar(logo.w, logo.h, 2743200, 1371600);
    b.push(P(IMG('logo', lc.cx, lc.cy, 'Logotipo'), { before: 240, after: 300, jc: 'center' }));
    b.push(T('PROPOSTA DE ENERGIA SOLAR', { after: 100, jc: 'center' }, { b: true, color: DOURADO, sz: 20 }));
    const manchete = og ? ['Energia própria,', 'sem depender da rede']
      : (temFV && pct >= 30 ? ['Energia do sol,', 'conta de luz ' + pct + '% menor']
        : (temArm && !temFV ? ['Energia armazenada:', 'economia e segurança'] : ['Sua energia,', 'mais econômica']));
    b.push(P([R(manchete[0], { b: true, color: AZUL, sz: 54 })], { jc: 'center', after: 0 }));
    b.push(P([R(manchete[1], { b: true, color: '2563EB', sz: 54 })], { jc: 'center', after: 120 }));
    const tipoNome = og ? 'Sistema fotovoltaico off-grid (isolado, com baterias)' : (r.bessAtivo
      ? (temFV ? 'Sistema fotovoltaico + armazenamento (BESS)' : 'Sistema de armazenamento de energia (BESS)')
      : 'Sistema fotovoltaico ' + (hib ? 'híbrido (com baterias)' : 'conectado à rede'));
    const subt = tipoNome + ' · ' + [temFV ? U.kwp(r.kwp) + ' kWp' : '', temArm ? U.fmtSmart(arm.capInstalada, 2) + ' kWh' : ''].filter(Boolean).join(' + ');
    b.push(T(subt, { after: 160, jc: 'center' }, { color: CINZA, sz: 24 }));
    if (App.Arte) {
      const fx = App.Arte.faixaCapa();
      imagens.capa = fx.dataURL;
      b.push(P(IMG('capa', wTexto, Math.round(wTexto * fx.proporcao), 'Faixa da capa'), { before: 600, after: 0, jc: 'center' }));
    }
    const AZUL_CAPA = AZUL, CHIP = '2E4C9C', TXT_CLARO = 'DBEAFE';
    const celCapa = function (filhos, w, o) { return TC(filhos, Object.assign({ w: w, fill: AZUL_CAPA, borda: { sz: 4, cor: AZUL_CAPA }, mar: { t: 80, b: 80, l: 220, r: 160 } }, o || {})); };
    const chip = function (valor, rot, ouro) {
      return TC([T(valor, { after: 0 }, { b: true, color: ouro ? '1F2937' : BRANCO, sz: 30 }), T(rot, null, { color: ouro ? '3F2A00' : TXT_CLARO, sz: 16 })],
        { w: 2880, fill: ouro ? 'F6A81C' : CHIP, borda: { sz: 4, cor: ouro ? 'F6A81C' : CHIP }, mar: { t: 160, b: 160, l: 200, r: 120 } });
    };
    const vaoCapa = function (w) { return TC(P([], { after: 0 }), { w: w, fill: AZUL_CAPA, borda: { sz: 4, cor: AZUL_CAPA }, mar: { t: 0, b: 0, l: 0, r: 0 } }); };
    const chips = [];
    if (og) {
      chips.push(chip(U.fmtSmart(og.cargasDia, 1) + ' kWh/dia', 'energia para as cargas'), chip('≈ ' + U.fmtSmart(og.autonomiaDias, 1) + (og.autonomiaDias >= 1.95 ? ' dias' : ' dia'), 'de autonomia sem sol'));
      chips.push(chip(comDiesel ? reais(f.economiaMes1) : U.brl(r.total), comDiesel ? 'de diesel evitado por mês*' : 'investimento', true));
    } else {
      if (temFV) chips.push(chip(U.kwp(r.kwp) + ' kWp', 'potência'), chip('≈ ' + U.fmt(r.geracaoMensal, 0) + ' kWh', 'geração por mês'));
      if (temArm) chips.push(chip(U.fmtSmart(arm.capInstalada, 2) + ' kWh', 'armazenamento'));
      chips.splice(2);
      chips.push(chip(ecoMesRef > 0 ? reais(ecoMesRef) : U.brl(r.total), ecoMesRef > 0 ? 'economia por mês*' : 'investimento', true));
    }
    while (chips.length < 3) chips.unshift(chip(r.tecnologia ? r.tecnologia.split(' ')[0] : '—', 'tecnologia'));
    // grade: margem, destaque, vão, destaque, vão, destaque, margem (os vãos azuis separam os destaques)
    const LC = [180, 2880, 180, 2880, 180, 2880, 180];
    b.push(TBL(LC, [
      TR([celCapa([T('PREPARADA PARA', { before: 120, after: 0 }, { color: 'BFDBFE', sz: 18 }), T(nomeCliente, { after: 0 }, { b: true, color: BRANCO, sz: 48 }),
        T(cidadeUF || ' ', { after: 160 }, { color: TXT_CLARO, sz: 24 })], 9360, { span: 7 })]),
      TR([vaoCapa(180), chips[0], vaoCapa(180), chips[1], vaoCapa(180), chips[2], vaoCapa(180)]),
      TR([celCapa(P([], { after: 0 }), 9360, { span: 7, mar: { t: 60, b: 60, l: 0, r: 0 } })]),
      TR([celCapa(P([R('Nº ', { color: TXT_CLARO, sz: 18 }), R(p.numero, { b: true, color: BRANCO, sz: 18 })]), 3240, { span: 2 }),
        celCapa(P([R('Emitida em ', { color: TXT_CLARO, sz: 18 }), R(U.dataBR(p.data), { b: true, color: BRANCO, sz: 18 })]), 3060, { span: 2 }),
        celCapa(P([R('Válida até ', { color: TXT_CLARO, sz: 18 }), R(validoAte, { b: true, color: BRANCO, sz: 18 })]), 3060, { span: 3 })]),
      TR([celCapa([T('Responsável: ' + (emp.responsavel || emp.razao) + (fone ? ' · WhatsApp ' + fone : ''), { after: 20 }, { color: TXT_CLARO, sz: 18 }),
        (og ? comDiesel : ecoMesRef > 0) ? T(og ? '*comparado ao gerador a diesel no 1º ano, detalhado nas páginas seguintes' : (refEcr ? '*estimativa de ' + aRef.ano + ', já com o ECR, detalhada nas páginas seguintes' : '*estimativa do 1º ano, detalhada nas páginas seguintes'), { after: 160 }, { color: '93C5FD', sz: 15 }) : P([], { after: 160 })], 9360, { span: 7 })])
    ], { manterJunto: true }));
    b.push(T(emp.razao + '  │  CNPJ ' + emp.cnpj + (emp.registro ? '  │  ' + emp.registroTipo + ' ' + emp.registro : ''), { before: 160, jc: 'center', sectPr: 'capa' }, { color: CINZA, sz: 16 }));

    /* ---------- APRESENTAÇÃO */
    const nomeEmp = emp.nomeCurto || emp.razao;
    abrir('Apresentação da empresa', 'Quem vai cuidar do seu projeto, do primeiro contato à energia gerando.', sec > 0, sec === 0); // logo após a capa: já começa no alto da página
    b.push(T(t(textos.apresentacao), { after: 120 }, { sz: 21 }));
    const difs = (textos.diferenciais || []).filter(function (d) { return d && (d.titulo || d.texto); });
    if (difs.length) {
      b.push(subtitulo('Por que escolher a ' + nomeEmp));
      b.push(grade(difs, difs.length <= 4 && difs.length % 2 === 0 ? 2 : 3, function (d, w) {
        return TC([P([R(d.icone ? d.icone + '  ' : '', { sz: 24 }), R(t(d.titulo || ''), { b: true, color: AZUL, sz: 21 })], { after: 40 }), T(t(d.texto || ''), null, { color: '475569', sz: 17 })],
          { w: w, fill: 'F8FAFF', borda: { sz: 6, cor: 'DBEAFE' }, mar: { t: 140, b: 140, l: 180, r: 140 }, vAlign: 'top' });
      }));
    }
    if (emp.responsavel) {
      // cartão do responsável técnico: iniciais em destaque, cargo, registro e contato
      b.push(subtitulo('Quem cuida do seu projeto'));
      const nomes = String(emp.responsavel).trim().split(/\s+/);
      const iniciais = (nomes[0].charAt(0) + (nomes.length > 1 ? nomes[nomes.length - 1].charAt(0) : '')).toUpperCase();
      const resp = [T(emp.responsavel, { after: 20 }, { b: true, color: AZUL, sz: 26 }),
        T([emp.cargo || 'Responsável técnico', emp.registro ? emp.registroTipo + ' ' + emp.registro : ''].filter(Boolean).join(' · '), { after: 60 }, { color: '475569', sz: 19 }),
        T('Responsável pelo projeto, pela ART e pelo acompanhamento da instalação até a ligação do sistema.', { after: fone ? 40 : 0 }, { color: GRAFITE, sz: 18 })];
      if (fone) resp.push(T('WhatsApp ' + fone, null, { b: true, color: '15803D', sz: 19 }));
      b.push(TBL([1500, 7860], [TR([
        TC(T(iniciais, { jc: 'center' }, { b: true, color: BRANCO, sz: 48 }), { w: 1500, fill: AZUL, borda: { sz: 6, cor: AZUL }, mar: { t: 160, b: 160, l: 80, r: 80 }, vAlign: 'center' }),
        TC(resp, { w: 7860, fill: 'F8FAFF', borda: { sz: 6, cor: 'DBEAFE' }, mar: { t: 160, b: 160, l: 240, r: 160 } })
      ], false, { naoQuebrar: true })]));
    }
    b.push(vazio());


    /* ---------- PROJETOS REALIZADOS (portfólio: 2 fotos + ficha técnica por obra) */
    if (projetos.length) {
      abrir('Projetos realizados', null, true);
      if (textos.projetosIntro) b.push(T(t(textos.projetosIntro), { after: 60 }, { color: GRAFITE }));
      const rotSeg = {}, rotTipo = {};
      App.DEFAULTS.SEGMENTOS.forEach(function (x) { rotSeg[x.id] = x.label; });
      App.DEFAULTS.TIPOS_PROJETO.forEach(function (x) { rotTipo[x.id] = x.label; });
      const wFoto = Math.round(4500 * k * 635); // EMU (1 twip = 635 EMU), dentro da célula de 4.680
      projetos.forEach(function (pr, i) {
        const refs = ['proj' + (i + 1) + 'a', 'proj' + (i + 1) + 'b'];
        imagens[refs[0]] = pr.foto1.dataURL;
        imagens[refs[1]] = pr.foto2.dataURL;
        const local = [pr.cidade, pr.uf].filter(Boolean).join('/');
        const sub = [rotSeg[pr.segmento], rotTipo[pr.tipoSistema] ? 'Sistema ' + rotTipo[pr.tipoSistema] : '', pr.conclusao ? 'concluído em ' + pr.conclusao : '']
          .filter(Boolean).join(' · ');
        b.push(T(pr.titulo + (local ? ' — ' + local : ''), { keepNext: true, before: i ? 280 : 120, after: 20 }, { b: true, color: AZUL, sz: 22 }));
        if (sub) b.push(T(sub, { keepNext: true, after: 60 }, { color: CINZA, sz: 18 }));
        const foto = function (ref, f) {
          const cy = Math.round(wFoto * (f.w && f.h ? f.h / f.w : 0.75));
          return TC(P(IMG(ref, wFoto, cy, 'Foto do projeto ' + (i + 1)), { jc: 'center', keepNext: true }),
            { w: 4680, span: 2, semBorda: true, mar: { t: 40, b: 40, l: 60, r: 60 } });
        };
        const kwpP = U.num(pr.potenciaKwp), ger = U.num(pr.geracaoMes), eco = U.num(pr.economiaMes), red = U.num(pr.reducaoPct);
        const ficha = [];
        if (kwpP > 0) ficha.push(['Potência instalada', U.kwp(kwpP) + ' kWp']);
        if (ger > 0) ficha.push(['Geração média', U.fmt(ger, 0) + ' kWh/mês']);
        if (pr.modulos) ficha.push(['Módulos', pr.modulos]);
        if (pr.inversor) ficha.push(['Inversor', pr.inversor]);
        if (pr.armazenamento) ficha.push(['Armazenamento', pr.armazenamento]);
        if (pr.estrutura) ficha.push(['Estrutura', pr.estrutura]);
        if (eco > 0) ficha.push(['Economia média', U.brl(eco) + '/mês']);
        if (red > 0) ficha.push(['Redução da conta', U.fmtSmart(red, 1) + '%']);
        if (ger > 0) ficha.push(['CO₂ evitado', U.fmtSmart(ger * 12 * prem.fatorCO2 / 1000, 1) + ' t/ano']);
        const linhasP = [TR([foto(refs[0], pr.foto1), foto(refs[1], pr.foto2)], false, { naoQuebrar: true })];
        const nLin = Math.ceil(ficha.length / 2);
        for (let j = 0; j < nLin; j++) {
          // keepNext nas linhas que não são a última: o Word mantém o cartão inteiro na mesma página
          const po = j < nLin - 1 ? { keepNext: true } : null;
          const fill = j % 2 === 0 ? ZEBRA : BRANCO;
          const cel = [];
          [ficha[2 * j], ficha[2 * j + 1]].forEach(function (d) {
            cel.push(TC(d ? T(d[0], po, { b: true, sz: 18 }) : P([], po), { w: 2100, fill: fill }),
              TC(d ? T(d[1], po, { sz: 18 }) : P([], po), { w: 2580, fill: fill }));
          });
          linhasP.push(TR(cel, false, { naoQuebrar: true }));
        }
        b.push(TBL([2100, 2580, 2100, 2580], linhasP, { manterJunto: true }));
        if (pr.descricao) b.push(T(pr.descricao, { before: 40, after: 40 }, { i: true, color: GRAFITE, sz: 18 }));
      });
      b.push(vazio());
    }


    /* ---------- PASSO A PASSO (cronograma em linha do tempo ilustrada; entra quando ligado em Configurações › Textos padrão) */
    const etapas = (textos.cronograma || []).filter(function (c) { return c && (c.etapa || c.prazo) && !(og && /homolog|medidor|concession/i.test(c.etapa + ' ' + c.prazo)); })
      .map(function (c) { return { etapa: t(c.etapa), prazo: t(c.prazo) }; });
    const comPassos = etapas.length > 0 && !!textos.passoNaProposta;
    if (comPassos) {
      abrir('Passo a passo', null, true);
      if (textos.passoIntro) b.push(T(t(textos.passoIntro), { keepNext: true, after: 100 }, { color: GRAFITE }));
      const pa = App.Passos.imagem(etapas);
      imagens.passos = pa.dataURL;
      const tp = encaixar(1000, Math.round(1000 * pa.proporcao), Math.round(5943600 * k), Math.round(7600000 * k));
      b.push(P(IMG('passos', tp.cx, tp.cy, 'Passo a passo do projeto'), { after: 120, jc: 'center' }));
      b.push(vazio());
    }


    /* ---------- COMO FUNCIONA */
    if (temFV) {
      abrir('Como a energia solar funciona' + (cliente && /empresa|comerc|indus/i.test(r.classe || '') ? ' no seu negócio' : ' na sua casa'),
        'Simples, silencioso e automático: você não precisa fazer nada no dia a dia.', true);
      if (App.Arte) {
        const il = App.Arte.comoFunciona({ bateria: temArm, offgrid: !!og });
        imagens.comoFunciona = il.dataURL;
        b.push(P(IMG('comoFunciona', wTexto, Math.round(wTexto * il.proporcao), 'Como funciona'), { after: 120, jc: 'center' }));
      }
      const passosCF = og ? [
        ['Painéis no telhado', 'captam a luz do sol e produzem energia elétrica (corrente contínua).'],
        ['O inversor off-grid', 'transforma essa energia na corrente alternada dos aparelhos e controla a carga das baterias.'],
        ['De dia', 'a energia do sol abastece a casa e o que sobra carrega as baterias.'],
        ['À noite e em dias nublados', 'as baterias fornecem a energia — por até ' + U.fmtSmart(og.autonomiaDias, 1) + ' dia(s) sem sol, sem rede e sem gerador.']
      ] : [
        ['Painéis no telhado', 'captam a luz do sol e produzem energia elétrica (corrente contínua).'],
        [r.micro ? 'Os microinversores' : 'O inversor', 'transforma' + (r.micro ? 'm' : '') + ' essa energia na corrente alternada que os aparelhos usam.'],
        ['Você usa primeiro', 'a energia do sol, no mesmo momento em que ela é produzida.'],
        ['O que sobra vai para a rede', 'e o medidor bidirecional registra como crédito em kWh.'],
        ['À noite e em dias nublados', 'você usa a rede, e os créditos abatem a sua conta.']
      ];
      if (temArm && !og) passosCF.push(['As baterias', 'guardam energia para usar à noite e mantêm as cargas essenciais funcionando na falta de energia.']);
      b.push(TBL([520, 8840], passosCF.map(function (x, i) {
        return TR([TC(T(String(i + 1), { jc: 'center' }, { b: true, color: '1F2937', sz: 20 }), { w: 520, fill: 'F6A81C', borda: { sz: 18, cor: BRANCO } }),
          TC(P([R(x[0] + ' ', { b: true }), R(x[1])]), { w: 8840, semBorda: true, mar: { t: 50, b: 50, l: 160, r: 60 } })]);
      })));
      b.push(subtitulo('Por que vale a pena para você'));
      const benef = [];
      if (og) {
        benef.push(['🔌', 'Energia onde a rede não chega', 'O sistema atende ' + U.fmtSmart(og.cargasDia, 1) + ' kWh por dia das suas cargas, o ano todo, sem conta de luz.']);
        benef.push(['🔋', U.fmtSmart(og.autonomiaDias, 1) + ' dia(s) de autonomia', 'As baterias seguram a casa nos dias nublados e à noite.']);
        if (comDiesel) benef.push(['⛽', 'Sem diesel e sem barulho', 'Evita cerca de ' + U.fmt(f.litrosAno, 0) + ' litros de diesel por ano, o abastecimento e a manutenção do gerador.']);
        if (f.co2t > 0) benef.push(['🌱', U.fmt(f.co2t, 0) + ' t de CO₂ evitadas', 'Energia limpa no lugar do diesel ao longo de ' + H + ' anos.']);
        benef.push(['🛡️', 'Sem reajuste de tarifa', 'A energia é sua: não depende de concessionária nem do preço do combustível.']);
        benef.push(['📱', 'Acompanhamento no celular', 'Veja a geração e a carga das baterias pelo aplicativo do inversor.']);
      }
      if (pct > 0 && !og) benef.push(['💰', 'Conta ' + pct + '% menor', 'De ' + valorCurto(aRef.contaSem) + ' para cerca de ' + valorCurto(aRef.contaCom) + ' por mês ' + (refEcr ? 'em ' + aRef.ano + ', já com o ECR.' : 'no primeiro ano.')]);
      if (!og) {
      benef.push(['🛡️', 'Proteção contra reajustes', 'A energia que você produz não sofre os aumentos anuais da tarifa.']);
      benef.push(['🏠', 'Imóvel valorizado', 'Um sistema solar é um diferencial na venda ou na locação do imóvel.']);
      if (f.co2t > 0) benef.push(['🌱', U.fmt(f.co2t, 0) + ' t de CO₂ evitadas', 'Energia limpa e renovável ao longo dos ' + H + ' anos de operação.']);
      if (temArm) benef.push(['🔋', 'Energia na falta de luz', 'As cargas essenciais continuam funcionando durante as quedas da rede.']);
      benef.push(['📱', 'Acompanhamento no celular', 'Veja a geração em tempo real pelo aplicativo do inversor.']);
      if (pFin && ecoMesRef > pFin.parcela) benef.push(['💳', 'Pagamento que cabe no bolso', 'No financiamento em ' + pFin.prazo + ', a parcela é menor que a economia do mês.']);
      }
      b.push(grade(benef.slice(0, 6), 2, function (x, w) {
        return TC([P([R(x[0] + '  ', { sz: 24 }), R(x[1], { b: true, sz: 21 })], { after: 30 }), T(x[2], null, { color: '475569', sz: 17 })],
          { w: w, fill: BRANCO, borda: { sz: 6, cor: 'E2E8F0' }, mar: { t: 120, b: 120, l: 180, r: 140 }, vAlign: 'top' });
      }));
    }


    /* ---------- SEU SISTEMA */
    if (temFV) {
      abrir('Seu sistema solar', og
        ? 'Dimensionado para atender sozinho ' + U.fmtSmart(og.demandaDiaMax, 1) + ' kWh por dia, inclusive no mês de menor sol (' + C.MESES_CURTOS[og.mesCritico] + ')' + (cidadeUF ? ', em ' + cidadeUF.replace(' / ', '/') : '') + '.'
        : 'Dimensionado para o seu consumo médio de ' + U.fmt(r.consumoMedio, 0) + ' kWh/mês' + (cidadeUF ? ' em ' + cidadeUF.replace(' / ', '/') : '') + '.', true);
      const faixa = og
        ? [[U.kwp(r.kwp) + ' kWp', 'potência'], [r.nModulos + ' × ' + (mod ? U.fmtSmart(mod.potencia, 0) : '') + ' Wp', 'módulos'],
          [U.fmtSmart(og.capInstalada, 2) + ' kWh', 'em baterias'], ['≈ ' + U.fmtSmart(og.autonomiaDias, 1) + ' dia(s)', 'de autonomia'], ['≈ ' + U.fmt(r.area, 0) + ' m²', 'de telhado']]
        : [[U.kwp(r.kwp) + ' kWp', 'potência'], [r.nModulos + ' × ' + (mod ? U.fmtSmart(mod.potencia, 0) : '') + ' Wp', 'módulos'],
          [U.fmt(r.geracaoMensal, 0) + ' kWh', 'geração média/mês'], [U.fmt(r.cobertura * 100, 0) + '%', 'do seu consumo'], ['≈ ' + U.fmt(r.area, 0) + ' m²', 'de telhado']];
      b.push(TBL([1872, 1872, 1872, 1872, 1872], [TR(faixa.map(function (x) {
        return TC([T(x[0], { jc: 'center', after: 0 }, { b: true, color: BRANCO, sz: 24 }), T(x[1], { jc: 'center' }, { color: 'BFDBFE', sz: 16 })],
          { w: 1872, fill: AZUL, borda: { sz: 6, cor: '3557A6' }, mar: { t: 140, b: 140, l: 60, r: 60 } });
      }), false, { naoQuebrar: true })]));
      b.push(subtitulo('Geração estimada mês a mês'));
      b.push(P(IMG('grafico', Math.round(5524500 * k), Math.round(5524500 * 772 / 1800 * k), 'Grafico'), { after: 60, jc: 'center' }));
      b.push(T(og ? 'O sistema foi dimensionado pelo mês de menor sol (' + C.MESES_CURTOS[og.mesCritico] + '): mesmo nele a geração cobre a demanda com folga para recarregar as baterias. ' +
          'Nos outros meses sobra energia, que fica sem uso (não há rede para receber créditos).'
        : 'Nos meses de inverno o sol é mais fraco e a geração cai um pouco; os créditos dos meses de maior geração compensam essa diferença.', { after: 60 }, { color: CINZA, sz: 17 }));
      b.push(subtitulo('Equipamentos'));
      const eqs = [];
      if (mod) eqs.push(['⚡', 'Módulos fotovoltaicos', r.nModulos + ' × ' + nomeEq(mod) + ' (' + U.fmtSmart(mod.potencia, 0) + ' Wp' + (mod.tecnologia ? ', ' + String(mod.tecnologia).toLowerCase() : '') + ')', C.garantiaModulo(mod)]);
      if (inv) eqs.push(['🔌', r.micro ? 'Microinversores' : (og ? 'Inversor off-grid' : (hib ? 'Inversor híbrido' : 'Inversor')), (r.nInversores > 1 ? r.nInversores + ' × ' : '') + nomeEq(inv) + ' · ' + C.specInversor(inv), garantiaAnos(inv)]);
      if (temArm && bat) eqs.push(['🔋', r.bessAtivo ? 'Armazenamento (BESS)' : 'Baterias', cen.n + ' × ' + nomeEq(bat) + ' — ' + U.fmtSmart(arm.capInstalada, 2) + ' kWh', garantiaAnos(bat)]);
      eqs.push(['🏗️', 'Estrutura de fixação', r.estruturaTexto || 'Conforme o tipo de telhado', 'conforme fabricante']);
      eqs.push(['📱', 'Monitoramento', r.monitoramento, 'acompanhe a geração pelo celular']);
      b.push(grade(eqs, 2, function (x, w) {
        return TC([P([R(x[0] + '  ', { sz: 22 }), R(x[1], { b: true, sz: 21 })], { after: 30 }), T(x[2], { after: 30 }, { color: '374151', sz: 17 }),
          T((x[0] === '📱' ? '' : 'Garantia: ') + x[3], null, { b: true, color: '15803D', sz: 16 })],
        { w: w, fill: 'F8FAFF', borda: { sz: 6, cor: 'DBEAFE' }, mar: { t: 120, b: 120, l: 180, r: 140 }, vAlign: 'top' });
      }));
      b.push(P([R('Entenda os termos: ', { b: true, color: '475569', sz: 17 }), R('kWp — potência máxima dos módulos em condições de teste (sol forte e temperatura padrão).  kWh — quantidade de energia' + (og ? ' que os aparelhos consomem.' : ': é a unidade que aparece na sua conta de luz.'), { color: '475569', sz: 17 })],
        { left: { sz: 18, space: 6, color: 'F6A81C' }, shd: 'F8FAFC', before: 200, after: 80 }));
    }

    /* ---------- AS SOMBRAS NO SEU TELHADO (estudo em 3D, quando a proposta mostra a página; as imagens vêm de App.Telhado3D.fotos) */
    const t3 = temFV && r.telhado3d && !r.telhado3d.ignorado ? r.telhado3d : null;
    if (t3 && t3.pagina && sombras) {
      const est = t3.est, larg = Math.round(9360 * 635 * k), wh = Math.round(2960 * 635 * k), onde = [est.local.cidade, est.local.uf].filter(Boolean).join('/');
      const ganho = est.arr === 'melhor' && t3.outra > 0 && t3.fator > t3.outra * 1.01 ? r.kwp * r.hsp * 365 * t3.prSemSombra * (t3.fator - t3.outra) : 0;
      const nenhuma = t3.perda < 0.0005, noMelhor = est.arr === 'melhor' || (t3.outra > 0 && t3.outra <= t3.fator * 1.01);
      abrir('As sombras no seu telhado', 'Simulação em 3D com o sol' + (onde ? ' de ' + onde : ' da sua região') + ' nos 365 dias do ano.', true);
      imagens.telhado3d = sombras.telhado;
      b.push(P(IMG('telhado3d', larg, Math.round(larg * 800 / 1650), 'Telhado em 3D com o sol do ano'), { after: 60, jc: 'center', keepNext: true }));
      b.push(T('Quanto mais claro o telhado, mais sol ele recebe no ano.' + (noMelhor ? ' Os módulos ficam onde o sistema gera mais.' : ''), { after: 200 }, { color: CINZA, sz: 18 }));
      const cartoes3 = [
        { rot: 'Perda por sombra no ano', valor: nenhuma ? 'Nenhuma' : U.fmt(t3.perda * 100, 1) + '%', sub: nenhuma ? 'os módulos ficam livres de sombra' : 'já descontada nesta proposta', tom: t3.perda < 0.08 ? 'verde' : 'ouro' },
        { rot: nenhuma ? 'Geração neste telhado' : 'Geração com as sombras', valor: U.fmt(r.geracaoMensal, 0) + ' kWh', sub: 'por mês, em média' }
      ];
      if (ganho) cartoes3.push({ rot: 'Ganho pela posição escolhida', valor: '+ ' + U.fmt(ganho, 0) + ' kWh', sub: 'por ano, comparado ao meio do telhado', tom: 'verde' });
      b.push(grade(cartoes3, cartoes3.length, cartao));
      b.push(subtitulo('O telhado em 21 de ' + (sombras.dia > 200 ? 'dezembro' : 'junho') + ', quando as sombras são mais longas', 280));
      b.push(TBL([2960, 240, 2960, 240, 2960], [TR(sombras.horas.reduce(function (l, x, i) {
        const ref = 'sombra3d' + i;
        imagens[ref] = x.img;
        if (i) l.push(espaco(240));
        l.push(TC([P(IMG(ref, wh, Math.round(wh * 560 / 780), 'Sombras às ' + x.hora + 'h'), { after: 40, jc: 'center' }),
          P([R(x.hora + 'h  ', { b: true, color: AZUL, sz: 20 }), R(x.n ? x.n + (x.n > 1 ? ' módulos' : ' módulo') + ' com sombra' : 'nenhum módulo com sombra', { color: '475569', sz: 17 })], { jc: 'center', after: 0 })],
        { w: 2960, semBorda: true, mar: { t: 0, b: 0, l: 0, r: 0 } }));
        return l;
      }, []), false, { naoQuebrar: true })]));
      b.push(T(App.Telhado.frase(est, r.micro), { before: 240, after: 0 }, { color: GRAFITE }));
    }

    /* ---------- BATERIAS E AUTONOMIA (off-grid) */
    if (temArm && og) {
      abrir('Baterias e autonomia', 'A energia do dia guardada para a noite e para os dias sem sol.', true);
      b.push(T('O banco de baterias guarda a energia do sol para a noite e para os dias nublados: com ' + cen.n + ' × ' + nomeEq(bat) + ' (' + U.fmtSmart(arm.capInstalada, 2) + ' kWh, ' +
        U.fmtSmart(arm.capUtil, 2) + ' kWh úteis), a casa funciona por até ' + U.fmtSmart(og.autonomiaDias, 1) + ' dia(s) seguidos sem sol. O sistema não depende da rede elétrica.', { after: 80 }, { color: GRAFITE }));
      b.push(vazio());
      if (r.ogDemanda === 'cargas' && arm.cargas.length) {
        const colsO = [{ t: 'Carga', w: 3560 }, { t: 'Qtd.', w: 800, jc: 'center' }, { t: 'Potência (W)', w: 1500, jc: 'right' }, { t: 'Uso por dia (h)', w: 1500, jc: 'center' }, { t: 'Energia por dia (Wh)', w: 2000, jc: 'right' }];
        const linO = arm.cargas.map(function (c) { return [c.descricao + (c.motor ? ' (motor)' : ''), U.fmtSmart(c.qtd, 2), U.fmt(c.potTotal, 0), U.fmtSmart(c.horas, 1), U.fmt(c.energia, 0)]; });
        const totO = [{ t: 'Total', b: true }, '', { t: U.fmt(arm.potCargasSoma, 0), b: true }, '', { t: U.fmt(og.cargasDia * 1000, 0), b: true }];
        totO.fundo = DESTAQUE;
        linO.push(totO);
        b.push(tabela(colsO, linO, { sz: 19 }));
        b.push(vazio());
      } else {
        b.push(T('Demanda considerada: ' + U.fmt(r.consumoMedio, 0) + ' kWh por mês (' + U.fmtSmart(og.cargasDia, 2) + ' kWh por dia), com até ' + U.fmtSmart(arm.potCargas / 1000, 2) + ' kW ligados ao mesmo tempo.', { after: 80 }, { color: GRAFITE }));
      }
      b.push(subtitulo('Energia do sol × demanda, mês a mês (por dia)'));
      const colsB = [{ t: 'Mês', w: 1560 }, { t: 'Sol (HSP)', w: 1700, jc: 'right' }, { t: 'Geração (kWh)', w: 2100, jc: 'right' }, { t: 'Demanda (kWh)', w: 2100, jc: 'right' }, { t: 'Cobertura', w: 1900, jc: 'right' }];
      const linB = og.meses.map(function (m) {
        const l = [C.MESES_CURTOS[m.mes] + (m.mes === og.mesCritico ? ' (menor sol)' : ''), U.fmtSmart(m.hsp, 2), U.fmtSmart(m.geracaoDia, 1), U.fmtSmart(m.demandaDia, 1), U.fmt(m.cobertura * 100, 0) + '%'];
        if (m.mes === og.mesCritico) l.fundo = DESTAQUE;
        return l;
      });
      b.push(tabela(colsB, linB, { sz: 18 }));
      const resumoOg = ['Recarga: no mês de menor sol, o excedente repõe a autonomia em cerca de ' + (og.diasRecarga != null ? U.fmt(og.diasRecarga, 0) + ' dias' : '—') + '.'];
      if (cen.vidaArmAnos) resumoOg.push('Vida estimada das baterias: ≈ ' + U.fmt(cen.vidaArmAnos, 0) + ' anos' + (r.trocaBateria ? ' (troca prevista em ' + (r.anoBase + r.trocaBateria.ano - 1) + ')' : '') + '.');
      b.push(T('🔋 ' + resumoOg.join(' '), { left: { sz: 12, space: 4, color: AZUL }, shd: DESTAQUE, before: 80, after: 80 }, { color: AZUL }));
      b.push(vazio());
    }

    /* ---------- ARMAZENAMENTO */
    if (temArm && !og) {
      const backupCen = cen.id === 'backup';
      abrir('Armazenamento de energia' + (backupCen && arm.cargas.length ? ' e cargas críticas' : (r.bessAtivo ? ' (BESS)' : '')), null, true);
      let txt;
      if (backupCen) {
        txt = 'O sistema ' + (hib ? 'híbrido' : 'de armazenamento') + ' mantém as cargas críticas abaixo em funcionamento durante interrupções no fornecimento' +
          (conc ? ' da ' + conc : '') + ', utilizando o ' + (r.bessAtivo ? 'BESS' : 'banco de baterias') + (temFV ? ' e a geração fotovoltaica.' : '.');
      } else if (cen.id === 'ponta') {
        txt = tou
          ? 'O armazenamento carrega fora do horário de ponta' + (temFV ? ' (preferencialmente com o excedente solar)' : '') + ' e descarrega nos dias úteis durante a ponta (' +
            U.fmtSmart(prem.armazenamento.duracaoPonta, 1) + ' h), quando a energia custa ' + rs(tf.ponta) + '/kWh contra ' + rs(tf.fp) + '/kWh fora de ponta.'
          : 'Fora dos períodos de falta, as baterias armazenam a energia excedente do dia para uso noturno, reduzindo a energia injetada na rede' +
            (arm.cargas.length ? ', e mantêm reservados ' + U.fmtSmart(arm.reservaUtil, 2) + ' kWh para as cargas críticas em caso de falta de energia.' : '.');
      } else {
        const kw = cen.fin.reducaoKW1;
        txt = 'O armazenamento corta os picos de demanda em até ' + U.fmtSmart(kw, 1) + ' kW, reduzindo a demanda faturada' +
          (r.cenariosConfig.picos.readequar !== false ? ' e permitindo readequar a demanda contratada' : '') + ', além de evitar multas de ultrapassagem.';
      }
      // a ciclagem na tarifa convencional já menciona a reserva para as cargas críticas
      if (!backupCen && arm.cargas.length && !(cen.id === 'ponta' && !tou)) txt += ' Em caso de falta de energia, o sistema também pode alimentar as cargas críticas listadas.';
      b.push(T(txt, { after: 80 }, { color: GRAFITE }));
      b.push(vazio());
      if (arm.cargas.length) {
        const cargasCols = [{ t: 'Carga crítica', w: 3560 }, { t: 'Qtd.', w: 800, jc: 'center' }, { t: 'Potência (W)', w: 1500, jc: 'right' },
          { t: 'Uso no backup (h)', w: 1500, jc: 'center' }, { t: 'Energia (Wh)', w: 2000, jc: 'right' }];
        const cargasLin = arm.cargas.map(function (c) {
          return [c.descricao + (c.motor ? ' (motor)' : ''), U.fmtSmart(c.qtd, 2), U.fmt(c.potTotal, 0), U.fmtSmart(c.horas, 1), U.fmt(c.energia, 0)];
        });
        const tot = [{ t: 'Total', b: true }, '', { t: U.fmt(arm.potCargas, 0), b: true }, '', { t: U.fmt(arm.energiaBackup, 0), b: true }];
        tot.fundo = DESTAQUE;
        cargasLin.push(tot);
        b.push(tabela(cargasCols, cargasLin, { sz: 19 }));
        b.push(vazio());
      }
      // resumo para o cliente; os parâmetros técnicos do banco ficam no painel da proposta
      const resumoArm = [];
      if (bat) {
        resumoArm.push((r.bessAtivo ? 'Sistema de armazenamento: ' : 'Banco de baterias: ') + cen.n + ' × ' + [bat.fabricante, bat.modelo].filter(Boolean).join(' ') +
          ' — ' + U.fmtSmart(arm.capInstalada, 2) + ' kWh (' + U.fmtSmart(arm.capUtil, 2) + ' kWh úteis).');
      }
      if (arm.cargas.length && arm.autonomiaEstimada != null) resumoArm.push('Autonomia estimada de ≈ ' + U.fmtSmart(arm.autonomiaEstimada, 1) + ' h com as cargas listadas.');
      if (cen.fin.reducaoKW1) resumoArm.push('Redução de demanda de ' + U.fmtSmart(cen.fin.reducaoKW1, 1) + ' kW.');
      if (resumoArm.length) b.push(T('🔋 ' + resumoArm.join(' '), { left: { sz: 12, space: 4, color: AZUL }, shd: DESTAQUE, after: 80 }, { color: AZUL }));
      b.push(vazio());
    }


    /* ---------- COMPARATIVO DE CENÁRIOS */
    if (r.comparar) {
      const av = r.cenariosAvaliados;
      const rec = r.recomendacao;
      abrir('Comparativo de cenários', null, false);
      b.push(T(t(textos.cenariosIntro), { after: 80 }, { color: GRAFITE }));
      b.push(vazio());
      const wL = 2360;
      const wC = Math.floor((9360 - wL) / av.length);
      const cols = [{ t: 'Indicador', w: 9360 - wC * av.length }].concat(av.map(function (c) {
        const ehRec = rec && rec.id === c.id;
        return { t: c.nome + (ehRec ? ' ✅' : ''), w: wC, jc: 'center', fill: ehRec ? VERDE : null };
      }));
      const linha = function (rot, fn, negrito) {
        return [{ t: rot, b: true }].concat(av.map(function (c) {
          const ehRec = rec && rec.id === c.id;
          return { t: fn(c), jc: 'center', b: negrito || ehRec, color: ehRec ? VERDE : null, fill: ehRec ? 'DCFCE7' : null };
        }));
      };
      const tirTxt = function (f) { return f.tir != null ? U.fmt(f.tir * 100, 1) + '% a.a.' : (f.tirAcima ? '> 1.000% a.a.' : '—'); };
      const lin = [
        linha('Sistema FV', function (c) { return c.incluirFV && r.kwp ? U.kwp(r.kwp) + ' kWp' : '—'; }),
        linha('Armazenamento', function (c) { return c.n ? U.fmtSmart(c.capInstalada, 2) + ' kWh / ' + U.fmtSmart(c.potencia, 1) + ' kW' : '—'; }),
        linha('Investimento', function (c) { return U.brl(c.investimento); }, true),
        linha('Benefício no ano 1', function (c) { return U.brl(c.fin.beneficioAno1); }),
        linha('Payback simples', function (c) { return U.anosMeses(c.fin.paybackSimples); }),
        linha('Payback descontado', function (c) { return U.anosMeses(c.fin.paybackDescontado); }),
        linha('VPL ' + H + ' anos', function (c) { return U.brl(c.fin.vpl); }, true),
        linha('TIR', function (c) { return tirTxt(c.fin); }),
        linha('Autonomia em falta de energia', function (c) { return c.metricas && c.metricas.autonomiaH ? '≈ ' + U.fmtSmart(c.metricas.autonomiaH, 1) + ' h' : '—'; }),
        linha('Redução de demanda', function (c) { return c.fin.reducaoKW1 ? U.fmtSmart(c.fin.reducaoKW1, 1) + ' kW' : '—'; }),
        linha('Energia deslocada (ano 1)', function (c) { return c.fin.kwhDeslocadosAno1 ? U.fmt(c.fin.kwhDeslocadosAno1, 0) + ' kWh' : '—'; })
      ];
      b.push(tabela(cols, lin, { sz: 18 }));
      b.push(vazio());
      if (rec) {
        b.push(P([R('✅ Recomendação: ' + rec.nome, { b: true, color: VERDE, sz: 22 }),
          R('\n' + rec.motivos.map(function (m) { return '• ' + m; }).join('\n'), { color: '14532D', sz: 19 })],
        { left: { sz: 18, space: 6, color: '16A34A' }, shd: 'F0FDF4', after: 80 }));
      }
      const outros = r.cenarios.filter(function (c) { return c.ativo && !c.aplicavel; });
      if (outros.length) {
        b.push(T('Cenários não aplicáveis: ' + outros.map(function (c) { return c.nome + ' — ' + c.motivoNA; }).join(' | '), { after: 80 }, { color: CINZA, sz: 18 }));
      }
      b.push(T(rec && cen && rec.id !== cen.id
        ? 'Por opção do cliente, as seções seguintes detalham o cenário "' + cen.nome + '".'
        : 'As seções seguintes detalham o cenário recomendado.', { after: 80 }, { color: GRAFITE, sz: 18 }));
      b.push(vazio());
    }


    /* ---------- SEU INVESTIMENTO E RETORNO (valor, retorno, saldo acumulado, formas de pagamento e validade) */
    abrir('Seu investimento e retorno', og && !comDiesel ? 'Quanto você investe, o custo da energia e as formas de pagamento.' : 'Quanto você investe, em quanto tempo o valor volta e as formas de pagamento.', true);
    const geracao25 = f.anos.reduce(function (s0, a) { return s0 + (a.geracao || 0); }, 0);
    const cartoesInv = og ? [
      { rot: 'Investimento', valor: U.brl(r.total), sub: maxParcelas > 1 ? 'à vista ou parcelado em até ' + maxParcelas + 'x' : 'à vista' },
      comDiesel ? { rot: 'O investimento volta em', valor: f.paybackSimples != null ? U.anosMeses(f.paybackSimples) : 'mais de ' + H + ' anos', sub: 'comparado ao gerador a diesel', tom: 'ouro' }
        : { rot: 'Energia para as cargas', valor: U.fmtSmart(og.cargasDia, 1) + ' kWh/dia', sub: '≈ ' + U.fmt(r.consumoMedio, 0) + ' kWh por mês', tom: 'ouro' },
      comDiesel ? { rot: 'Diesel evitado no 1º ano', valor: valorCurto(f.economiaAno1), sub: '≈ ' + U.fmt(f.litrosAno, 0) + ' litros · ' + valorCurto(f.economiaMes1) + ' por mês', tom: 'verde' }
        : { rot: 'Autonomia', valor: '≈ ' + U.fmtSmart(og.autonomiaDias, 1) + ' dia(s)', sub: 'sem sol, só com as baterias', tom: 'verde' },
      comDiesel ? { rot: 'Rentabilidade (TIR)', valor: f.tir != null ? U.fmt(f.tir * 100, 1) + '% a.a.' : (f.tirAcima ? 'acima de 1.000% a.a.' : '—'), sub: 'a ' + (prem.tmaNome || 'SELIC') + ' está em ' + U.fmt(prem.tma * 100, 2) + '% a.a.', tom: 'verde' }
        : { rot: 'Banco de baterias', valor: U.fmtSmart(og.capInstalada, 2) + ' kWh', sub: U.fmtSmart(og.capUtil, 2) + ' kWh úteis' },
      comDiesel ? { rot: 'Economia em ' + H + ' anos', valor: valorCurto(f.economiaTotal), sub: 'diesel evitado menos a troca das baterias · reajuste de ' + U.fmtSmart(prem.offgrid.reajusteDiesel * 100, 1) + '% ao ano' }
        : { rot: 'Potência', valor: U.kwp(r.kwp) + ' kWp', sub: r.nModulos + ' módulos' },
      geracao25 > 0
        ? { rot: 'Custo da sua energia', valor: U.brl(r.total / geracao25) + '/kWh', sub: comDiesel ? 'contra ' + U.brl(f.custoKwhDiesel) + '/kWh do diesel hoje' : 'investimento ÷ energia em ' + H + ' anos' }
        : { rot: 'Garantia das baterias', valor: garantiaAnos(bat), sub: 'pelo fabricante' }
    ] : [
      { rot: 'Investimento', valor: U.brl(r.total), sub: maxParcelas > 1 ? 'à vista ou parcelado em até ' + maxParcelas + 'x' : 'à vista' },
      { rot: 'O investimento volta em', valor: f.paybackSimples != null ? U.anosMeses(f.paybackSimples) : 'mais de ' + H + ' anos', sub: 'depois disso, a economia é lucro', tom: 'ouro' },
      { rot: refEcr ? 'Economia em ' + aRef.ano : 'Economia no 1º ano', valor: valorCurto(ecoAnoRef), sub: '≈ ' + valorCurto(ecoMesRef) + ' por mês' + (refEcr ? ', já com o ECR' : ''), tom: 'verde' },
      { rot: 'Rentabilidade (TIR)', valor: f.tir != null ? U.fmt(f.tir * 100, 1) + '% a.a.' : (f.tirAcima ? 'acima de 1.000% a.a.' : '—'), sub: 'a ' + (prem.tmaNome || 'SELIC') + ' está em ' + U.fmt(prem.tma * 100, 2) + '% a.a.', tom: 'verde' },
      { rot: 'Economia em ' + H + ' anos', valor: valorCurto(f.economiaTotal), sub: (r.total > 0 ? U.fmt(f.economiaTotal / r.total, 1) + ' vezes o valor investido · ' : '') + 'reajuste de ' + U.fmtSmart(prem.inflacaoTarifa * 100, 1) + '% ao ano' },
      temFV && geracao25 > 0
        ? { rot: 'Custo da sua energia solar', valor: U.brl(r.total / geracao25) + '/kWh', sub: 'contra ' + U.brl(r.tarifa) + '/kWh da ' + (conc || 'concessionária') }
        : { rot: 'Valor presente líquido (VPL)', valor: valorCurto(f.vpl), sub: 'em ' + H + ' anos, descontado pela ' + (prem.tmaNome || 'SELIC') }
    ];
    cartoesInv.forEach(function (c) { c.sz = 28; });
    b.push(grade(cartoesInv, 3, cartao));
    // a rentabilidade do sistema ao lado das aplicações financeiras, com as taxas do Banco Central do dia (BrasilAPI)
    const mer = ctx.mercado, cmpInv = mer && App.BrasilAPI && (mer.cdi > 0 || mer.selic > 0) ? App.BrasilAPI.comparativo(mer) : null;
    if (cmpInv && prem.comparativoInvest !== false && (!og || comDiesel) && (f.tir != null || f.tirAcima)) {
      const real = f.tir != null && cmpInv.ipca > 0 ? ((1 + f.tir) / (1 + cmpInv.ipca / 100) - 1) * 100 : null;
      b.push(subtitulo('Comparado com as aplicações financeiras', 160));
      b.push(grade([
        { rot: 'Energia solar (TIR)', valor: f.tir != null ? U.fmt(f.tir * 100, 1) + '% a.a.' : 'acima de 1.000% a.a.', tom: 'verde', sz: 26,
          sub: (comDiesel ? 'diesel evitado' : 'economia na conta') + ', sem imposto de renda' + (real != null ? ' · ≈ ' + U.fmt(real, 1) + '% a.a. acima da inflação' : '') },
        { rot: 'CDI', valor: U.fmt(cmpInv.cdi, 2) + '% a.a.', sz: 26, sub: '≈ ' + U.fmt(cmpInv.cdiLiquido, 2) + '% a.a. líquido do imposto de renda (15%)' },
        { rot: 'Poupança', valor: U.fmt(cmpInv.poupanca, 2) + '% a.a.', sz: 26, sub: '+ TR · isenta de imposto de renda' }
      ], 3, cartao));
      b.push(T('Selic ' + U.fmt(cmpInv.selic, 2) + '% a.a., CDI e IPCA (' + U.fmt(cmpInv.ipca, 2) + '% em 12 meses) do Banco Central em ' + U.dataBR(mer.data) +
        '. A TIR do sistema considera ' + (comDiesel ? 'o reajuste do diesel de ' + U.fmtSmart(prem.offgrid.reajusteDiesel * 100, 1) : 'o reajuste da tarifa de ' + U.fmtSmart(prem.inflacaoTarifa * 100, 1)) +
        '% ao ano; rentabilidade de aplicações não é garantida.', { after: 40 }, { color: CINZA, sz: 16 }));
    }
    if (App.Chart && App.Chart.saldoDataURL && (!og || comDiesel)) {
      b.push(subtitulo('Seu dinheiro ao longo do tempo (saldo acumulado)', 200));
      const ptsSaldo = [{ rot: 'Hoje', v: -r.total }].concat(f.anos.map(function (a) { return { rot: String(a.ano), v: a.acumulado }; }));
      const gs = App.Chart.saldoDataURL({
        pontos: ptsSaldo, marca: f.paybackSimples != null ? 'O investimento se paga em ' + U.anosMeses(f.paybackSimples) : '',
        sub: 'a partir daí, a economia é lucro', final: reais(f.anos[f.anos.length - 1].acumulado) + ' de saldo em ' + H + ' anos'
      });
      imagens.saldo = gs.dataURL;
      b.push(P(IMG('saldo', wTexto, Math.round(wTexto * gs.proporcao), 'Saldo acumulado'), { after: 40, jc: 'center' }));
    }
    const extrasRet = og && !comDiesel ? [] : ['Payback descontado (' + (prem.tmaNome || 'SELIC') + ' ' + U.fmt(prem.tma * 100, 2) + '% a.a.): ' + (f.paybackDescontado != null ? U.anosMeses(f.paybackDescontado) : 'acima do horizonte'),
      'VPL em ' + H + ' anos: ' + U.brl(f.vpl)];
    if (temFV && f.co2t > 0) extrasRet.push('CO₂ evitado: ' + U.fmt(f.co2t, 1) + ' t');
    if (a1.beneficioBackup > 0) extrasRet.push('benefício de backup: ' + U.brl(a1.beneficioBackup) + '/ano');
    if (r.trocaBateria && r.trocaBateria.custo > 0) extrasRet.push('substituição ' + (r.bessAtivo ? 'do BESS' : 'das baterias') + ' no ano ' + (r.anoBase + r.trocaBateria.ano - 1) + ': ' + U.brl(r.trocaBateria.custo));
    if (extrasRet.length) b.push(T(extrasRet.join('  •  '), { after: 40 }, { color: CINZA, sz: 16 }));
    // como pagar: todas as opções em cartões, na ordem cadastrada (rótulo antes do " — " e o detalhe, como a taxa, no complemento)
    const comoPagar = pags.map(function (pg) {
      const partes = String(pg.label || '').split(' — ');
      const detalhe = partes.slice(1).join(' — ');
      if (pg.prazo === '1x') return { rot: partes[0], valor: U.brl(pg.total), sub: [detalhe, 'melhor preço'].filter(Boolean).join(' · '), sz: 26 };
      const semAcrescimo = Math.abs(pg.total - r.total) < 1;
      return {
        rot: partes[0], valor: (parseInt(pg.prazo, 10) || 1) + ' × ' + U.brl(pg.parcela), sz: 26,
        sub: [detalhe, semAcrescimo ? (/sem acr/i.test(detalhe) ? '' : 'sem acréscimo') : 'total ' + U.brl(pg.total)].filter(Boolean).join(' · '),
        nota: og ? (comDiesel && f.economiaMes1 > pg.parcela ? 'parcela menor que o gasto com diesel do mês' : '') : (ecoMesRef > pg.parcela ? 'parcela menor que a economia do mês' : '')
      };
    });
    if (comoPagar.length) {
      b.push(subtitulo('Como pagar', 200));
      b.push(grade(comoPagar, comoPagar.length === 1 ? 2 : (comoPagar.length === 4 ? 2 : Math.min(3, comoPagar.length)), cartao));
    }
    const notas = [];
    if (comoPagar.length && textos.notaPagamento) notas.push([textos.notaPagamento, CINZA, 15]);
    if (p.condicoesObs) notas.push(['Observações: ' + p.condicoesObs, GRAFITE, 17]);
    notas.forEach(function (n, i) { b.push(T(n[0], { before: i ? 0 : 60, after: i === notas.length - 1 ? 120 : 0 }, { color: n[1], sz: n[2] })); });
    const cta = [TC([T('Proposta válida até ' + validoAte, { after: 20 }, { b: true, color: BRANCO, sz: 24 }),
      T('Para aprovar, assine a última página' + (fone ? ' ou responda pelo WhatsApp.' : '.'), null, { color: TXT_CLARO, sz: 18 })],
    { w: fone ? 6160 : 9360, fill: AZUL, borda: { sz: 4, cor: AZUL }, mar: { t: 160, b: 160, l: 260, r: 160 } })];
    if (fone) cta.push(TC(T('WhatsApp ' + fone, { jc: 'center' }, { b: true, color: BRANCO, sz: 22 }), { w: 3200, fill: '22C55E', borda: { sz: 4, cor: '22C55E' }, mar: { t: 160, b: 160, l: 120, r: 120 } }));
    if (b[b.length - 1].tipo === 'tbl') b.push(P([], { after: 120 })); // tabelas vizinhas se fundem no Word: um parágrafo entre elas
    b.push(TBL(fone ? [6160, 3200] : [9360], [TR(cta, false, { naoQuebrar: true })]));


    /* ---------- OFF-GRID × GERADOR A DIESEL */
    if (comDiesel) {
      const ogp = prem.offgrid;
      abrir('Sistema off-grid × gerador a diesel', 'O que você deixa de gastar com combustível e manutenção, com reajuste de ' + U.fmtSmart(ogp.reajusteDiesel * 100, 1) + '% ao ano.', true);
      const caixaD = function (rot, valor, sub, fundo, cor, w) {
        return TC([T(rot, { after: 20 }, { color: cor, sz: 17 }), T(valor, { after: 20 }, { b: true, color: cor, sz: 30 }), T(sub, null, { color: cor, sz: 16 })],
          { w: w, fill: fundo, borda: { sz: 4, cor: fundo }, mar: { t: 140, b: 140, l: 200, r: 120 } });
      };
      b.push(TBL([2900, 400, 2900, 260, 2900], [TR([
        caixaD('Com gerador a diesel', U.brl(a1.contaSem), 'por mês · ≈ ' + U.fmt(f.litrosAno / 12, 0) + ' litros', 'F1F5F9', '334155', 2900),
        TC(T('➜', { jc: 'center' }, { color: CINZA, sz: 28 }), { w: 400, semBorda: true }),
        caixaD('Com o sistema off-grid', 'R$ 0', 'sem combustível · energia do sol e das baterias', 'EFF6FF', AZUL, 2900),
        espaco(260),
        caixaD('Você deixa de gastar', U.brl(f.economiaMes1), 'por mês · ' + valorCurto(f.economiaAno1) + ' no 1º ano', '15803D', BRANCO, 2900)
      ], false, { naoQuebrar: true })]));
      const infosD = [['Como calculamos', 'Um gerador a diesel desse porte consome cerca de ' + U.fmtSmart(f.litrosKwh, 2) + ' litro por kWh; com o diesel a ' + U.brl(f.dieselPreco) +
        '/L e a manutenção (' + U.brl(f.manutKwh) + '/kWh), a energia custa ' + U.brl(f.custoKwhDiesel) + '/kWh hoje.']];
      if (r.trocaBateria) infosD.push(['E as baterias?', 'As baterias duram cerca de ' + U.fmt(cen.vidaArmAnos, 0) + ' anos; a troca prevista em ' + (r.anoBase + r.trocaBateria.ano - 1) + ' (' + U.brl(r.trocaBateria.custo) + ') já está descontada na economia.']);
      else infosD.push(['E as baterias?', 'A vida estimada das baterias (≈ ' + U.fmt(cen.vidaArmAnos || 0, 0) + ' anos) cobre o período da análise.']);
      b.push(P([], { after: 120 }));
      b.push(grade(infosD, 2, function (x, w) {
        return TC([T(x[0], { after: 40 }, { b: true, color: '92400E', sz: 21 }), T(x[1], null, { color: '57534E', sz: 17 })],
          { w: w, fill: 'FFFBEB', borda: { sz: 6, cor: 'FDE68A' }, mar: { t: 120, b: 120, l: 180, r: 140 }, vAlign: 'top' });
      }));
      b.push(subtitulo('O diesel nos próximos anos', 200));
      const colsD = [{ t: 'Ano', w: 1200, jc: 'left' }, { t: 'Diesel por ano', w: 1800 }, { t: 'Gerador a diesel por mês', w: 2300 }, { t: 'Troca das baterias', w: 1800 }, { t: 'Você deixa de gastar no ano', w: 2260 }];
      const linD = f.projecao.map(function (a) { return [String(a.ano), U.fmt(a.litros, 0) + ' L', reais(a.contaSem), a.extra > 0 ? '− ' + reais(a.extra) : '—', { t: reais(a.liq), b: true }]; });
      const totD = [{ t: 'Total em ' + f.anos.length + ' anos', b: true }, '', '', '', { t: valorCurto(f.economiaTotal), b: true }];
      totD.fundo = DESTAQUE;
      linD.push(totD);
      b.push(tabela(colsD, linD, { sz: 19 }));
    }

    /* ---------- QUANTO VOCÊ ECONOMIZA */
    // ECR (Lei 15.269/2025): 'incluso' = os valores já trazem o encargo; 'comparativo' = valores sem o ECR e uma página com o efeito
    const ecrD = temFV && !og && f.ecr ? f.ecr : null;
    const hcD = !og && temFV && r.horaCerta ? r.horaCerta : null; // Tarifa Hora Certa (a partir de hcD.desde)
    const ecrIncl = !!(ecrD && ecrD.modo === 'incluso');
    const pctTxt = function (v) { return U.fmtSmart(v * 100, 1) + '%'; };
    // ECR e Hora Certa: resumidos em dois quadros curtos (padrão) ou com as páginas detalhadas (contas, postos e comparativos)
    const regrasDet = p.detalheRegras === 'completo';
    if (!og) {
    abrir('Quanto você economiza', 'Valores estimados com a tarifa atual, reajuste de ' + U.fmtSmart(prem.inflacaoTarifa * 100, 1) + '% ao ano' + (temFV ? ' e as regras da Lei 14.300/2022' + (ecrIncl ? ' e do ECR (Lei 15.269/2025).' : '.') : '.'), true);
    const caixa = function (rot, valor, sub, fundo, cor, w) {
      return TC([T(rot, { after: 20 }, { color: cor, sz: 17 }), T(valor, { after: 20 }, { b: true, color: cor, sz: 30 }), T(sub, null, { color: cor, sz: 16 })],
        { w: w, fill: fundo, borda: { sz: 4, cor: fundo }, mar: { t: 140, b: 140, l: 200, r: 120 } });
    };
    const cmes = refEcr ? null : r.contasMes; // a faixa mensal é a do 1º ano
    const faixaMes = cmes && cmes.max - cmes.min > 0.5
      ? ' · ao longo do ano, varia de ' + reais(cmes.min) + ' (' + C.MESES_CURTOS[cmes.mesMin] + ') a ' + reais(cmes.max) + ' (' + C.MESES_CURTOS[cmes.mesMax] + ')' : '';
    b.push(TBL([2900, 400, 2900, 260, 2900], [TR([
      refEcr ? caixa('Conta ' + semRot.toLowerCase() + ' em ' + aRef.ano, U.brl(aRef.contaSem), 'por mês, com o reajuste da tarifa', 'F1F5F9', '334155', 2900)
        : caixa('Conta hoje', U.brl(a1.contaSem), 'por mês', 'F1F5F9', '334155', 2900),
      TC(T('➜', { jc: 'center' }, { color: CINZA, sz: 28 }), { w: 400, semBorda: true }),
      caixa('Conta ' + comRot.toLowerCase() + (refEcr ? ' em ' + aRef.ano : ''), U.brl(aRef.contaCom), refEcr ? 'por mês, já com o ECR' : 'por mês' + faixaMes, 'EFF6FF', AZUL, 2900),
      espaco(260),
      caixa('Você economiza', U.brl(ecoMesRef), refEcr ? 'por mês · ' + valorCurto(ecoAnoRef) + ' em ' + aRef.ano + ' (' + pct + '% menos)' : 'por mês · ' + valorCurto(f.economiaAno1) + ' no 1º ano', '15803D', BRANCO, 2900)
    ], false, { naoQuebrar: true })]));
    const infos = [];
    infos.push(['Por que a conta não zera?', grupoA
      ? 'No grupo A, a demanda contratada continua sendo cobrada, assim como a energia que não é compensada e a iluminação pública (COSIP).'
      : 'Mesmo gerando toda a energia, a ' + (conc || 'concessionária') + ' cobra um valor mínimo pela conexão (o custo de disponibilidade: ' + U.fmt(disp, 0) + ' kWh na ligação ' +
        C.LIG_ADJ[r.ligacao] + ') e a prefeitura cobra a iluminação pública. É isso que sobra na conta' + (ecrIncl ? ', mais o ECR a partir de ' + ecrD.inicio + (regrasDet ? ' (veja adiante).' : '.') : '.')]);
    if (temFV) infos.push(['O que é o Fio B?', 'É a parte da tarifa que paga o uso da rede. Pela Lei 14.300/2022, ela passa a ser cobrada aos poucos sobre a energia que vai para a rede e volta como crédito (' +
      C.fioBTexto(r.anoBase, prem, ', ') + '). Já está incluída nos números desta proposta.']);
    if (ecrD && !regrasDet) {
      const pE = ecrD.primeiro, sE = ecrD.sem.anos[pE.n - 1], cE = ecrD.com.anos[pE.n - 1];
      infos.push(['O que é o ECR?', 'Novo encargo, a partir de ' + ecrD.inicio + ', sobre a energia que vai para a rede e volta como crédito. A energia usada na hora, com o sol, não paga. ' + (ecrIncl
          ? 'Na sua conta: cerca de ' + reais(pE.ecrMes) + ' por mês em ' + pE.ano + ', já incluídos nesta proposta.'
          : 'Esta proposta não inclui o ECR; com ele, a economia em ' + pE.ano + ' passaria de ' + reais(sE.economiaMes) + ' para ' + reais(cE.economiaMes) + ' por mês.')]);
    }
    if (hcD && !regrasDet) {
      const cH = hcD.comparativo, dH = cH ? cH.hc.economiaMes - cH.conv.economiaMes : 0;
      infos.push(['O que é a Tarifa Hora Certa?', hcD.desde != null
        ? 'A partir de ' + hcD.desde + ', a energia da rede custa mais por 3 horas no início da noite (evite chuveiro e forno) e menos no resto do dia. ' +
          (hcD.plana && hcD.plana.ate != null ? 'Dá para adiar até ' + hcD.plana.ate + '. ' : '') +
          (cH ? (Math.abs(dH) < 0.5 ? 'A sua economia fica praticamente igual' : 'A sua economia fica cerca de ' + reais(Math.abs(dH)) + ' por mês ' + (dH < 0 ? 'menor' : 'maior') + ' em ' + cH.ano) +
            ', já nos números desta proposta.' : 'Já está nos números desta proposta.')
        : 'É a nova tarifa com preço por horário. Com o sistema, a sua conta continua na tarifa normal, com o mesmo preço o dia todo; sem ele, entraria na nova em ' + hcD.desdeSem + '.']);
    }
    b.push(P([], { after: 120 }));
    b.push(grade(infos, infos.length === 3 ? 3 : 2, function (x, w) {
      return TC([T(x[0], { after: 40 }, { b: true, color: '92400E', sz: 21 }), T(x[1], null, { color: '57534E', sz: 17 })],
        { w: w, fill: 'FFFBEB', borda: { sz: 6, cor: 'FDE68A' }, mar: { t: 120, b: 120, l: 180, r: 140 }, vAlign: 'top' });
    }));
    b.push(subtitulo('Sua conta de luz nos próximos anos', 200));
    // projeção no formato da conta com Fio B (Lei 14.300/2022), em versão amigável: os 6 primeiros anos e depois de 5 em 5 (f.projecao),
    // média mensal, valores arredondados e uma cor por coluna; o total soma todos os anos
    const regraMaior = prem.regraDisponibilidade !== 'disponibilidade';
    b.push(T(!temFV
      ? 'A tarifa sobe quase todo ano (aqui, ' + U.fmtSmart(prem.inflacaoTarifa * 100, 1) + '% ao ano). Valores mensais médios, com impostos' + (r.cosip > 0 ? ' e a COSIP' : '') + ':'
      : (grupoA
        ? 'Valores mensais médios, com impostos e a COSIP. No grupo A, a conta com o sistema soma a energia, a demanda e o Fio B, que sobe aos poucos pela Lei 14.300/2022:'
        : 'Valores mensais médios, com impostos. ' + (regraMaior && !regrasDet && (ecrD || hcD)
          ? 'Com o sistema, vale o maior entre o mínimo e a energia + Fio B (em negrito), mais ' + (ecrIncl ? 'o ECR e ' : '') + 'a COSIP' +
            (hcD && hcD.desde != null ? '. Em roxo, os anos na Tarifa Hora Certa:' : ':')
          : regraMaior
          ? 'Com o sistema, a conta é o maior valor entre o mínimo (disponibilidade) e a energia + Fio B (o que vale está em negrito; os dois não se somam), mais ' + (ecrIncl ? 'o ECR e ' : '') + 'a COSIP:'
          : 'Com o sistema, a conta soma o mínimo (disponibilidade), o Fio B (que sobe aos poucos pela Lei 14.300/2022)' + (ecrIncl ? ', o ECR' : '') + ' e a COSIP:')),
    { keepNext: true, after: 100 }, { color: GRAFITE, sz: 18 }));
    const ESMAECIDO = '94A3B8';
    const colsT = [{ t: 'Ano', sub: ' ', w: 760, cor: AZUL, jc: 'left', v: function (a) { return [String(a.ano), { b: true, color: a.horaCerta ? '7C3AED' : AZUL }]; } }];
    if (temFV) colsT.push({ t: 'Fio B', sub: 'cobrado', w: 760, cor: 'B45309', jc: 'center', v: function (a) { return [U.fmtSmart(a.pctFioB * 100, 0) + '%', { color: '92400E' }]; } });
    colsT.push({ t: semRot, sub: 'por mês', w: 1340, cor: '64748B', v: function (a) { return [reais(a.contaSem), { color: '475569' }]; } });
    const partes = [];
    if (temFV && grupoA) {
      partes.push({ t: 'Energia', sub: 'com o sistema', v: function (a) { return [reais(a.contaMin), { color: '475569' }]; } },
        { t: 'Demanda', sub: 'com o sistema', v: function (a) { return [reais(a.demandaCom), { color: '475569' }]; } },
        { t: 'Fio B', sub: 'em R$', v: function (a) { return [reais(a.fioBMes), { color: '475569' }]; } });
    } else if (temFV && regraMaior) {
      partes.push({ t: 'Mínimo', sub: 'disponibilidade', v: function (a) { return [reais(a.custoDisp), { b: a.minimo, color: a.minimo ? '1D4ED8' : ESMAECIDO }]; } },
        { t: 'Energia + Fio B', sub: 'o que não compensa', v: function (a) { return [reais(a.energiaGD), { b: !a.minimo, color: a.minimo ? ESMAECIDO : '1D4ED8' }]; } },
        { t: 'COSIP', sub: 'iluminação pública', v: function (a) { return [reais(a.cosip), { color: '475569' }]; } });
    } else if (temFV) {
      partes.push({ t: tou ? 'Energia' : 'Mínimo', sub: tou ? 'com o sistema' : 'disponibilidade', v: function (a) { return [reais(a.contaMin), { color: '475569' }]; } },
        { t: 'Fio B', sub: 'em R$', v: function (a) { return [reais(a.fioBMes), { color: '475569' }]; } },
        { t: 'COSIP', sub: 'iluminação pública', v: function (a) { return [reais(a.cosip), { color: '475569' }]; } });
    }
    if (ecrIncl && partes.length) {
      const iCosip = partes.findIndex(function (c) { return c.t === 'COSIP'; });
      partes.splice(iCosip < 0 ? partes.length : iCosip, 0, { t: 'ECR', sub: 'encargo', v: function (a) {
        return [a.ecrMes > 0.5 ? reais(a.ecrMes) : '—', { b: a.ecrMes > 0.5, color: a.ecrMes > 0.5 ? 'B45309' : ESMAECIDO }];
      } });
    }
    const wParte = partes.length ? Math.floor((9360 - 760 - 760 - 1340 - 1400 - 1600) / partes.length) : 0;
    partes.forEach(function (c) { colsT.push(Object.assign({ w: wParte, cor: '3B82F6' }, c)); });
    colsT.push({ t: temFV ? 'Com energia solar' : comRot, sub: temArm && temFV ? 'e baterias, por mês' : 'por mês', w: 1400, cor: '2563EB', v: function (a) { return [reais(a.contaCom), { b: true, color: '2563EB' }]; } },
      { t: 'Você economiza', sub: 'por mês', w: 1600, cor: '15803D', verde: true, v: function (a) { return [reais(a.economiaMes), { b: true, color: '15803D' }]; } });
    if (!temFV) colsT.push({ t: 'Você economiza', sub: 'no ano', w: 1600, cor: '166534', verde: true, v: function (a) { return [reais(a.economiaMes * 12), { color: '15803D' }]; } });
    // sem as colunas do Fio B, as larguras se ajustam à largura útil
    const somaW = colsT.reduce(function (s0, c) { return s0 + c.w; }, 0);
    colsT.forEach(function (c) { c.w = Math.round(c.w * 9360 / somaW); });
    colsT[colsT.length - 1].w += 9360 - colsT.reduce(function (s0, c) { return s0 + c.w; }, 0);
    const LCT = colsT.map(function (c) { return c.w; });
    const padT = infos.length > 3 ? 60 : 75; // com quatro quadros, linhas um pouco mais baixas: a página inteira cabe em uma folha
    const linhasT = [TR(colsT.map(function (c) {
      return TC([T(c.t, { jc: c.jc || 'right', after: 0 }, { b: true, color: BRANCO, sz: 17 }), T(c.sub, { jc: c.jc || 'right' }, { color: 'E2E8F0', sz: 14 })],
        { w: c.w, fill: c.cor, borda: { sz: 4, cor: c.cor }, mar: { t: 80, b: 80, l: 100, r: 100 } });
    }), true)];
    const somaEco = f.anos.reduce(function (s0, a) { return s0 + a.economiaMes * 12; }, 0);
    f.projecao.forEach(function (a, i) {
      linhasT.push(TR(colsT.map(function (c) {
        const x = c.v(a);
        return TC(T(x[0], { jc: c.jc || 'right' }, Object.assign({ sz: 20 }, x[1])),
          { w: c.w, fill: c.verde ? (i % 2 ? 'E7F8EE' : 'F0FDF4') : (i % 2 ? 'F8FAFC' : BRANCO), borda: { sz: 4, cor: 'E2E8F0' }, mar: { t: padT, b: padT, l: 100, r: 100 } });
      }), false, { naoQuebrar: true }));
    });
    linhasT.push(TR([TC(P([R('Somando os ' + f.anos.length + ' anos, a economia na conta de luz chega a ', { color: BRANCO, sz: 20 }), R(valorCurto(somaEco), { b: true, color: BRANCO, sz: 24 })], { jc: 'center' }),
      { w: 9360, span: colsT.length, fill: '15803D', borda: { sz: 4, cor: '15803D' }, mar: { t: 90, b: 90, l: 160, r: 160 } })], false, { naoQuebrar: true }));
    b.push(TBL(LCT, linhasT));
    const crS = r.creditosSobra;
    if (temFV && crS && !regrasDet) {
      const eco25 = f.anos.reduce(function (s0, a) { return s0 + (a.economiaOutraMes || 0) * 12; }, 0);
      b.push(T('Créditos que sobram: ' + U.fmt(crS.kwh, 0) + ' kWh por mês em ' + crS.ano + (crS.outra > 0.5
        ? '; a outra unidade do titular usa ' + U.fmt(crS.outra, 0) + ' kWh: + ' + reais(crS.economiaOutra) + ' por mês lá (' + valorCurto(eco25) + ' em ' + f.anos.length + ' anos), fora desta tabela e já somados no retorno do investimento.'
        : '. Valem por 60 meses e podem ir para outra unidade do mesmo titular.'), { before: 50, after: 0 }, { color: crS.outra > 0.5 ? '15803D' : 'B45309', sz: 15 }));
    } else if (temFV && crS) {
      const ecoOutra25 = f.anos.reduce(function (s0, a) { return s0 + (a.economiaOutraMes || 0) * 12; }, 0);
      b.push(T(crS.outra > 0.5
        ? 'Créditos que sobram: ' + U.fmt(crS.kwh, 0) + ' kWh por mês em ' + crS.ano + '. Eles vão para a outra unidade do titular e abatem ' + U.fmt(crS.outra, 0) + ' kWh lá (+ ' +
          reais(crS.economiaOutra) + ' por mês' + (crS.kwh - crS.outra > 0.5 ? '; o restante, ' + U.fmt(crS.kwh - crS.outra, 0) + ' kWh, acumula' : '') + '). Em ' + f.anos.length +
          ' anos, são mais ' + valorCurto(ecoOutra25) + ' de economia lá, já somados no retorno do investimento; a tabela acima mostra só a conta desta unidade.' +
          (r.destinoCreditos && r.destinoCreditos.horaCerta ? ' A partir de ' + r.destinoCreditos.horaCerta.desde + ', a outra unidade também fica na Tarifa Hora Certa' +
            (r.destinoCreditos.horaCerta.novaGD ? ' (beneficiária de geração nova).' : ' (pela etapa do consumo dela).') : '')
        : 'Créditos que sobram: ' + U.fmt(crS.kwh, 0) + ' kWh por mês em ' + crS.ano + (crS.horaCerta ? ' (na Hora Certa, o crédito usado no mês não passa do consumo da rede)' : '') +
          '. Eles acumulam nesta unidade por até 60 meses e, como sobram todo mês, tendem a expirar; podem ir para outra unidade do mesmo titular.',
      { before: 50, after: 0 }, { color: crS.outra > 0.5 ? '15803D' : 'B45309', sz: 15 }));
    }
    if (regrasDet && hcD && hcD.desde != null) b.push(T('Anos em roxo: Tarifa Hora Certa (a partir de ' + hcD.desde + ')' +
      (hcD.plana && hcD.plana.ate != null ? '; até ' + hcD.plana.ate + ', a tarifa plana temporária nos anos em que ela sai mais barata' : '') + ' — veja adiante.', { before: 40, after: 0 }, { color: '7C3AED', sz: 15 }));
    if (ecrD && regrasDet) {
      // página do ECR: o que é, a conta do encargo no primeiro ano em que ele vale e a comparação sem × com
      const p1 = ecrD.primeiro, s1 = ecrD.sem.anos[p1.n - 1], c1 = ecrD.com.anos[p1.n - 1];
      const benef1 = ecrD.fator > 0 ? p1.ecrTarifa / ecrD.fator : 0;
      b.push(T(ecrIncl ? 'O ECR na sua conta' : 'E o ECR? O efeito do novo encargo', { keepNext: true, quebra: true, before: 0, after: 100 }, { b: true, color: AZUL, sz: 24 }));
      b.push(T('O Encargo Complementar de Recursos (ECR) foi criado pela Lei 15.269/2025 e regulamentado pela ANEEL (REN 1.176/2026). Com o teto dos subsídios da CDE, ' +
        'a parte do desconto da energia compensada que a CDE deixa de pagar passa a ser cobrada de quem gera (GD II e GD III), a partir de ' + ecrD.inicio + '. O ECR incide só sobre ' +
        'a energia que vai para a rede e volta como crédito: a energia usada no momento da geração não paga o encargo, e os créditos não abatem o ECR.' +
        (ecrIncl ? ' Os valores desta proposta já incluem o ECR.' : ' Os valores desta proposta não incluem o ECR; abaixo, o efeito estimado se ele for cobrado.'),
      { after: 120 }, { color: GRAFITE, sz: 18 }));
      const passo = function (rot, valor, sub2, tom) { return { rot: rot, valor: valor, sub: sub2, tom: tom, sz: 26 }; };
      b.push(grade([
        passo('Energia compensada', U.fmt(p1.compensadaMes, 0) + ' kWh/mês', 'o que vai para a rede e volta como crédito'),
        passo('Benefício por kWh', U.brl(benef1), 'desconto do SCEE em ' + p1.ano + ', já descontado o Fio B pago (' + U.fmtSmart(p1.pctFioB * 100, 0) + '%)'),
        passo('Fator ECR', pctTxt(ecrD.fator), 'parcela do benefício cobrada' + (ecrD.fonte ? ' (' + ecrD.fonte.replace(/\s*\(.*\)\s*$/, '') + ')' : ''), 'ouro'),
        passo('ECR por mês em ' + p1.ano, reais(p1.ecrMes), pctTxt(ecrD.fator) + ' × ' + U.brl(benef1) + ' × ' + U.fmt(p1.compensadaMes, 0) + ' kWh', 'ouro')
      ], 4, cartao));
      b.push(P([], { after: 160 }));
      const tirTx = function (x) { return x.tir != null ? U.fmt(x.tir * 100, 1) + '% a.a.' : (x.tirAcima ? '> 1.000% a.a.' : '—'); };
      const pb = function (v) { return v != null ? U.anosMeses(v) : 'mais de ' + H + ' anos'; };
      const S = ecrD.sem, K = ecrD.com;
      // em destaque, a coluna com os valores desta proposta
      const cel = function (v, desta, cor) { return desta ? { t: v, b: true, color: cor } : { t: v }; };
      const lin = function (rot, vs, vc, cor) { return [rot, cel(vs, !ecrIncl, cor), cel(vc, ecrIncl, cor)]; };
      const pctR = function (a) { return U.fmt(C.reducaoConta(a) * 100, 0) + '%'; };
      const linE = [
        lin('Redução da conta de luz em ' + p1.ano, pctR(s1), pctR(c1), '15803D'),
        lin('Conta com energia solar em ' + p1.ano + ' (por mês)', reais(s1.contaCom), reais(c1.contaCom)),
        lin('Você economiza por mês em ' + p1.ano, reais(s1.economiaMes), reais(c1.economiaMes), '15803D'),
        lin('Economia em ' + H + ' anos', valorCurto(S.economiaTotal), valorCurto(K.economiaTotal), '15803D'),
        lin('O investimento volta em', pb(S.paybackSimples), pb(K.paybackSimples)),
        lin('Rentabilidade (TIR)', tirTx(S), tirTx(K)),
        lin('VPL em ' + H + ' anos', valorCurto(S.vpl), valorCurto(K.vpl)),
        ['ECR pago em ' + H + ' anos', '—', { t: valorCurto(ecrD.total), b: true, color: 'B45309' }]
      ];
      b.push(tabela([{ t: 'Comparativo', w: 3960 },
        { t: ecrIncl ? 'Sem o ECR' : 'Sem o ECR (esta proposta)', w: 2700, jc: 'right', fill: ecrIncl ? '64748B' : '2563EB' },
        { t: ecrIncl ? 'Com o ECR (esta proposta)' : 'Com o ECR (estimativa)', w: 2700, jc: 'right', fill: ecrIncl ? '2563EB' : '64748B' }], linE, { sz: 19 }));
      if (p1.minimo) b.push(T('Em ' + p1.ano + ', a compensação vai só até a conta chegar ao mínimo (custo de disponibilidade): o ECR incide apenas sobre a energia compensada até ali, ' +
        'e o restante fica guardado como crédito (REN ANEEL 1.000/2021, arts. 310-A e 655-I).', { before: 80, after: 0 }, { color: CINZA, sz: 16 }));
      b.push(T('Fator de ' + pctTxt(ecrD.fator) + (ecrD.fonte ? ' — ' + ecrD.fonte : '') + '. O fator depende do orçamento da CDE e pode ser revisto pela ANEEL; ' +
        'nesta proposta ele foi mantido constante nos anos seguintes. ' +
        (ecrD.tarifaSCEE > 0 ? 'Tarifa SCEE de ' + U.brl(ecrD.tarifaSCEE) + '/kWh (TUSD + TE sem a parcela de energia), reajustada com a tarifa. '
          : 'Tarifa SCEE estimada em ' + pctTxt(ecrD.parcelaSCEE) + ' da tarifa (TUSD + TE sem a parcela de energia). ') +
        (hcD && hcD.desde != null ? 'Na Tarifa Hora Certa, o ECR usa a tarifa SCEE e o Fio B de cada posto; o valor por kWh é a média sobre a energia compensada. ' : '') +
        'Valores com impostos; o tratamento tributário do ECR ainda não foi definido. Usar a energia no horário de sol, ou guardá-la em baterias, reduz o ECR.',
      { before: 80, after: 40 }, { color: CINZA, sz: 16 }));
    }
    if (hcD && regrasDet) {
      // Tarifa Hora Certa: o que é, quando entra, os postos e as tarifas, os créditos por posto e o comparativo com a convencional
      const tH = hcD.t, cpH = hcD.comparativo;
      const refConv = r.tarifas && r.tarifas.conv ? r.tarifas.conv : 0;
      const varConv = function (v) { return refConv > 0 ? (v >= refConv ? '+' : '−') + U.fmt(Math.abs(v / refConv - 1) * 100, 0) + '%' : '—'; };
      b.push(T('Tarifa Hora Certa na sua conta', { keepNext: true, quebra: true, before: 0, after: 100 }, { b: true, color: AZUL, sz: 26 }));
      b.push(T('A Tarifa Hora Certa (REN ANEEL 1.192/2026) substitui a Tarifa Branca: na baixa tensão, o preço da energia passa a variar com o horário — mais cara na ponta ' +
        '(3 horas no início da noite), intermediária na hora antes e na hora depois, e mais barata no resto do dia, nos fins de semana e nos feriados. A entrada é automática, em etapas ' +
        'pela média mensal de consumo — para quem já tem geração, pela energia puxada da rede ou pela injetada —, e a geração conectada a partir de ' +
        U.dataBR(hcD.corte || '2027-04-05') + ' entra já, sem opção de saída.', { after: 80 }, { color: GRAFITE, sz: 17 }));
      const plH = hcD.plana;
      const linhasPV = [T(hcD.desde != null ? 'Para você: a partir de ' + hcD.desde : 'Para você: a conta com o sistema continua na tarifa convencional', { after: 30 }, { b: true, color: '312E81', sz: 22 }),
        T(hcD.motivo.charAt(0).toUpperCase() + hcD.motivo.slice(1) + '.', null, { color: '312E81', sz: 17 })];
      const plTxt = plH ? 'tarifa plana temporária, ' + U.fmtSmart(plH.fator * 100, 1) + '% acima da convencional' : '';
      const plSem = plH && plH.ateSem != null;
      if (plH && plH.ate != null) {
        linhasPV.push(T('Como a entrada é por etapa, dá para ficar até ' + plH.anos + ' anos na ' + plTxt + ' (até ' + plH.ate + ')' +
          (plSem ? (plH.ateSem === plH.ate ? ' — com e sem o sistema' : '; sem o sistema, até ' + plH.ateSem) : '') + '. A simulação usa, em cada ano, a conta mais barata.', { before: 30 }, { color: '312E81', sz: 17 }));
      } else if (hcD.desde != null && hcD.desdeSem != null && hcD.desdeSem !== hcD.desde) {
        linhasPV.push(T('Sem o sistema, a sua conta entraria na Hora Certa em ' + hcD.desdeSem + (plSem ? ', com a opção da ' + plTxt + ' até ' + plH.ateSem +
          ' (a simulação usa, em cada ano, a conta mais barata)' : '') + '.', { before: 30 }, { color: '312E81', sz: 17 }));
      } else if (plSem) {
        linhasPV.push(T('Sem o sistema, haveria a opção da ' + plTxt + ' até ' + plH.ateSem + '; a simulação usa, em cada ano, a conta mais barata.', { before: 30 }, { color: '312E81', sz: 17 }));
      }
      b.push(TBL([9360], [TR([TC(linhasPV, { w: 9360, fill: 'EEF2FF', borda: { sz: 6, cor: 'C7D2FE' }, mar: { t: 110, b: 100, l: 200, r: 160 } })], false, { naoQuebrar: true })]));
      b.push(subtitulo('Os horários e as tarifas' + (conc ? ' da ' + conc : ''), 160));
      b.push(tabela([{ t: 'Posto', w: 2000 }, { t: 'Quando (dias úteis)', w: 3560 }, { t: 'Tarifa', w: 1900, jc: 'right' }, { t: 'Comparada à convencional', w: 1900, jc: 'right' }], [
        [{ t: 'Ponta', b: true, color: 'B91C1C' }, '3 horas no início da noite', { t: U.brl(tH.ponta) + '/kWh', b: true }, { t: varConv(tH.ponta), color: 'B91C1C' }],
        [{ t: 'Intermediário', b: true, color: 'B45309' }, '1 hora antes e 1 hora depois da ponta', U.brl(tH.inter) + '/kWh', { t: varConv(tH.inter), color: 'B45309' }],
        [{ t: 'Fora de ponta', b: true, color: '15803D' }, 'demais horas, fins de semana e feriados', U.brl(tH.fp) + '/kWh', { t: varConv(tH.fp), color: '15803D' }]
      ], { sz: 17 }));
      b.push(T((hcD.horario ? hcD.horario + '. ' : '') + 'Tarifas de hoje, com impostos' + (refConv > 0 ? '; convencional: ' + U.brl(refConv) + '/kWh' : '') + '. Os horários e valores são definidos pela distribuidora.',
        { before: 50, after: 60 }, { color: CINZA, sz: 15 }));
      const teR = tH.teEnergia || tH.te;
      let comTabelaCreditos = false;
      if (hcD.desde != null && (teR || tH.fioBPostos)) {
        b.push(subtitulo('Os seus créditos na Hora Certa', 140));
        const rI = teR ? teR.fp / teR.i : null, rP = teR ? teR.fp / teR.p : null;
        const anoFB = cpH ? cpH.ano : hcD.desde;
        const pctAno = App.Calc.pctFioB(anoFB, prem);
        const fb = tH.fioBPostos;
        const kwhR = function (v) { return v ? U.fmt(v, Math.abs(v - Math.round(v)) < 1e-9 ? 0 : 3) + ' kWh' : '—'; };
        b.push(grade([
          { rot: 'Fora de ponta', valor: '1 kWh', sub: 'cada kWh de crédito abate 1 kWh' + (fb ? '; Fio B (hoje) até ' + U.brl(fb.fp * pctAno) + '/kWh' : ''), tom: 'verde', sz: 24 },
          { rot: 'Ponta', valor: kwhR(rP), sub: 'por kWh de crédito' + (fb ? '; Fio B (hoje) até ' + U.brl(fb.p * pctAno) + '/kWh' : ''), tom: 'ouro', sz: 24 },
          { rot: 'Intermediário', valor: kwhR(rI), sub: 'por kWh de crédito' + (fb ? '; Fio B (hoje) até ' + U.brl(fb.i * pctAno) + '/kWh' : ''), tom: 'ouro', sz: 24 }
        ], 3, cartao));
        b.push(T('O sistema gera de dia, no fora de ponta. O excedente abate primeiro o fora de ponta e depois a ponta e o intermediário, convertido pela relação ' +
          (tH.teEnergia ? 'da TE Energia' : 'da tarifa de energia (TE)') + ' dos postos (REN ANEEL 1.000/2021, art. 655-G), até o total consumido da rede no mês. O Fio B' +
          (ecrD ? ' e o ECR' : '') + ' são cobrados pelo valor de cada posto (' + U.fmt(pctAno * 100, 0) + '% do Fio B em ' + anoFB + '), e o mínimo da conta é o custo de ' +
          'disponibilidade pela tarifa convencional.', { before: 50, after: 60 }, { color: CINZA, sz: 15 }));
        // para onde vão os créditos do sistema no ano do comparativo (mês médio): quanto vai para cada horário, quanto abate e o que sobra
        const aCr = f.anos.find(function (x) { return x.ano === anoFB; });
        if (aCr && aCr.creditoPostos && aCr.injetadaMes > 0.5) {
          comTabelaCreditos = true;
          const kq = function (v) { return U.fmt(v || 0, 0) + ' kWh'; };
          const vale = function (ab, cr) { return cr > 0.5 ? U.fmt(ab / cr, 3).replace(/,000$/, '') + ' kWh' : '—'; };
          const cpp = aCr.creditoPostos, ab = aCr.compPostos, so = aCr.creditoSobraMes || 0, outraK = aCr.creditoOutraMes || 0;
          const linCr = [
            [{ t: 'Créditos gerados no mês (energia injetada)', b: true }, { t: kq(aCr.injetadaMes), b: true }, '', ''],
            ['– no fora de ponta', kq(cpp.fp), kq(ab.fp), vale(ab.fp, cpp.fp)],
            ['– na ponta', kq(cpp.p), { t: kq(ab.p), b: true }, vale(ab.p, cpp.p)],
            ['– no intermediário', kq(cpp.i), kq(ab.i), vale(ab.i, cpp.i)],
            [{ t: 'Sobra', b: true }, { t: kq(so), b: true }, outraK > 0.5 ? { t: kq(outraK), b: true, color: '15803D' } : '',
              so > 0.5 ? (outraK > 0.5 ? { t: 'outra unidade', color: '15803D' } : { t: 'acumula', color: 'B45309' }) : '—']
          ];
          b.push(subtitulo('Para onde vão os seus créditos (por mês, em ' + anoFB + ')', 120));
          b.push(tabela([{ t: 'Créditos', w: 3760 }, { t: 'Crédito usado', w: 1900, jc: 'right' }, { t: 'Abate no consumo', w: 1900, jc: 'right' }, { t: 'Vale', w: 1800, jc: 'right' }], linCr, { sz: 16 }));
          b.push(T((so > 0.5 ? (outraK > 0.5
              ? 'A sobra vai para a outra unidade do titular' + (aCr.outraHC ? ', que também está na Hora Certa' + (r.destinoCreditos && r.destinoCreditos.horaCerta && r.destinoCreditos.horaCerta.novaGD
                ? ' por receber créditos de geração nova' : ' pela etapa do consumo dela') + ' (créditos por posto, com a conversão da ponta)' : ', na tarifa convencional (1 kWh de crédito abate 1 kWh)') +
                ': ' + kq(outraK) + ' por mês, + ' + reais(aCr.economiaOutraMes) + ' de economia lá' +
                (so - outraK > 0.5 ? '; o restante (' + kq(so - outraK) + ') acumula' : '') + '. '
              : 'A sobra acumula nesta unidade por até 60 meses (Lei 14.300/2022, art. 13); se sobra todo mês, tende a expirar — pode ir para outra unidade do mesmo titular. ')
            : 'Todos os créditos são usados nesta unidade. ') +
            'O total de créditos usado no mês não passa do consumo da rede (REN 1.000/2021, art. 655-I, § 2º, II).', { before: 50, after: 60 }, { color: CINZA, sz: 15 }));
        }
      }
      if (cpH) {
        // o que a Hora Certa muda: a mesma conta na convencional (se continuasse) e na Hora Certa (a que vale), com a diferença e o porquê
        const cv = cpH.conv, hh = cpH.hc, fbE = ecrD ? 'Fio B + ECR' : 'Fio B';
        // com a tabela dos créditos na página, o comparativo começa na seguinte (não quebra no meio)
        b.push(comTabelaCreditos ? T('O que a Hora Certa muda na sua conta em ' + cpH.ano, { keepNext: true, quebra: true, before: 0, after: 100 }, { b: true, color: AZUL, sz: 24 })
          : subtitulo('O que a Hora Certa muda na sua conta em ' + cpH.ano, 140));
        const pbT = function (v) { return v != null ? U.anosMeses(v) : 'mais de ' + H + ' anos'; };
        const muda = function (d) { return d > 0.5 ? 'sobe ' + reais(d) : (d < -0.5 ? 'cai ' + reais(-d) : 'fica igual'); };
        // diferença Hora Certa − convencional: vermelho quando fica pior para o cliente
        const dif = function (d, piorSeMaior, curto) {
          if (Math.abs(d) < 0.5) return { t: 'igual', color: CINZA };
          const pior = piorSeMaior ? d > 0 : d < 0;
          const v = Math.abs(d), txt = curto && v >= 1e4 && v < 1e6 ? 'R$ ' + U.fmt(v / 1000, 0) + ' mil' : (curto ? valorCurto(v) : reais(v));
          return { t: (d > 0 ? '+' : '−') + txt, b: true, color: pior ? 'B91C1C' : '15803D' };
        };
        const pbC = cpH.fin.conv.payback, pbH = cpH.fin.hc.payback;
        const pbIgual = pbC != null && pbH != null && Math.abs(pbH - pbC) < 1 / 24;
        const difPb = pbIgual ? { t: 'igual', color: CINZA } : (pbC != null && pbH != null ? { t: (pbH > pbC ? '+' : '−') + U.anosMeses(Math.abs(pbH - pbC)), b: true, color: pbH > pbC ? 'B91C1C' : '15803D' } : { t: '—' });
        const dSem = hh.contaSem - cv.contaSem, dCom = hh.contaCom - cv.contaCom, dEco = hh.economiaMes - cv.economiaMes;
        b.push(T('A sua conta de ' + cpH.ano + ' nas duas tarifas — se a convencional continuasse e na Hora Certa, a que vale para você: ' +
          'a conta sem energia solar ' + muda(dSem) + ' e a com energia solar ' + muda(dCom) + ' por mês; ' +
          (Math.abs(dEco) < 0.5 ? 'a economia fica igual' : 'por isso, a economia ' + (dEco < 0 ? 'cai ' + reais(-dEco) : 'sobe ' + reais(dEco))) + ', e você economiza ' + reais(hh.economiaMes) + ' por mês. ' +
          (pbIgual ? 'O investimento volta no mesmo prazo' + (r.anoBase && r.anoBase + pbH <= hcD.desde ? ', porque se paga antes de a Hora Certa começar' : '') + '.' : ''),
        { after: 60 }, { color: GRAFITE, sz: 17 }));
        const sub = function (t) { return { t: '– ' + t, color: CINZA, sz: 15 }; };
        const subV = function (v, b2) { return { t: reais(v), color: CINZA, sz: 15, b: b2 }; };
        const kwhV = function (v, k, b2) { return { t: reais(v) + (k > 0 ? ' (' + U.fmt(k, 0) + ' kWh)' : ''), color: CINZA, sz: 15, b: b2 }; };
        const linH = [
          ['Conta sem energia solar (por mês)', reais(cv.contaSem), { t: reais(hh.contaSem), b: true }, dif(dSem, true)],
          ['Conta com energia solar (por mês)', reais(cv.contaCom), { t: reais(hh.contaCom), b: true, color: '2563EB' }, dif(dCom, true)],
          [sub('energia que os créditos não cobrem'), kwhV(cv.contaMin, cv.kwhNaoCoberto), kwhV(hh.contaMin, hh.kwhNaoCoberto, true),
            (function () { const d = dif(hh.contaMin - cv.contaMin, true), k = (hh.kwhNaoCoberto || 0) - (cv.kwhNaoCoberto || 0);
              return Object.assign(d, { sz: 15, t: d.t + (Math.abs(k) >= 0.5 && d.t !== 'igual' ? ' (' + (k > 0 ? '+' : '−') + U.fmt(Math.abs(k), 0) + ' kWh)' : '') }); })()],
          [sub(fbE + ' sobre a energia compensada'), subV(cv.fioBMes + cv.ecrMes), subV(hh.fioBMes + hh.ecrMes, true), Object.assign(dif(hh.fioBMes + hh.ecrMes - cv.fioBMes - cv.ecrMes, true), { sz: 15 })],
          [sub('COSIP (iluminação pública)'), subV(cv.cosip), subV(hh.cosip, true), Object.assign(dif(hh.cosip - cv.cosip, true), { sz: 15 })],
          ['Você economiza por mês', reais(cv.economiaMes), { t: reais(hh.economiaMes), b: true, color: '15803D' }, dif(dEco, false)],
          ['O investimento volta em', pbT(pbC), { t: pbT(pbH), b: true }, difPb],
          ['Economia em ' + H + ' anos (soma de todos os anos)', valorCurto(cpH.fin.conv.economiaTotal), { t: valorCurto(cpH.fin.hc.economiaTotal), b: true, color: '15803D' },
            dif(cpH.fin.hc.economiaTotal - cpH.fin.conv.economiaTotal, false, true)]
        ];
        b.push(tabela([{ t: 'Em ' + cpH.ano, w: 3460 }, { t: 'Se continuasse a convencional', w: 2050, jc: 'right', fill: '64748B' },
          { t: 'Na Hora Certa (a sua conta)', w: 2050, jc: 'right', fill: '4338CA' }, { t: 'Diferença', w: 1800, jc: 'right', fill: '334155' }], linH, { sz: 17 }));
        const fP = teR ? teR.fp / teR.p : null;
        b.push(T((dCom > 0.5 ? 'Por que a conta com energia solar sobe: o crédito do dia vale menos à noite' + (fP ? ' (1 kWh abate ' + U.fmt(fP, 3) + ' kWh na ponta)' : '') +
            ', então mais consumo fica sem compensar' + (hh.kwhNaoCoberto > 0 ? ' (' + U.fmt(hh.kwhNaoCoberto, 0) + ' kWh contra ' + U.fmt(cv.kwhNaoCoberto || 0, 0) + ')' : '') +
            ' e ele é pago pela tarifa do horário, mais cara à noite; o Fio B da ponta também é mais caro. ' : '') +
          (cpH.ano > hcD.desde ? 'Comparativo no 1º ano depois da tarifa plana temporária. ' : '') +
          'Perfil estimado: ' + U.fmtSmart(hcD.perfil.p * 100, 1) + '% na ponta e ' + U.fmtSmart(hcD.perfil.i * 100, 1) + '% no intermediário (com a fatura na Hora Certa, o cálculo fica exato); ' +
          'o ano de entrada conta inteiro. Método da ANEEL (NT Conjuntas 14 e 18/2026).',
          { before: 50, after: 60 }, { color: CINZA, sz: 15 }));
      }
      const enqH = hcD.enquadramento;
      const dicasH = hcD.desde != null ? [
        'Evite a ponta' + (hcD.horario ? '' : ' (início da noite)') + ': chuveiro elétrico, forno, ferro e máquinas fora desse horário — cada kWh na ponta custa ' + U.brl(tH.ponta) + '.',
        'Use mais energia durante o dia, quando o sistema gera: ela não passa pela rede e não paga Fio B' + (ecrD ? ' nem ECR' : '') + '.',
        'Guardar a energia do sol em baterias para usar na ponta vale até ' + U.brl(tH.ponta) + ' por kWh: com a Hora Certa, a bateria passa a ser uma opção a avaliar.'
      ] : [
        'Use mais energia durante o dia, quando o sistema gera: ela não passa pela rede, não conta para a Hora Certa e não paga Fio B' + (ecrD ? ' nem ECR' : '') + '.',
        'A ANEEL olha a média mensal da energia puxada da rede e da injetada' + (enqH ? ' (estimadas em ' + U.fmt(enqH.rede, 0) + ' e ' + U.fmt(enqH.injecao, 0) + ' kWh/mês)' : '') +
          ': se uma delas passar do limite da etapa, a conta pode entrar na Hora Certa.'
      ];
      b.push(TBL([9360], [TR([TC([T(hcD.desde != null ? 'Como pagar menos na Hora Certa' : 'Para a conta continuar na tarifa convencional', { after: 50 }, { b: true, color: '14532D', sz: 20 })].concat(
        dicasH.map(function (m) { return P([R('•  ', { b: true, color: '15803D' }), R(m, { color: '14532D', sz: 16 })], { after: 30, ind: 120 }); })),
      { w: 9360, fill: 'F0FDF4', borda: { sz: 6, cor: 'BBF7D0' }, mar: { t: 110, b: 90, l: 200, r: 160 } })], false, { naoQuebrar: true })]));
    }
    const ot = r.otimizacao;
    if (ot && ot.solucoes && ot.solucoes.length) {
      // página opcional: menor injeção, menor conta — para onde vai a energia, quanto vale cada kWh, os horários, as soluções e a melhor
      b.push(T('Menor injeção, menor conta de luz', { keepNext: true, quebra: true, before: 0, after: 100 }, { b: true, color: AZUL, sz: 26 }));
      b.push(T('Pela Lei 14.300/2022 (Fio B)' + (ot.ecrkWh > 0 ? ' e pelo ECR (Lei 15.269/2025)' : '') + ', a energia que vai para a rede e volta como crédito tem um custo. ' +
        'Quanto menos o sistema injetar — usando mais energia na hora em que ela é gerada ou guardando o excedente —, menor fica a conta, sem sair da compensação: ' +
        'o que sobrar continua virando crédito. Veja o seu caso em ' + ot.ano + ':', { after: 100 }, { color: GRAFITE, sz: 17 }));
      const pctS = function (v) { return U.fmt(v * 100, 0) + '%'; };
      const cardO = function (rot, valor, sub2, tom, sz) { return { rot: rot, valor: valor, sub: sub2, tom: tom, sz: sz || 24 }; };
      b.push(grade([
        cardO('Energia gerada', U.fmt(ot.geracaoMes, 0) + ' kWh/mês', 'média de ' + ot.ano),
        cardO('Usada na hora', U.fmt(ot.autoconsumoMes, 0) + ' kWh/mês', pctS(ot.s0) + ' da geração', 'verde'),
        cardO('Injetada na rede', U.fmt(ot.injetadaMes, 0) + ' kWh/mês', pctS(ot.geracaoMes > 0 ? ot.injetadaMes / ot.geracaoMes : 0) + ' da geração', 'ouro'),
        cardO('Custo da injeção', reais(ot.custoRedeMes) + '/mês', 'até ' + U.brl(ot.custoRedekWh) + '/kWh (Fio B' + (ot.ecrkWh > 0 ? ' + ECR' : '') + ')', 'ouro')
      ], 4, cartao));
      b.push(subtitulo('Quanto vale cada kWh em ' + ot.ano, 140));
      b.push(grade([
        cardO('Usado na hora', U.brl(ot.valor.uso), 'abate a tarifa inteira da conta', 'verde', 22),
        cardO('Injetado na rede', U.brl(ot.valor.injetado), 'a tarifa menos o Fio B' + (ot.ecrkWh > 0 ? ' e o ECR' : ''), 'ouro', 22),
        cardO('Guardado na bateria', '≈ ' + U.brl(ot.valor.bateria), (ot.valor.bateriaNaPonta ? 'usado na ponta (Hora Certa); ' : '') + 'perdas de ' + U.fmt((1 - ot.valor.eta) * 100, 0) + '%; desgaste ≈ ' + U.brl(ot.valor.desgaste) + '/kWh', 'azul', 22)
      ], 3, cartao));
      // as soluções lado a lado, no mesmo ano: a melhor (★) e a de menor injeção
      b.push(subtitulo('As soluções lado a lado em ' + ot.ano, 140));
      const curto = function (v) { if (v == null) return null; let a = Math.floor(v), m = Math.round((v - a) * 12); if (m === 12) { a += 1; m = 0; } return (a ? a + 'a' : '') + (a && m ? ' ' : '') + (m || !a ? m + 'm' : ''); };
      const volta = function (x) { return x.payback != null ? curto(x.payback) : '> ' + H + ' anos'; };
      const linO = ot.solucoes.map(function (x) {
        const ideal = x.id === ot.idealId, menor = x.id === ot.menorId && !ideal;
        return [
          { t: (ideal ? '★ ' : '') + x.nome + (menor ? ' — menor injeção' : ''), b: ideal, fill: ideal ? 'DCFCE7' : null },
          x.extra > 0 ? reais(x.investimento) + ' (+' + reais(x.extra) + ')' : reais(x.investimento),
          { t: U.fmt(x.injetadaMes, 0) + ' kWh', b: menor || ideal, color: 'B45309' },
          { t: reais(x.contaCom), b: true, color: '2563EB' },
          { t: reais(x.economiaMes), color: '15803D' },
          x.extra > 0 ? volta(x) + (x.paybackInc != null ? ' · acréscimo: ' + curto(x.paybackInc) : ' · acréscimo não volta') : volta(x)
        ];
      });
      if (ot.piso != null) linO.push([{ t: 'Conta mínima possível (disponibilidade + COSIP)', i: true }, '—', '—', { t: reais(ot.piso), b: true, color: '1D4ED8' }, '—', '—']);
      b.push(tabela([{ t: 'Solução', w: 2760 }, { t: 'Investimento', w: 1440, jc: 'right' }, { t: 'Injeção/mês', w: 1100, jc: 'right' }, { t: 'Conta/mês', w: 1000, jc: 'right' },
        { t: 'Economia/mês', w: 1160, jc: 'right' }, { t: 'Volta em', w: 1900, jc: 'right' }], linO, { sz: 15 }));
      // a melhor solução e os motivos
      b.push(P([], { after: 100 }));
      b.push(TBL([9360], [TR([TC([T('A melhor solução para você: ' + ot.ideal.nome.charAt(0).toLowerCase() + ot.ideal.nome.slice(1), { after: 50 }, { b: true, color: '14532D', sz: 20 })].concat(ot.motivos.map(function (m) {
        return P([R('•  ', { b: true, color: '15803D' }), R(m, { color: '14532D', sz: 15 })], { after: 25, ind: 120 });
      })), { w: 9360, fill: 'F0FDF4', borda: { sz: 6, cor: 'BBF7D0' }, mar: { t: 110, b: 90, l: 200, r: 160 } })], false, { naoQuebrar: true })]));
      // 2ª página: como diminuir a injeção no dia a dia — os melhores horários, as cargas e a gestão de cargas
      b.push(T('Como diminuir a injeção no dia a dia', { keepNext: true, quebra: true, before: 0, after: 100 }, { b: true, color: AZUL, sz: 26 }));
      b.push(T('A energia solar é maior ao meio-dia. Ligar as cargas maiores nesse horário faz a energia ser usada na hora, em vez de ir para a rede.',
        { after: 100 }, { color: GRAFITE, sz: 17 }));
      b.push(subtitulo('Os melhores horários para ligar as cargas', 120));
      const hs = ot.sol.horas, pico = Math.max.apply(null, hs.map(function (x) { return x.parcela; }));
      const corH = function (x) { const f = x.parcela / pico; return f >= 0.85 ? 'F59E0B' : (f >= 0.7 ? 'FBBF24' : (f >= 0.4 ? 'FDE68A' : 'FEF3C7')); };
      const wH = Math.floor(9360 / hs.length);
      const largH = hs.map(function () { return wH; }); largH[largH.length - 1] += 9360 - wH * hs.length;
      b.push(TBL(largH, [
        TR(hs.map(function (x, i) { return TC(T(x.h + 'h', { jc: 'center' }, { b: true, color: '78350F', sz: 16 }), { w: largH[i], fill: corH(x), borda: { sz: 4, cor: BRANCO }, mar: { t: 60, b: 20, l: 20, r: 20 } }); }), false, { naoQuebrar: true }),
        TR(hs.map(function (x, i) { return TC(T(U.fmt(x.parcela * 100, 0) + '%', { jc: 'center' }, { color: '78350F', sz: 15 }), { w: largH[i], fill: corH(x), borda: { sz: 4, cor: BRANCO }, mar: { t: 20, b: 60, l: 20, r: 20 } }); }), false, { naoQuebrar: true })
      ]));
      b.push(T('Parcela da geração em cada hora, num dia de céu limpo. Melhor horário: das ' + ot.sol.melhor[0] + 'h às ' + ot.sol.melhor[1] + 'h; bom: das ' + ot.sol.boa[0] + 'h às ' + ot.sol.boa[1] + 'h.' +
        (tou ? ' Evite o horário de ponta da distribuidora, quando a energia é mais cara.' : ''), { before: 60, after: 120 }, { color: CINZA, sz: 16 }));
      const dicas = [
        ['🧺', 'Lavar, passar e louça', 'Máquinas de lavar, secadora, ferro e lava-louças entre ' + ot.sol.melhor[0] + 'h e ' + ot.sol.melhor[1] + 'h.'],
        ['💧', 'Bombas com timer', 'Bomba da piscina, do poço e da caixa d\'água programadas para o horário de sol.'],
        ['🚿', 'Água quente', 'Boiler ou aquecedor elétrico com temporizador para aquecer durante o dia.'],
        ['❄️', 'Ar-condicionado', 'Ligue no início da tarde para resfriar o ambiente com a energia do sol.'],
        ['🔌', 'Recargas', 'Carro elétrico, bicicleta, ferramentas e aparelhos recarregáveis durante o dia.'],
        ['🌙', 'À noite, o essencial', 'Iluminação, TV e geladeira. O resto fica para o dia seguinte.']
      ];
      b.push(grade(dicas, 3, function (x, w) {
        return TC([P([R(x[0] + '  ', { sz: 21 }), R(x[1], { b: true, sz: 18 })], { after: 20 }), T(x[2], null, { color: '475569', sz: 16 })],
          { w: w, fill: BRANCO, borda: { sz: 6, cor: 'E2E8F0' }, mar: { t: 90, b: 90, l: 150, r: 110 }, vAlign: 'top' });
      }));
      b.push(subtitulo('Gestão de cargas: o sistema decide por você', 220));
      b.push(TBL([9360], [TR([TC([
        T('Um medidor inteligente no quadro acompanha, a cada segundo, a energia que sairia para a rede. Quando há sobra, relés ligam as cargas programadas — boiler, ' +
          'bombas, ar-condicionado, recargas — e as desligam quando a sobra acaba. A rotina da casa continua a mesma, e a energia fica com você em vez de pagar Fio B' +
          (ot.ecrkWh > 0 ? ' e ECR' : '') + ' na rede.', { after: 60 }, { color: '1E3A8A', sz: 17 }),
        T('Nesta proposta: cerca de ' + U.fmt(ot.gestao.kwhDia, 1) + ' kWh por dia comandados no horário de sol' + (ot.gestao.kit > 0 ? ', com um kit de ' + reais(ot.gestao.kit) + ' instalado.' : '.'),
          null, { b: true, color: '1E3A8A', sz: 17 })
      ], { w: 9360, fill: 'EFF6FF', borda: { sz: 6, cor: 'BFDBFE' }, mar: { t: 140, b: 120, l: 220, r: 180 } })], false, { naoQuebrar: true })]));
      const otp = Object.assign({}, App.DEFAULTS.premissas.otimizacao, prem.otimizacao || {});
      b.push(T('Simulação com os valores desta proposta' + (ot.ecrkWh > 0 ? ', o Fio B e o ECR' : ' e o Fio B') + ' de ' + ot.ano + '. Gestão de cargas: ≈ ' + U.fmt(ot.gestao.kwhDia, 1) +
        ' kWh/dia comandados no horário de sol' + (ot.gestao.kit > 0 ? ', kit de ' + reais(ot.gestao.kit) : '') + '. ' +
        (ot.bateria ? 'Bateria: módulos LiFePO4 de ' + U.fmtSmart(otp.bateriaKwh, 2) + ' kWh a ' + reais(otp.bateriaPreco) + ' instalados, híbrido +' + reais(otp.hibridoPorKw) + '/kW, DoD ' +
          U.fmt((prem.hibrido.dod || 0.9) * 100, 0) + '%, consumo do inversor e troca do banco em ' + U.fmtSmart(ot.bateria.vida, 0) + ' anos. ' : '') +
        'Valores com impostos; equipamentos sujeitos a cotação.', { before: 160, after: 0 }, { color: CINZA, sz: 15 }));
    }
    }

    /* ---------- O QUE ESTÁ INCLUSO */
    abrir('O que está incluso', 'Do projeto à energia gerando: tudo o que fazemos por você, e o que fica fora do escopo.', true);
    const extraInc = og ? textos.inclusosOffgrid || [] : (hib ? textos.inclusosHibrido || [] : (r.bessAtivo ? textos.inclusosBess || [] : []));
    const extraNinc = og ? textos.naoInclusosOffgrid || [] : (hib ? textos.naoInclusosHibrido || [] : (r.bessAtivo ? textos.naoInclusosBess || [] : []));
    // off-grid: saem da base os itens que dependem da rede (homologação, padrão de entrada, medidor, vistoria da concessionária)
    const daRede = function (x) { return og && /homolog|concession|padr[ãa]o de entrada|medidor|vistoria|\{concessionaria\}/i.test(String(x)); };
    const inc = (textos.inclusos || []).filter(function (x) { return !daRede(x); }).concat(extraInc).map(t).filter(Boolean);
    const ninc = (textos.naoInclusos || []).filter(function (x) { return !daRede(x); }).concat(extraNinc).map(t).filter(Boolean);
    const itensMarcados = function (lista, simbolo, cor) {
      return lista.map(function (x) { return P([R(simbolo + '  ', { b: true, color: cor }), R(x, { sz: 19 })], { after: 60 }); });
    };
    b.push(TBL([5160, 200, 4000], [
      TR([TC(T('Está incluso', null, { b: true, color: BRANCO, sz: 22 }), { w: 5160, fill: '15803D', borda: { sz: 4, cor: '15803D' }, mar: { t: 120, b: 120, l: 200, r: 120 } }),
        espaco(200),
        TC(T('Não está incluso', null, { b: true, color: BRANCO, sz: 22 }), { w: 4000, fill: '64748B', borda: { sz: 4, cor: '64748B' }, mar: { t: 120, b: 120, l: 200, r: 120 } })], true),
      TR([TC(itensMarcados(inc, '✓', '15803D'), { w: 5160, fill: 'F0FDF4', borda: { sz: 4, cor: 'BBF7D0' }, mar: { t: 140, b: 120, l: 200, r: 160 }, vAlign: 'top' }),
        espaco(200),
        TC(itensMarcados(ninc, '✗', 'DC2626').concat([T(og ? 'Se algum desses itens for necessário, avisamos antes e passamos o orçamento à parte.' : 'Se algum desses itens for necessário (por exemplo, exigência da ' + (conc || 'concessionária') + ' na vistoria), avisamos antes e passamos o orçamento à parte.',
          { before: 120, top: { sz: 4, space: 4, color: 'CBD5E1' } }, { color: CINZA, sz: 16 })]), { w: 4000, fill: 'F8FAFC', borda: { sz: 4, cor: 'E2E8F0' }, mar: { t: 140, b: 120, l: 200, r: 160 }, vAlign: 'top' })])
    ]));
    const garantias = [];
    if (mod) garantias.push({ rot: 'Módulos', valor: (C.garantiaModulo(mod).match(/^\d+\s*anos?/) || [C.garantiaModulo(mod)])[0], sub: C.garantiaModulo(mod), sz: 26 });
    if (inv) garantias.push({ rot: r.micro ? 'Microinversores' : (og ? 'Inversor off-grid' : (hib ? 'Inversor híbrido' : 'Inversor')), valor: garantiaAnos(inv), sub: 'pelo fabricante ' + (inv.fabricante || ''), sz: 26 });
    if (temArm && bat) garantias.push({ rot: r.bessAtivo ? 'BESS' : 'Baterias', valor: garantiaAnos(bat), sub: 'pelo fabricante ' + (bat.fabricante || ''), sz: 26 });
    if (textos.garantiaInstalacao) garantias.push({ rot: 'Instalação', valor: t(textos.garantiaInstalacao), sub: 'pela ' + (emp.nomeCurto || emp.razao) + ': mão de obra e conexões', sz: 26 });
    if (garantias.length) {
      b.push(subtitulo('Garantias'));
      b.push(grade(garantias, Math.max(2, garantias.length), cartao));
    }
    b.push(P([R('Depois da instalação: ', { b: true, color: '92400E' }), R('você recebe o acesso ao aplicativo de monitoramento, a documentação do projeto e as orientações de limpeza dos módulos' +
      (fone ? '. Qualquer dúvida, fale com a gente pelo WhatsApp ' + fone + '.' : '.'), { color: '57534E', sz: 19 })], { left: { sz: 18, space: 6, color: 'F6A81C' }, shd: 'FFFBEB', before: 220, after: 80 }));

    /* ---------- PRÓXIMOS PASSOS */
    abrir('Próximos passos', 'Gostou? Em três passos começamos o seu projeto.', true);
    const passo3 = function (n, tit, txt) {
      return TC([T(String(n), { jc: 'center', after: 40 }, { b: true, color: '2563EB', sz: 30 }), T(tit, { jc: 'center', after: 30 }, { b: true, color: AZUL, sz: 22 }), T(txt, { jc: 'center' }, { color: '475569', sz: 17 })],
        { w: 2900, fill: 'F8FAFF', borda: { sz: 6, cor: 'DBEAFE' }, mar: { t: 140, b: 140, l: 140, r: 140 }, vAlign: 'top' });
    };
    const seta = function () { return TC(T('➜', { jc: 'center' }, { color: 'F6A81C', sz: 28 }), { w: 330, semBorda: true }); };
    b.push(TBL([2900, 330, 2900, 330, 2900], [TR([
      passo3(1, 'Aprovação', 'Assine abaixo' + (fone ? ' ou responda pelo WhatsApp.' : '.')), seta(),
      passo3(2, 'Contrato e pagamento', 'Formalizamos o contrato e a forma de pagamento escolhida.'), seta(),
      og ? passo3(3, 'Visita técnica', 'Conferimos o local e as cargas e agendamos a instalação.') : passo3(3, 'Vistoria e projeto', 'Visitamos o local e damos entrada' + (conc ? ' na ' + conc : ' na concessionária') + '.')
    ], false, { naoQuebrar: true })]));
    b.push(P([R('Esta proposta foi emitida em ', { color: '78350F', sz: 22 }), R(U.dataBR(p.data), { b: true, color: '78350F', sz: 22 }), R(' e é válida até ', { color: '78350F', sz: 22 }),
      R(validoAte, { b: true, color: '78350F', sz: 22 }), R('.', { color: '78350F', sz: 22 })], { jc: 'center', shd: 'FFFBEB', before: 240, after: 160, top: { sz: 6, space: 6, color: 'FDE68A' }, bottom: { sz: 6, space: 6, color: 'FDE68A' } }));
    b.push(subtitulo('Considerações importantes'));
    const cons = [];
    if (temFV) cons.push('A geração foi estimada com dados de irradiação solar' + (r.cidade ? ' de ' + cidadeUF.replace(' / ', '/') : '') + (r.localidade && r.localidade.fonte ? ' (' + r.localidade.fonte + ')' : '') + ' e varia conforme o clima de cada mês.');
    if (t3 && t3.perda >= 0.0005) cons.push('A geração já desconta ' + U.fmt(t3.perda * 100, 1) + '% de perda por sombra, calculada com as medidas do telhado e o que existe hoje em volta dele.');
    if (og) {
      cons.push('O sistema foi dimensionado para as cargas informadas, pelo mês de menor sol (' + C.MESES_CURTOS[og.mesCritico] + ') e para ' + U.fmtSmart(og.autonomiaDesejada, 1) +
        ' dia(s) sem sol. Cargas novas ou maiores pedem a ampliação do gerador e das baterias.');
      if (comDiesel) cons.push('A comparação com o gerador a diesel considera ' + U.fmtSmart(f.litrosKwh, 2) + ' L/kWh, o diesel a ' + U.brl(f.dieselPreco) + '/L e reajuste de ' + U.fmtSmart(prem.offgrid.reajusteDiesel * 100, 1) + '% ao ano.');
      cons.push('A manutenção é simples: limpar os módulos a cada 6 a 12 meses e manter as baterias em local ventilado, protegido do sol e da chuva.');
      cons.push(comPassos ? 'Os prazos de cada etapa estão no passo a passo desta proposta.' : 'Após a aprovação, combinamos com você as datas de cada etapa.');
    } else {
    cons.push('A economia considera o consumo informado, a tarifa atual da ' + (conc || 'concessionária') + ', reajuste de ' + U.fmtSmart(prem.inflacaoTarifa * 100, 1) + '% ao ano' + (temFV ? ' e a cobrança gradual do Fio B prevista na Lei 14.300/2022' + (ecrIncl ? ', além do ECR' : '') + '.' : '.'));
    if (!regrasDet && (ecrD || hcD)) {
      // uma consideração só para as duas regras: as premissas usadas e o que não muda na proposta
      const nomes = [ecrD ? 'o ECR (REN ANEEL 1.176/2026)' : null, hcD ? 'a Tarifa Hora Certa (REN ANEEL 1.192/2026)' : null].filter(Boolean);
      const base = [ecrD ? 'o fator de ' + pctTxt(ecrD.fator) + (ecrD.fonte ? ' (' + ecrD.fonte.replace(/\s*\(.*\)\s*$/, '') + ')' : '') : null, hcD && hcD.desde != null ? 'o consumo estimado por horário' : null].filter(Boolean);
      const txR = 'As contas d' + nomes.join(' e d') + ' seguem as regras atuais' + (base.length ? ', com ' + base.join(' e ') : '') +
        '. Se a ANEEL ou a distribuidora mudarem regras, valores ou horários, muda a economia estimada, mas não o preço, os equipamentos nem as garantias desta proposta.';
      cons.push(txR);
    }
    if (hcD && regrasDet) cons.push((hcD.desde != null ? 'A partir de ' + hcD.desde + ', a conta segue a Tarifa Hora Certa (REN ANEEL 1.192/2026), com o consumo estimado por horário (' +
      U.fmtSmart(hcD.perfil.p * 100, 1) + '% na ponta)' : 'Com o sistema, a conta continua na tarifa convencional; sem ele, entraria na Tarifa Hora Certa (REN ANEEL 1.192/2026) em ' +
      hcD.desdeSem + ', o que a economia estimada já considera') +
      '. Os horários e as tarifas são definidos pela distribuidora; mudanças neles alteram a economia estimada, mas não o preço, os equipamentos nem as garantias desta proposta.');
    if (ecrD && regrasDet) cons.push(ecrIncl
      ? 'O ECR (Lei 15.269/2025 e REN ANEEL 1.176/2026) foi calculado com o fator de ' + pctTxt(ecrD.fator) + (ecrD.fonte ? ', ' + ecrD.fonte : '') +
        '. O fator é definido e revisado pela ANEEL; mudanças nele alteram a economia estimada, mas não o preço, os equipamentos nem as garantias desta proposta.'
      : 'Os valores desta proposta não incluem o ECR (Lei 15.269/2025 e REN ANEEL 1.176/2026); o efeito estimado, com o fator de ' + pctTxt(ecrD.fator) +
        ', está na seção "Quanto você economiza". A cobrança e o fator são definidos pela ANEEL e não alteram o preço, os equipamentos nem as garantias desta proposta.');
    if (temFV) cons.push('A manutenção é simples: recomendamos limpar os módulos a cada 6 a 12 meses, principalmente na época seca.');
    cons.push((comPassos ? 'Os prazos de cada etapa estão no passo a passo desta proposta' : 'Após a aprovação, combinamos com você as datas de cada etapa') +
      '; a ligação do sistema depende da aprovação da ' + (conc || 'concessionária') + '.');
    }
    cons.forEach(function (x) { b.push(P([R('•  ', { b: true, color: 'F6A81C' }), R(x, { sz: 19 })], { after: 60, ind: 120 })); });
    const hlc = encaixar(logo.w, logo.h, 1600200, 800100);
    const contato = [T(emp.razao, { after: 40 }, { b: true, color: AZUL, sz: 24 })];
    if (fone) contato.push(T('WhatsApp / telefone: ' + fone, { after: 20 }, { b: true, color: '15803D', sz: 19 }));
    if (emp.email) contato.push(T('E-mail: ' + emp.email, { after: 20 }, { sz: 18 }));
    const endEmp = [emp.endereco, emp.bairro, [emp.cidade, emp.uf].filter(Boolean).join('/')].filter(Boolean).join(' — ');
    if (endEmp) contato.push(T(endEmp, { after: 20 }, { sz: 18 }));
    contato.push(T(['CNPJ ' + emp.cnpj, emp.registro ? emp.registroTipo + ' ' + emp.registro : '', emp.horarioAtendimento || ''].filter(Boolean).join(' · '), null, { color: CINZA, sz: 17 }));
    b.push(P([], { after: 120 }));
    b.push(TBL([2800, 6560], [TR([TC(P(IMG('logo', hlc.cx, hlc.cy, 'Logotipo'), { jc: 'center' }), { w: 2800, fill: BRANCO, borda: { sz: 6, cor: 'E2E8F0' }, mar: { t: 120, b: 120, l: 120, r: 120 } }),
      TC(contato, { w: 6560, fill: BRANCO, borda: { sz: 6, cor: 'E2E8F0' }, mar: { t: 120, b: 120, l: 220, r: 140 } })], false, { naoQuebrar: true })]));
    b.push(vazio());
    const centro = { after: 80, jc: 'center' };
    const linhaAss = { top: { sz: 4, space: 0, color: '000000' }, before: 520, jc: 'center' };
    const colEmp = [
      T(emp.responsavel || emp.razao, linhaAss, { b: true }),
      T(emp.cargo || 'Responsável Técnico', { jc: 'center' }, { color: CINZA, sz: 18 }),
      T(emp.razao, centro, { color: CINZA, sz: 17 })
    ];
    const colCli = [
      T(nomeCliente, linhaAss, { b: true }),
      T('Contratante — de acordo', { jc: 'center' }, { color: CINZA, sz: 18 }),
      T('Data: ____/____/________', centro, { color: CINZA, sz: 17 })
    ];
    b.push(TBL([4680, 4680], [TR([TC(colEmp, { w: 4680, semBorda: true, mar: { t: 0, b: 0, l: 240, r: 240 } }), TC(colCli, { w: 4680, semBorda: true, mar: { t: 0, b: 0, l: 240, r: 240 } })], false, { naoQuebrar: true })]));
    b.push(vazio());
    b.push(T(og ? '"Energia própria, limpa e silenciosa — onde a rede não chega."' : t(textos.slogan), { top: { sz: 6, space: 4, color: DOURADO }, before: 100, jc: 'center' }, { color: AZUL }));

    /* ---------- cabeçalho e rodapé */
    const hl = encaixar(logo.w, logo.h, 1238250, 666750);
    const cabTexto = nomeCliente + '  |  ' + p.numero + '  |  ' + r.resumoCabecalho;
    const cabecalho = [
      TBL([3600, 5760], [TR([
        TC(P(IMG('logo', hl.cx, hl.cy, 'Logotipo')), { w: 3600, semBorda: true }),
        TC(T(cabTexto, { jc: 'right' }, { color: CINZA, sz: 16 }), { w: 5760, semBorda: true, vAlign: 'bottom' })
      ])]),
      P([], { bottom: { sz: 8, space: 2, color: AZUL } })
    ];
    const rodTexto = [emp.razao, 'CNPJ ' + emp.cnpj, emp.registro ? emp.registroTipo + ' ' + emp.registro : '', [emp.cidade, emp.uf].filter(Boolean).join('/')]
      .filter(Boolean).join('  │  ');
    const rodape = [T(rodTexto, { top: { sz: 6, space: 2, color: AZUL }, before: 80, jc: 'center' }, { color: CINZA, sz: 16 })];

    return { papel: papel, k: k, corpo: b, cabecalho: cabecalho, rodape: rodape, imagens: imagens };
  }

  /* ------------------------------------------------------------ recursos compartilhados */

  /** Logotipo em JPEG/PNG (bytes + dataURL) com dimensões, convertendo outros formatos para PNG. */
  async function prepararLogo(dataURL) {
    const src = dataURL || App.LOGO_PADRAO;
    const img = await U.loadImage(src);
    const mime = (String(src).match(/^data:([^;,]+)/) || [])[1] || '';
    let url = src, ext;
    if (mime === 'image/jpeg' || mime === 'image/png') {
      ext = mime === 'image/png' ? 'png' : 'jpg';
    } else {
      const cv = document.createElement('canvas');
      cv.width = img.naturalWidth || 600;
      cv.height = img.naturalHeight || 300;
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      url = cv.toDataURL('image/png');
      ext = 'png';
    }
    return { dataURL: url, bytes: U.dataURLtoBytes(url), ext: ext, w: img.naturalWidth || 1400, h: img.naturalHeight || 752 };
  }

  /** Gráfico de produção da proposta: o mesmo do contrato, com o consumo médio (ou mês a mês, quando varia). */
  function dadosGrafico(r, ctx) {
    const prem = r.premissas || ctx.premissas;
    return App.Chart.dadosProducao({
      kwp: r.kwp, meses: C.producaoMensal(r), consumo: r.consumoMeses, rotuloConsumo: 'Consumo Médio',
      subtitulo: C.descricaoSistema(r, prem), pr: prem.pr * 100
    });
  }

  /** Por que o estudo do telhado não aparece neste arquivo, quando ninguém escolheu isso; vazio se a página sai, se foi escolha ou se não há estudo. */
  function avisoEstudo(p, r) {
    const t = r.telhado3d, motivo = t ? t.ignorado || t.mudou.join('; ') : '', dica = ' Abra o Telhado 3D e toque em "Usar na proposta".', g = !t && r.permiteFV && App.Telhado.guardado ? App.Telhado.guardado(p.id) : null;
    return motivo && p.sombraModo === 'pagina' ? 'A página das sombras ficou fora deste arquivo: o estudo ' + motivo + '.' + dica
      : t && p.sombraModo === 'calculo' && !t.ignorado && !t.est.semPagina ? 'O estudo do telhado entrou na conta, mas a página das sombras está desligada. Para mostrar, escolha na seção Telhado 3D e sombras.'
        : g && !g.saiu ? 'O estudo do telhado ficou fora deste arquivo: ele ainda não está na proposta.' + dica : '';
  }

  /** Calcula a proposta e reúne tudo o que os geradores precisam. */
  async function preparar(p, ctx) {
    ctx = ctx || C.contexto();
    const r = C.calcular(p, ctx);
    const cliente = (ctx.clientes || []).find(function (c) { return c.id === p.clienteId; }) || p.clienteSnapshot || null;
    const logo = await prepararLogo(ctx.empresa.logo);
    const grafico = r.permiteFV && r.kwp > 0 ? App.Chart.producaoDataURL(dadosGrafico(r, ctx)) : null;
    // página "As sombras no seu telhado": as imagens saem do estudo em 3D; se o aparelho não desenhar, a proposta sai sem ela e avisa
    let sombras = null;
    if (r.telhado3d && r.telhado3d.pagina && App.Telhado3D) {
      try { sombras = await App.Telhado3D.fotos(r.telhado3d.est, { telhado: p.telhado }); }
      catch (e) {
        console.warn('página das sombras:', e && e.message);
        if (App.UI && App.UI.toast) App.UI.toast('A página "As sombras no seu telhado" ficou fora deste arquivo: o desenho em 3D não abriu. Verifique a internet e gere de novo.', 'erro', 8000);
      }
    }
    const fora = avisoEstudo(p, r);
    if (fora && App.UI && App.UI.toast) App.UI.toast(fora, 'aviso', 8000);
    const modelo = montar(p, r, ctx, cliente, logo, sombras);
    const nomeCliente = (cliente && cliente.nome) || 'Cliente';
    const nomeBase = 'Proposta_Solar_' + U.slug(nomeCliente) + '_' + String(p.data || U.todayISO()).replace(/-/g, '');
    return { ctx: ctx, r: r, cliente: cliente, nomeCliente: nomeCliente, logo: logo, grafico: grafico, modelo: modelo, nomeBase: nomeBase };
  }

  App.Documento = {
    montar: montar, preparar: preparar, prepararLogo: prepararLogo, dadosGrafico: dadosGrafico, avisoEstudo: avisoEstudo, COR: COR,
    // construtores de nós reaproveitados pelos demais documentos (contrato e proposta avulsa)
    nos: {
      R: R, P: P, T: T, IMG: IMG, TC: TC, TR: TR, TBL: TBL, encaixar: encaixar, substituir: substituir, decimais: decimais,
      tabela: tabela, kv: kv, titulo: titulo, vazio: vazio
    }
  };
})(window.App);
