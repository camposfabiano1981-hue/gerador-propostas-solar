/*
 * Anúncios (Marketing): a arte para o Instagram/Facebook e o texto do anúncio, no padrão das artes da empresa — foto grande, faixa
 * azul por cima da foto com o título, quadro de destaque com borda dourada, itens com ✓, botão dourado e o rodapé branco com o
 * logotipo. Modelos: obra entregue, kit em destaque, tabela de kits, kit híbrido, financiamento, comércio com refrigeração e
 * fazenda (off-grid), e o "kit solar em kWh/mês" (cabeçalho branco com o logotipo, a geração em laranja, os serviços com ícones e os
 * dois WhatsApp). Kit em destaque, híbrido e geração viram carrossel: uma arte por kit. A foto vem dos Projetos realizados ou é
 * enviada na hora; sem foto, entra uma cena ilustrada no mesmo enquadramento. Os kits do cadastro trazem potência, módulos, inversor, geração, a conta que cobrem e o preço pela fórmula da
 * proposta. Formatos: feed/anúncio 4:5 (1080 × 1350) e Stories/Reels 9:16 (1080 × 1920). Desenhado no navegador (canvas).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const A = {};

  A.MODELOS = [
    { v: 'obra', t: 'Obra entregue (foto da obra e a economia)', tpl: 'painel', cena: 'casa', kits: 0 },
    { v: 'geracao', t: 'Kit solar — geração em kWh/mês (carrossel: uma arte por kit)', tpl: 'geracao', cena: 'kit', kits: 1, carrossel: true },
    { v: 'destaque', t: 'Kit em destaque, com o preço (carrossel: uma arte por kit)', tpl: 'painel', cena: 'casa', kits: 1, carrossel: true },
    { v: 'tabela', t: 'Tabela de kits (2 ou 3, pela conta de luz)', tpl: 'tabela', kits: 3 },
    { v: 'hibrido', t: 'Kit híbrido com bateria (falta de luz)', tpl: 'painel', cena: 'noite', kits: 1, carrossel: true },
    { v: 'financiamento', t: 'Financiamento (conta de hoje × parcela)', tpl: 'comparativo', kits: 0 },
    { v: 'comercio', t: 'Comércio com refrigeração', tpl: 'painel', cena: 'comercio', kits: 0 },
    { v: 'fazenda', t: 'Fazenda — off-grid e híbrido (sem diesel)', tpl: 'painel', cena: 'fazenda', kits: 0 },
    { v: 'marcas', t: 'Marcas que trabalhamos (inversores e módulos, com os logotipos)', tpl: 'marcas', kits: 0 }
  ];
  /**
   * Marcas que a empresa trabalha (arte das marcas), já com o logotipo de cada uma (assets/marcas). Um logotipo enviado na tela
   * (fotoId) vale no lugar do que vem pronto (logo).
   */
  const LOGOS = 'assets/marcas/';
  A.MARCAS_PADRAO = {
    inversores: [['Huawei', 'huawei'], ['Sungrow', 'sungrow'], ['Solplanet', 'solplanet'], ['Solis', 'solis'], ['SOFAR', 'sofar'], ['GoodWe', 'goodwe']],
    modulos: [['Hanersun', 'hanersun'], ['Osda', 'osda'], ['DMEGC', 'dmegc'], ['JA Solar', 'ja-solar'], ['Ronma', 'ronma'], ['Trina Solar', 'trina-solar']]
  };
  // a lista do padrão da versão anterior (sem logotipos): quem não mexeu nela passa a ter a lista nova, com os logotipos
  const MARCAS_ANTIGAS = { inversores: 'Sungrow|Huawei|Sofar|GoodWe|Solis|Solplanet', modulos: 'JinkoSolar|DMEGC|Ronma|OSDA|Trina Solar|JA Solar' };
  A.MAX_MARCAS = 8;
  const GRUPOS_MARCAS = [{ k: 'inversores', rotulo: 'Inversores' }, { k: 'modulos', rotulo: 'Módulos fotovoltaicos' }];
  const marcasPadrao = function () {
    const o = {};
    GRUPOS_MARCAS.forEach(function (gr) { o[gr.k] = A.MARCAS_PADRAO[gr.k].map(function (m) { return { nome: m[0], fotoId: '', logo: LOGOS + m[1] + '.png' }; }); });
    return o;
  };
  /** O logotipo pronto de uma marca conhecida pelo nome ("Trina" → assets/marcas/trina-solar.png), ou ''. */
  A.logoPadrao = function (nome) {
    const k = chaveMarca(nome);
    if (k.length < 3) return '';
    let achou = '';
    GRUPOS_MARCAS.forEach(function (gr) {
      A.MARCAS_PADRAO[gr.k].forEach(function (m) { const km = chaveMarca(m[0]); if (!achou && (km === k || (k.length >= 4 && km.indexOf(k) === 0) || k.indexOf(km) === 0)) achou = LOGOS + m[1] + '.png'; });
    });
    return achou;
  };
  /** Chave do logotipo de uma marca nos recursos da arte: o enviado (fotoId) ou o que vem pronto (logo). */
  A.chaveLogo = function (it) { return it ? (it.fotoId || (it.logo ? 'arq:' + it.logo : '')) : ''; };
  /** Artes de um carrossel (o Instagram aceita até 20; 10 já é muito). */
  A.MAX_CARROSSEL = 10;
  A.FORMATOS = [
    { v: 'feed', t: 'Feed e anúncio — 1080 × 1350 (4:5)', w: 1080, h: 1350 },
    { v: 'stories', t: 'Stories e Reels — 1080 × 1920 (9:16)', w: 1080, h: 1920 }
  ];
  const C = { azul: '#0A2763', azul2: '#1E3A8A', marinho: '#08265B', ouro: '#F6A81C', ouro2: '#FFC233', branco: '#FFFFFF', claro: '#DCE6FA', cinza: '#3A4A6B', vermelho: '#A52A1E' };
  A.CORES = C;
  const NOTA = 'Valores de referência, sujeitos a vistoria técnica e à disponibilidade. Financiamento sujeito a análise de crédito.';
  // textos de cada modelo ({cidade}, {kwp}, {economia}, {preco}, {conta} vêm dos dados); em branco na tela = estes
  const PADROES = {
    geracao: { titulo: 'KIT SOLAR', subtitulo: 'Geração média estimada', destaque: 'O próximo passo para a sua energia.', itens: 'Projeto\nInstalação\nHomologação',
      local: '{regiao} e região', chamada: 'Solicite seu orçamento', nota: 'Geração sujeita ao dimensionamento, ao local e ao clima. Imagem ilustrativa.',
      notaPreco: 'Preço de referência, sujeito a vistoria técnica. Geração conforme o dimensionamento, o local e o clima. Imagem ilustrativa.', precoRotulo: 'à vista' },
    obra: { titulo: 'Mais uma obra entregue em {cidade}!', destaque: 'R$ {economia} a menos por mês na conta de luz*',
      itens: 'Projeto e homologação com a distribuidora\nInstalação com equipe técnica local\nGeração acompanhada pelo celular',
      chamada: 'Simule sua economia pelo WhatsApp', nota: '*Sistema de {kwp} kWp deste cliente. A economia varia conforme o consumo e o telhado.' },
    destaque: { titulo: 'Kit solar {kwp} kWp instalado', destaque: 'R$ {preco} à vista', destaque2: 'ou financiado — simule a parcela',
      itens: '{modulos}\n{inversor}\nProjeto, homologação e instalação', chamada: 'Peça sua simulação pelo WhatsApp', nota: NOTA },
    tabela: { titulo: 'Escolha o kit solar ideal para *a sua conta*', itens: 'Todos instalados: projeto, homologação, estrutura e inversor inclusos',
      chamada: 'Mande sua conta de luz pelo WhatsApp', nota: NOTA },
    hibrido: { titulo: 'Faltou luz? Sua casa continua ligada.', destaque: 'Energia solar com bateria de lítio', destaquePreco: 'A partir de R$ {preco} à vista',
      itens: 'Economia de dia e reserva quando a rede cai\nGeladeira, iluminação, internet e bombas\nProjeto, homologação e instalação',
      chamada: 'Peça seu orçamento pelo WhatsApp', nota: 'Autonomia conforme as cargas e a capacidade da bateria.' },
    financiamento: { titulo: 'Sua conta de luz pode virar *investimento*',
      subtitulo: 'Com o financiamento solar, a parcela pode ficar próxima do que você já paga de energia — e a economia continua por mais de 20 anos.',
      chamada: 'Simule pelo WhatsApp', nota: 'Exemplo ilustrativo. Valores conforme análise de crédito e consumo.' },
    comercio: { titulo: 'Câmara fria e freezer ligados o dia todo?', destaque: 'O sol de {cidade} pode pagar boa parte dessa energia.',
      itens: 'Especialistas em refrigeração e energia solar\nAnálise do consumo do seu comércio\nPrazo de retorno e rentabilidade',
      chamada: 'Agende uma visita técnica sem custo', nota: 'Análise técnica sem compromisso. Economia conforme o consumo e o local.' },
    marcas: { titulo: 'Marcas que *trabalhamos*', subtitulo: 'Equipamentos de primeira linha, com garantia de fábrica', chamada: 'Solicite seu orçamento',
      nota: 'Marcas conforme o projeto e a disponibilidade. As marcas e os logotipos pertencem aos respectivos fabricantes.' },
    fazenda: { titulo: 'Energia na fazenda sem depender do gerador a diesel', destaque: 'Comparamos com o custo do diesel e mostramos em quanto tempo o sistema se paga.',
      itens: 'Sistemas off-grid e híbridos com baterias\nSede, bombeamento de água e refrigeração\nAtendimento no Pantanal e região',
      chamada: 'Fale com nossa equipe técnica', nota: 'Dimensionamento conforme as cargas e o local.' }
  };
  A.PADROES = PADROES;
  A.modelo = function (v) { return A.MODELOS.find(function (m) { return m.v === v; }) || A.MODELOS.find(function (m) { return m.v === 'destaque'; }); };

  /* ------------------------------------------------------------ dados */

  A.novoKit = function () { return { kitId: '', nome: '', kwp: '', modulos: '', inversor: '', geracao: '', conta: '', contaManual: false, preco: '', destaque: false }; };
  A.padrao = function (empresa) {
    return { modelo: 'obra', formato: 'feed', kits: [A.novoKit()], titulo: '', subtitulo: '', destaque: '', itens: '', chamada: '', nota: '',
      whatsapp: (empresa && empresa.telefone) || '', whatsapp2: '', local: '', mostrarPreco: true, precoRotulo: '', mostrarEquip: true, mostrarConta: true,
      marcasSlide: false, marcasPos: 'fim', marcasTitulo: '', marcasFrase: '', marcas: marcasPadrao(),
      codigo: '', campanhaCanal: 'instagram', linkNoTexto: false, validade: '', cidade: (empresa && empresa.cidade) || '', uf: (empresa && empresa.uf) || '',
      economia: '', kwpObra: '', conta: '650',
      projetoId: '', fotoN: 1, fotoId: '' };
  };
  /** Estado gravado (Configurações › anuncios) completado com os padrões (inclusive o gravado na versão anterior). */
  A.estado = function (salvo, empresa) {
    const s = Object.assign({}, salvo || {});
    if (s.inclusos && !s.itens) s.itens = s.inclusos;   // versão anterior
    const st = Object.assign(A.padrao(empresa), s);
    if (!A.MODELOS.some(function (m) { return m.v === st.modelo; })) st.modelo = 'obra';
    st.kits = (Array.isArray(st.kits) && st.kits.length ? st.kits : [A.novoKit()]).map(function (k) { return Object.assign(A.novoKit(), k); });
    const mc = st.marcas && typeof st.marcas === 'object' ? st.marcas : marcasPadrao(), pad = marcasPadrao();
    st.marcas = {};
    GRUPOS_MARCAS.forEach(function (gr) {
      const lista = Array.isArray(mc[gr.k]) ? mc[gr.k] : [];
      // a lista antiga do padrão, sem nada enviado: vira a lista nova, já com os logotipos
      if (lista.map(function (x) { return x && x.nome; }).join('|') === MARCAS_ANTIGAS[gr.k] && !lista.some(function (x) { return x && x.fotoId; })) { st.marcas[gr.k] = pad[gr.k]; return; }
      st.marcas[gr.k] = lista.map(function (x) {
        const nome = String((x && x.nome) || '');
        // marca conhecida sem logotipo: ganha o que vem pronto (logo '' = tirado de propósito)
        return { nome: nome, fotoId: (x && x.fotoId) || '', logo: x && typeof x.logo === 'string' ? x.logo : A.logoPadrao(nome) };
      });
    });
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
    const out = { kitId: kit.id, nome: '', kwp: '', modulos: '', inversor: '', geracao: '', conta: '', contaManual: false, preco: '' };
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

  /** Tarifa de referência (R$/kWh, com os tributos) da localidade da cidade (ou a primeira cadastrada), pelo cálculo da proposta. */
  A.tarifaReferencia = function (ctx, cidade, uf) {
    const Cc = App.Calc;
    if (!Cc || !ctx) return 0;
    try {
      const p = Cc.novaProposta(ctx), sl = function (x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
      const loc = cidade ? (ctx.localidades || []).find(function (l) { return sl(l.cidade) === sl(cidade) && (!uf || !l.uf || l.uf === uf); }) : null;
      if (loc) { p.localidadeId = loc.id; if (loc.concessionariaId) p.concessionariaId = loc.concessionariaId; }
      const r = Cc.calcular(Object.assign({}, p, { consumoMedio: 500 }), ctx);
      return r.tarifa > 0 ? r.tarifa : 0;
    } catch (e) { return 0; }
  };
  /** Conta de luz que o kit atende: geração × tarifa, arredondada a R$ 50 (a mesma conta do cadastro de kits). */
  A.contaPelaGeracao = function (geracao, tarifa) { return n(geracao) > 0 && tarifa > 0 ? String(arred(n(geracao) * tarifa, 50)) : ''; };

  /** Dados de um projeto realizado para o modelo "obra entregue": cidade, potência e economia por mês. */
  A.dadosDoProjeto = function (pj) {
    return { projetoId: pj.id, cidade: String(pj.cidade || '').trim(), kwpObra: n(pj.potenciaKwp) > 0 ? kwpTxt(pj.potenciaKwp) : '', economia: n(pj.economiaMes) > 0 ? String(Math.round(n(pj.economiaMes))) : '' };
  };

  /** Os kits que entram no anúncio (preenchidos), conforme o modelo: nenhum, até 3 (tabela) ou um por arte do carrossel. */
  A.kitsDoAnuncio = function (st) {
    const m = A.modelo(st.modelo);
    if (!m.kits) return [];
    const ks = (st.kits || []).filter(function (k) { return n(k.kwp) > 0 || String(k.nome || '').trim() || n(k.preco) > 0 || n(k.geracao) > 0; });
    return ks.slice(0, m.carrossel ? A.MAX_CARROSSEL : m.kits);
  };
  /** Quantas artes o anúncio tem: uma por kit nos modelos de carrossel (mais a das marcas, se incluída); senão, uma. */
  A.slides = function (st) {
    const m = A.modelo(st.modelo);
    return m.carrossel ? Math.max(1, A.kitsDoAnuncio(st).length) + (st.marcasSlide ? 1 : 0) : 1;
  };
  /** O que é a arte `i`: a das marcas ({marcas: true}) ou a de um kit ({kit: j}). */
  A.slide = function (st, i) {
    i = i || 0;
    const m = A.modelo(st.modelo);
    if (m.tpl === 'marcas') return { marcas: true };
    if (!m.carrossel || !st.marcasSlide) return { kit: i };
    if (st.marcasPos === 'inicio') return i === 0 ? { marcas: true } : { kit: i - 1 };
    return i === A.slides(st) - 1 ? { marcas: true } : { kit: i };
  };
  /** Posição no carrossel da arte do kit `j` (a das marcas no começo empurra uma casa). */
  A.indiceDoKit = function (st, j) { return A.modelo(st.modelo).carrossel && st.marcasSlide && st.marcasPos === 'inicio' ? j + 1 : j; };
  const juntar = function (l) { return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : (l[0] || ''); };
  // nome de arquivo ou de marca reduzido às letras e números ("Logo_Trina-Solar.png" → "trinasolar")
  const chaveMarca = function (s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\.[a-z0-9]{2,5}$/, '')
      .replace(/(logotipo|logomarca|logo|marca|transparente|colorido|oficial|fundo|png|jpg)/g, ' ').replace(/[^a-z0-9]/g, '');
  };
  /** A marca da lista que corresponde ao arquivo do logotipo ("huawei-logo.png" → Huawei; "trina.png" → Trina Solar), ou null. */
  A.marcaDoArquivo = function (lista, arquivo) {
    const f = chaveMarca(arquivo);
    if (f.length < 2) return null;
    const ks = (lista || []).map(function (m) { return chaveMarca(m.nome); });
    let i = ks.findIndex(function (k) { return k && k === f; });
    if (i < 0) i = ks.findIndex(function (k) { return k.length >= 3 && f.indexOf(k) >= 0; });
    if (i < 0) i = ks.findIndex(function (k) { return f.length >= 4 && k.indexOf(f) >= 0; });
    return i >= 0 ? lista[i] : null;
  };
  /** Nome de uma marca nova pelo arquivo ("hanersun-logo.png" → "Hanersun"). */
  A.nomeDoArquivo = function (arquivo) {
    const b = String(arquivo || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ')
      .replace(/(logotipo|logomarca|logo|transparente|colorido|oficial)/gi, ' ').replace(/\s+/g, ' ').trim();
    return b.split(' ').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ') || 'Marca';
  };

  /** Textos e marcas da arte das marcas (inversores e módulos, com os logotipos). */
  A.textosMarcas = function (st) {
    const m = A.modelo(st.modelo), P = PADROES.marcas, T = A.textos(st, 0), proprio = m.tpl === 'marcas';
    const lista = function (k) {
      return ((st.marcas || {})[k] || []).filter(function (x) { return String(x.nome || '').trim() || x.fotoId || x.logo; }).slice(0, A.MAX_MARCAS)
        .map(function (x) { return { nome: String(x.nome || '').trim(), fotoId: x.fotoId || '', logo: x.logo || '' }; });
    };
    return {
      titulo: String(st.marcasTitulo || '').trim() || P.titulo, subtitulo: String(st.marcasFrase || '').trim() || P.subtitulo,
      grupos: GRUPOS_MARCAS.map(function (gr) { return { k: gr.k, rotulo: gr.rotulo, itens: lista(gr.k) }; }),
      chamada: T.chamada, whatsapp: T.whatsapp, whatsapp2: proprio || m.tpl === 'geracao' ? String(st.whatsapp2 || '').trim() : '',
      nota: proprio ? T.nota : P.nota, validade: ''
    };
  };
  const linhaMarcas = function (M) {
    return M.grupos.filter(function (gr) { return gr.itens.length; }).map(function (gr) { return gr.rotulo.toLowerCase() + ': ' + juntar(gr.itens.map(function (x) { return x.nome || 'marca'; })); }).join('; ');
  };

  /** Textos efetivos da arte `i` (os em branco = os do modelo), com os dados no lugar de {cidade}, {kwp}, {preco}, {geracao}… */
  A.textos = function (st, i) {
    const m = A.modelo(st.modelo), P = PADROES[m.v], k = A.kitsDoAnuncio(st)[i || 0] || A.novoKit();
    const cid = String(st.cidade || '').trim(), uf = String(st.uf || '').trim();
    const dados = {
      cidade: cid || 'sua cidade', kwp: m.v === 'obra' ? kwpTxt(st.kwpObra) : kwpTxt(k.kwp), economia: A.reais(st.economia),
      preco: A.reais(k.preco), conta: A.reais(st.conta), modulos: k.modulos || '', inversor: k.inversor || '', bateria: k.bateria || '', uf: uf,
      geracao: n(k.geracao) > 0 ? A.reais(k.geracao) : '', regiao: cid ? cid + (uf ? '-' + uf : '') : ''
    };
    const troca = function (s) { return String(s || '').replace(/\{(\w+)\}/g, function (_, c) { return dados[c] != null ? dados[c] : ''; }); };
    const t = function (campo, padrao) { return troca(String(st[campo] || '').trim() || (padrao != null ? padrao : P[campo]) || ''); };
    let destaque = t('destaque');
    if (m.v === 'hibrido' && !String(st.destaque || '').trim() && n(k.preco) > 0) destaque = troca(P.destaquePreco);
    if (m.v === 'obra' && !String(st.destaque || '').trim() && !(n(st.economia) > 0)) destaque = 'Energia solar com economia todos os meses';
    if (m.v === 'destaque' && !String(st.destaque || '').trim() && !(n(k.preco) > 0)) destaque = 'Peça o preço do seu kit';
    const itens = t('itens').split('\n').map(function (s) { return s.trim(); }).filter(Boolean).concat(m.v === 'destaque' && k.bateria ? [k.bateria] : []);
    let nota = t('nota'), local = t('local');
    if (!String(st.local || '').trim() && !cid) local = '';
    // kit solar em kWh/mês: o preço à vista do kit (o informado no kit), quando "mostrar o preço" está marcado
    const preco = m.tpl === 'geracao' && st.mostrarPreco !== false && n(k.preco) > 0 ? A.reais(k.preco) : '';
    // equipamentos do kit (módulos, inversor e bateria): selos no kit em kWh/mês e a composição no quadro do híbrido
    const equip = st.mostrarEquip !== false && (m.tpl === 'geracao' || m.v === 'hibrido') ? [k.modulos, k.inversor, k.bateria].map(function (x) { return String(x || '').trim(); }).filter(Boolean) : [];
    if (preco && !String(st.nota || '').trim()) nota = P.notaPreco;
    // a conta de luz que o kit atende ("Para conta de luz de até R$ 750/mês"): no lugar da frase do modelo (a frase própria continua)
    const contaKit = m.tpl === 'geracao' && st.mostrarConta !== false && n(k.conta) > 0 ? A.reais(k.conta) : '';
    if (contaKit && !String(st.destaque || '').trim()) destaque = '';
    if (m.v === 'obra' && !String(st.nota || '').trim() && !(n(st.kwpObra) > 0)) nota = '*A economia varia conforme o consumo e o telhado.';
    return {
      titulo: t('titulo'), subtitulo: t('subtitulo'), destaque: destaque,
      destaque2: m.v === 'destaque' && n(k.preco) > 0 ? troca(P.destaque2) : (m.v === 'hibrido' && equip.length ? equip.map(function (x) { return x.replace(/ /g, '\u00a0'); }).join(' · ') : ''), equip: equip,
      itens: itens, chamada: t('chamada'), nota: nota, validade: st.validade ? 'Condição válida até ' + U.dataBR(st.validade) : '',
      preco: preco, precoRotulo: preco ? t('precoRotulo') : '', contaKit: contaKit,
      whatsapp: String(st.whatsapp || '').trim(), whatsapp2: m.tpl === 'geracao' ? String(st.whatsapp2 || '').trim() : '', conta: dados.conta,
      numero: dados.geracao, local: m.tpl === 'geracao' ? local : '', kit: k
    };
  };

  /** Texto do anúncio (para colar no Gerenciador de Anúncios, no Instagram ou no WhatsApp). */
  A.texto = function (st) {
    const m = A.modelo(st.modelo), T = A.textos(st), ks = A.kitsDoAnuncio(st), k = ks[0] || A.novoKit(), L = [];
    const limpo = function (s) { return String(s || '').replace(/\*/g, '').replace(/\s+([!?.])/g, '$1'); };
    const zap = T.whatsapp || T.whatsapp2 ? ' ' + [T.whatsapp, T.whatsapp2].filter(Boolean).join(' ou ') : '';
    const nomeKit = function (x) { return x.nome || (n(x.kwp) > 0 ? 'Kit ' + kwpTxt(x.kwp) + ' kWp' : ''); };
    if (m.tpl === 'marcas') {
      const M = A.textosMarcas(st);
      L.push('🏷️ ' + limpo(M.titulo) + ' ☀️', '');
      M.grupos.forEach(function (gr) { if (gr.itens.length) L.push((gr.k === 'inversores' ? '⚡ ' : '🔆 ') + gr.rotulo + ': ' + juntar(gr.itens.map(function (x) { return x.nome || 'marca'; })) + '.'); });
      L.push('', limpo(M.subtitulo) + ', instalados por equipe técnica local.', '', '📲 ' + limpo(M.chamada) + (zap || M.whatsapp2 ? ' pelo WhatsApp ' + [M.whatsapp, M.whatsapp2].filter(Boolean).join(' ou ') : '') + '.', '', limpo(M.nota));
      return L.join('\n').replace(/\.\./g, '.');
    }
    if (m.v === 'geracao') {
      const kk = ks.length ? ks : [k], varios = kk.length > 1;
      L.push('☀️ ' + limpo(T.titulo) + (varios ? ': escolha a geração que combina com o seu consumo.' : ''), '');
      kk.forEach(function (x, j) {
        const Tj = A.textos(st, j), nome = nomeKit(x);
        const pr = Tj.preco ? 'R$ ' + Tj.preco + (Tj.precoRotulo ? ' ' + Tj.precoRotulo : '') : '';
        if (varios) { if (Tj.numero || pr) L.push('🔹 ' + [Tj.numero ? Tj.numero + ' kWh/mês' : '', [nome, Tj.equip.length ? '(' + Tj.equip.join(' + ') + ')' : ''].filter(Boolean).join(' '), pr, Tj.contaKit ? 'conta de até R$ ' + Tj.contaKit : ''].filter(Boolean).join(' — ')); }
        else {
          if (Tj.numero) L.push('⚡ ' + limpo(T.subtitulo) + ': ' + Tj.numero + ' kWh/mês' + (nome ? ' (' + nome + ')' : '') + '.');
          if (Tj.contaKit) L.push('💡 Para conta de luz de até R$ ' + Tj.contaKit + '/mês.');
          if (Tj.equip.length) L.push('🔧 ' + Tj.equip.join(' + ') + '.');
          if (pr) L.push('💰 ' + pr + '.');
        }
      });
      if (!varios && T.destaque) L.push(limpo(T.destaque));
      L.push('');
      T.itens.forEach(function (s) { L.push('✅ ' + s); });
      if (T.local) L.push('📍 ' + T.local);
      L.push('', '📲 ' + limpo(T.chamada) + (zap ? ' pelo WhatsApp' + zap : '') + '.');
    } else if (m.carrossel && ks.length > 1) {
      L.push(m.v === 'hibrido' ? '⚡ ' + limpo(T.titulo) : '☀️ Kits solares instalados: arraste para o lado e veja as opções.', '');
      ks.forEach(function (x) {
        L.push('🔹 ' + nomeKit(x) + (n(x.preco) > 0 ? ' — R$ ' + A.reais(x.preco) + ' à vista' : '') + (n(x.geracao) > 0 ? ' · geração de ' + A.reais(x.geracao) + ' kWh/mês' : ''));
      });
      L.push('', '✅ Projeto, homologação e instalação', '✅ Financiamento: simulamos a parcela', '', '📲 ' + limpo(T.chamada) + zap + '.');
    } else if (m.v === 'tabela') {
      L.push('Qual kit solar combina com a sua conta de luz? ☀️', '');
      ks.forEach(function (x) {
        L.push((x.destaque ? '⭐ ' : '🔹 ') + (n(x.conta) > 0 ? 'Conta de até R$ ' + A.reais(x.conta) + ' → ' : '') + (x.nome || ('Kit ' + kwpTxt(x.kwp) + ' kWp')) +
          (n(x.preco) > 0 ? ' — R$ ' + A.reais(x.preco) + ' à vista' : ''));
      });
      L.push('', T.itens.join(' · ') + '.', '📲 ' + limpo(T.chamada) + zap + ': indicamos o kit certo e simulamos o financiamento.');
    } else if (m.v === 'financiamento') {
      L.push('💡 ' + limpo(T.titulo) + '.', '', limpo(T.subtitulo), '', '📋 Simulamos com as taxas atuais dos bancos parceiros e mostramos em quanto tempo o sistema se paga.',
        '👉 ' + limpo(T.chamada) + zap + ' e envie sua conta de luz.');
    } else {
      const ab = { obra: '☀️ ', destaque: '☀️ ', hibrido: '⚡ ', comercio: '❄️☀️ ', fazenda: '🐄☀️ ' }[m.v] || '';
      L.push(ab + limpo(T.titulo), '');
      if (T.destaque) L.push(limpo(T.destaque) + (T.destaque2 ? ' (' + T.destaque2 + ')' : '') + '.', '');
      T.itens.forEach(function (s) { L.push('✅ ' + s); });
      L.push('', '📲 ' + limpo(T.chamada) + zap + '.');
    }
    if (m.carrossel && st.marcasSlide) { const lm = linhaMarcas(A.textosMarcas(st)); if (lm) L.push('', '🏷️ Marcas que trabalhamos — ' + lm + '.'); }
    if (T.validade) L.push('', '⏳ ' + T.validade + '.');
    L.push('', limpo(T.nota));
    return L.join('\n').replace(/\.\./g, '.');
  };

  /* ------------------------------------------------------------ recursos: fontes, logotipo e foto */

  const FAMILIA = 'MontAnuncio', FONTE_BASE = 'https://cdn.jsdelivr.net/npm/@expo-google-fonts/montserrat@0.4.2/';
  const PESOS = { 500: '500Medium/Montserrat_500Medium.ttf', 600: '600SemiBold/Montserrat_600SemiBold.ttf', 700: '700Bold/Montserrat_700Bold.ttf', 800: '800ExtraBold/Montserrat_800ExtraBold.ttf' };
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

  /** A foto da arte: a enviada ou a do projeto realizado escolhido (foto 1 ou 2). Devolve o dataURL ou ''. */
  A.fotoDe = async function (st, projetos) {
    if (st.fotoId && App.Fotos) { try { const f = await App.Fotos.obter(st.fotoId); if (f && f.dataURL) return f.dataURL; } catch (e) { /* sem a foto */ } }
    const pj = st.projetoId ? (projetos || []).find(function (p) { return p.id === st.projetoId; }) : null;
    if (pj) { const f = (Number(st.fotoN) === 2 ? pj.foto2 : pj.foto1) || pj.foto1 || pj.foto2; if (f && f.dataURL) return f.dataURL; }
    return '';
  };

  /** Recursos da arte: fontes, logotipo da empresa (ou o padrão) e a foto. */
  A.recursos = async function (st, empresa, projetos) {
    await A.fontes();
    let logo = null, foto = null;
    try { logo = await A.logoLimpo((empresa && empresa.logo) || App.LOGO_PADRAO); } catch (e) { logo = null; }
    const src = A.modelo(st.modelo).tpl === 'marcas' ? '' : await A.fotoDe(st, projetos);
    if (src) { try { foto = await U.loadImage(src); } catch (e) { foto = null; } }
    // logotipos das marcas (sem o fundo liso, recortados), quando a arte das marcas entra
    const marcas = {};
    if (A.modelo(st.modelo).tpl === 'marcas' || st.marcasSlide) {
      const itens = [];
      GRUPOS_MARCAS.forEach(function (gr) { ((st.marcas || {})[gr.k] || []).forEach(function (x) { if (A.chaveLogo(x)) itens.push(x); }); });
      await Promise.all(itens.map(async function (x) {
        try {
          let src = '';
          if (x.fotoId) { const f = App.Fotos && await App.Fotos.obter(x.fotoId); src = f && f.dataURL ? f.dataURL : ''; }
          else src = x.logo;
          if (src) marcas[A.chaveLogo(x)] = await A.logoLimpo(src);
        } catch (e) { /* sem o logotipo: sai o nome */ }
      }));
    }
    return { logo: logo, foto: foto, marcas: marcas };
  };

  /* ------------------------------------------------------------ desenho: utilidades */

  function fonte(peso, tam) { return peso + ' ' + Math.round(tam) + 'px ' + familia; }
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r); g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
  }
  // texto com trechos em destaque (*assim*, só nos títulos: marcar) e quebra de linha pela largura; "R$" fica colado ao valor
  function trechos(s, corBase, corDestaque, marcar) {
    const out = [], txt = String(s || '').replace(/R\$ (?=\d)/g, 'R$\u00a0').replace(/ à vista/g, '\u00a0à\u00a0vista');
    (marcar ? txt.split('*') : [txt]).forEach(function (parte, i) {
      parte.split(/[ \t\n]+/).filter(Boolean).forEach(function (p) { out.push({ p: p, c: i % 2 ? corDestaque : corBase }); });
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
    g.font = (o.italico ? 'italic ' : '') + fonte(o.peso || 500, o.tam);
    const lh = o.tam * (o.lh || 1.2), ls = linhasRicas(g, trechos(s, o.cor || C.branco, o.destaque || C.ouro2, o.marcar), larg);
    if (desenhar) {
      g.textBaseline = 'alphabetic';
      const esp = g.measureText(' ').width;
      ls.forEach(function (linha, i) {
        const lw = linha.reduce(function (a, t, j) { return a + g.measureText(t.p).width + (j ? esp : 0); }, 0);
        let xx = o.alinhar === 'centro' ? x + (larg - lw) / 2 : (o.alinhar === 'direita' ? x + larg - lw : x);
        const base = y + i * lh + o.tam * 0.9;
        linha.forEach(function (t) { g.fillStyle = t.c; g.textAlign = 'left'; g.fillText(t.p, xx, base); xx += g.measureText(t.p).width + esp; });
      });
    }
    return ls.length * lh;
  }
  /** O maior tamanho (até o.tam) em que o texto cabe em `maxLinhas` linhas na largura. */
  function caber(g, s, larg, o, maxLinhas) {
    let t = o.tam;
    while (t > 16) {
      g.font = fonte(o.peso || 500, t);
      if (linhasRicas(g, trechos(s, '', '', o.marcar), larg).length <= maxLinhas) return t;
      t -= 2;
    }
    return t;
  }
  const ZAP = new Path2D('M16 3C8.8 3 3 8.6 3 15.6c0 2.5.7 4.8 2 6.8L3.6 28.5l6.3-1.6c1.9 1 4 1.6 6.1 1.6 7.2 0 13-5.6 13-12.6S23.2 3 16 3zm0 23.1c-1.9 0-3.8-.5-5.4-1.5l-.4-.2-3.7 1 1-3.6-.3-.4c-1.1-1.7-1.7-3.7-1.7-5.7C5.5 10 10.2 5.4 16 5.4S26.5 10 26.5 15.6 21.8 26.1 16 26.1zm5.8-7.8c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.8-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.1 1.4 3.4c.2.2 2.4 3.6 5.8 5 .8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z');
  function icZap(g, x, y, tam, cor) { g.save(); g.translate(x, y); g.scale(tam / 32, tam / 32); g.fillStyle = cor; g.fill(ZAP); g.restore(); }
  // ✓ num círculo (anel branco, visto dourado), como nas artes
  function check(g, cx, cy, r) {
    g.save();
    g.fillStyle = 'rgba(8,38,91,.55)'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = C.branco; g.lineWidth = r * 0.1; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = C.ouro2; g.lineWidth = r * 0.22; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(cx - r * 0.42, cy + r * 0.02); g.lineTo(cx - r * 0.1, cy + r * 0.36); g.lineTo(cx + r * 0.5, cy - r * 0.36); g.stroke();
    g.restore();
  }
  function cobrir(g, im, x, y, w, h, ax) {
    const k = Math.max(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * k, ih = im.naturalHeight * k;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.drawImage(im, x + (w - iw) * (ax == null ? 0.5 : ax), y + (h - ih) / 2, iw, ih); g.restore();
  }
  function P(g, d, fill, stroke, lw) { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(p); } }

  /* ------------------------------------------------------------ cenas ilustradas (quando não há foto) */

  // céu de dia, sol e nuvens
  function ceuDia(g, w, h) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1659C2'); gr.addColorStop(0.55, '#5FA6EE'); gr.addColorStop(1, '#CFE6FB');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const gs = g.createRadialGradient(w * 0.88, h * 0.1, 10, w * 0.88, h * 0.1, h * 0.42);
    gs.addColorStop(0, 'rgba(255,255,255,1)'); gs.addColorStop(0.12, 'rgba(255,250,220,.95)'); gs.addColorStop(0.4, 'rgba(255,240,200,.25)'); gs.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = gs; g.fillRect(0, 0, w, h);
    g.save(); g.globalAlpha = 0.85; g.fillStyle = '#FFFFFF';
    [[0.62, 0.2, 90], [0.7, 0.18, 70], [0.95, 0.28, 80], [0.9, 0.3, 60]].forEach(function (c) { g.beginPath(); g.ellipse(w * c[0], h * c[1], c[2], c[2] * 0.42, 0, 0, Math.PI * 2); g.fill(); });
    g.restore();
  }
  // casa com módulos no telhado (dia): desenho em 1000 × 900, ancorado embaixo, à direita
  function cenaCasa(g, w, h) {
    ceuDia(g, w, h);
    const s = Math.max(w * 0.62 / 1000, h * 0.62 / 900);
    g.save(); g.translate(w - 1000 * s + 60 * s, h - 900 * s); g.scale(s, s);
    // gramado
    const gg = g.createLinearGradient(0, 640, 0, 900); gg.addColorStop(0, '#5E9E3E'); gg.addColorStop(1, '#2E6B26');
    P(g, 'M-400 660 L1100 620 L1100 900 L-400 900 Z', gg);
    // casa: parede lateral, frontal, telhado
    P(g, 'M560 400 L820 330 L820 650 L560 700 Z', '#D9CDB6');
    P(g, 'M120 430 L560 400 L560 700 L120 690 Z', '#EFE6D4');
    P(g, 'M90 440 L440 170 L600 410 Z', '#B9542F');
    P(g, 'M440 170 L860 120 L980 330 L600 410 Z', '#C9643A');
    g.strokeStyle = 'rgba(80,30,10,.35)'; g.lineWidth = 3;
    for (let i = 1; i < 9; i++) { const t = i / 9; g.beginPath(); g.moveTo(440 + (600 - 440) * t, 170 + (410 - 170) * t); g.lineTo(860 + (980 - 860) * t, 120 + (330 - 120) * t); g.stroke(); }
    // módulos no telhado (2 fileiras × 4)
    for (let lin = 0; lin < 2; lin++) {
      for (let col = 0; col < 4; col++) {
        const t0 = 0.12 + col * 0.21, t1 = t0 + 0.19, u0 = 0.16 + lin * 0.4, u1 = u0 + 0.36;
        const pt = function (t, u) { const ax = 440 + (860 - 440) * t, ay = 170 + (120 - 170) * t, bx = 600 + (980 - 600) * t, by = 410 + (330 - 410) * t; return [ax + (bx - ax) * u, ay + (by - ay) * u]; };
        const a = pt(t0, u0), b = pt(t1, u0), c = pt(t1, u1), d = pt(t0, u1);
        const gp = g.createLinearGradient(a[0], a[1], c[0], c[1]); gp.addColorStop(0, '#3A6BD1'); gp.addColorStop(1, '#0E2A6B');
        P(g, 'M' + a.join(' ') + ' L' + b.join(' ') + ' L' + c.join(' ') + ' L' + d.join(' ') + ' Z', gp, '#DCE4F2', 4);
        g.strokeStyle = 'rgba(200,215,245,.45)'; g.lineWidth = 1.5;
        for (let q = 1; q < 3; q++) { const e = pt(t0 + (t1 - t0) * q / 3, u0), f = pt(t0 + (t1 - t0) * q / 3, u1); g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(f[0], f[1]); g.stroke(); }
      }
    }
    // porta, janelas, sombra
    P(g, 'M300 520 h90 v175 h-90 Z', '#6B3E22'); g.fillStyle = '#E8C063'; g.beginPath(); g.arc(378, 610, 5, 0, Math.PI * 2); g.fill();
    P(g, 'M170 500 h90 v90 h-90 Z', '#2B3A55', '#FFFFFF', 6); P(g, 'M440 495 h80 v90 h-80 Z', '#2B3A55', '#FFFFFF', 6);
    P(g, 'M620 470 l140 -30 v100 l-140 25 Z', '#2B3A55', '#FFFFFF', 6);
    // caminho e arbustos
    P(g, 'M310 700 L400 700 L470 900 L230 900 Z', '#D8D2C4');
    [[150, 690, 60], [520, 700, 55], [880, 660, 70], [60, 700, 45]].forEach(function (b) { g.fillStyle = '#3F7D2C'; g.beginPath(); g.arc(b[0], b[1], b[2], Math.PI, 0); g.fill(); g.fillStyle = '#4F9636'; g.beginPath(); g.arc(b[0] - b[2] * 0.3, b[1] - b[2] * 0.2, b[2] * 0.6, 0, Math.PI * 2); g.fill(); });
    g.restore();
  }
  // comércio (mercado) com módulos no telhado
  function cenaComercio(g, w, h) {
    ceuDia(g, w, h);
    const s = Math.max(w * 0.72 / 1000, h * 0.6 / 900);
    g.save(); g.translate(w - 1000 * s + 80 * s, h - 900 * s); g.scale(s, s);
    P(g, 'M-400 720 L1100 720 L1100 900 L-400 900 Z', '#9AA3AE');
    P(g, 'M-400 700 L1100 700 L1100 730 L-400 730 Z', '#C9CED6');
    // telhado com módulos
    P(g, 'M60 300 L980 230 L1100 330 L120 400 Z', '#7D4A2E');
    for (let i = 0; i < 9; i++) {
      const x0 = 110 + i * 104, x1 = x0 + 96;
      const y0 = 300 - (i * 104) * 0.076, y1 = 300 - (i * 104 + 96) * 0.076;
      const gp = g.createLinearGradient(x0, y0, x1, y1 + 80); gp.addColorStop(0, '#3A6BD1'); gp.addColorStop(1, '#0E2A6B');
      P(g, 'M' + x0 + ' ' + (y0 + 8) + ' L' + x1 + ' ' + (y1 + 8) + ' L' + (x1 + 30) + ' ' + (y1 + 82) + ' L' + (x0 + 30) + ' ' + (y0 + 82) + ' Z', gp, '#DCE4F2', 3);
    }
    // fachada
    P(g, 'M120 400 L1100 330 L1100 700 L120 700 Z', '#F2F0EC');
    P(g, 'M300 410 h560 v80 h-560 Z', '#7A5434');
    g.fillStyle = '#FFFFFF'; g.font = '900 54px ' + familia; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MERCADO', 580, 452);
    P(g, 'M140 510 L1100 510 L1100 545 L140 545 Z', C.azul2);
    // vitrines com prateleiras
    P(g, 'M170 560 h780 v140 h-780 Z', '#2B3A55');
    const cores = ['#E4572E', '#F3A712', '#29BF12', '#4C8BF5', '#FFFFFF', '#D7263D'];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 26; c++) { g.fillStyle = cores[(r * 7 + c * 3) % cores.length]; g.globalAlpha = 0.75; g.fillRect(180 + c * 29, 572 + r * 42, 22, 26); }
    g.globalAlpha = 1;
    for (let c = 1; c < 6; c++) { g.fillStyle = '#C9CED6'; g.fillRect(170 + c * 130, 560, 8, 140); }
    g.restore();
  }
  // fazenda no Pantanal ao pôr do sol: casa da sede, módulos no chão, baterias e gado
  function cenaFazenda(g, w, h) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1F3F86'); gr.addColorStop(0.35, '#E58A2E'); gr.addColorStop(0.62, '#FFC46B'); gr.addColorStop(1, '#FFE0A6');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const sol = g.createRadialGradient(w * 0.82, h * 0.6, 10, w * 0.82, h * 0.6, h * 0.35); sol.addColorStop(0, 'rgba(255,255,235,1)'); sol.addColorStop(0.15, 'rgba(255,236,170,.9)'); sol.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = sol; g.fillRect(0, 0, w, h);
    const s = Math.max(w * 0.7 / 1000, h * 0.5 / 900);
    g.save(); g.translate(w - 1000 * s + 60 * s, h - 900 * s); g.scale(s, s);
    // horizonte com água e mata
    P(g, 'M-500 560 L1100 560 L1100 610 L-500 610 Z', '#F6C77E');
    g.fillStyle = '#2E3B1E';
    for (let i = -6; i < 14; i++) { g.beginPath(); g.ellipse(i * 90, 548, 70, 26, 0, Math.PI, 0); g.fill(); }
    const cg = g.createLinearGradient(0, 600, 0, 900); cg.addColorStop(0, '#6E7A33'); cg.addColorStop(1, '#3B4A1C');
    P(g, 'M-500 600 L1100 600 L1100 900 L-500 900 Z', cg);
    // sede
    P(g, 'M80 520 L260 450 L440 520 Z', '#9E3D22'); P(g, 'M100 520 h320 v120 h-320 Z', '#EDE0C8');
    P(g, 'M160 560 h50 v80 h-50 Z', '#6B3E22'); P(g, 'M300 555 h70 v45 h-70 Z', '#F2C14E');
    // gado
    [[620, 640], [700, 652], [780, 636]].forEach(function (c) {
      g.fillStyle = '#E9E2D4'; g.beginPath(); g.ellipse(c[0], c[1], 34, 18, 0, 0, Math.PI * 2); g.fill();
      g.fillRect(c[0] - 26, c[1] + 10, 6, 22); g.fillRect(c[0] + 20, c[1] + 10, 6, 22);
      g.beginPath(); g.ellipse(c[0] + 38, c[1] - 8, 12, 10, 0, 0, Math.PI * 2); g.fill();
    });
    // módulos no chão (3 mesas) e o armário das baterias
    for (let i = 0; i < 3; i++) {
      const x0 = 300 + i * 210, y0 = 700 + i * 20;
      const gp = g.createLinearGradient(x0, y0, x0 + 200, y0 + 100); gp.addColorStop(0, '#3A6BD1'); gp.addColorStop(1, '#0E2A6B');
      P(g, 'M' + x0 + ' ' + (y0 + 90) + ' L' + (x0 + 60) + ' ' + y0 + ' L' + (x0 + 260) + ' ' + y0 + ' L' + (x0 + 200) + ' ' + (y0 + 90) + ' Z', gp, '#DCE4F2', 4);
      g.strokeStyle = '#555'; g.lineWidth = 6; g.beginPath(); g.moveTo(x0 + 40, y0 + 90); g.lineTo(x0 + 40, y0 + 140); g.moveTo(x0 + 180, y0 + 90); g.lineTo(x0 + 180, y0 + 140); g.stroke();
    }
    P(g, 'M80 690 h180 v170 h-180 Z', '#E4E8EF', '#9AA9C3', 4);
    [0, 1, 2].forEach(function (i) { P(g, 'M' + (96 + i * 56) + ' 710 h44 v130 h-44 Z', '#CBD3E0'); g.fillStyle = '#3BD16F'; g.fillRect(110 + i * 56, 722, 16, 6); });
    g.restore();
  }
  // a casa ligada no bairro sem energia (noite)
  function cenaNoite(g, w, h) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#061A44'); gr.addColorStop(1, '#16408F');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#FFFFFF';
    [[0.62, 0.06], [0.78, 0.12], [0.93, 0.05], [0.7, 0.2], [0.97, 0.22], [0.85, 0.3], [0.55, 0.14]].forEach(function (e, i) { g.globalAlpha = 0.5 + (i % 3) * 0.15; g.beginPath(); g.arc(w * e[0], h * e[1], 2.2, 0, Math.PI * 2); g.fill(); });
    g.globalAlpha = 1;
    g.fillStyle = '#F3F0DA'; g.beginPath(); g.arc(w * 0.86, h * 0.12, 44, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0C2664'; g.beginPath(); g.arc(w * 0.86 + 20, h * 0.12 - 12, 40, 0, Math.PI * 2); g.fill();
    const s = Math.min(w * 0.78 / 1080, h * 0.36 / 380);
    g.save(); g.translate(w - 1080 * s + 170 * s, h - 400 * s); g.scale(s, s);
    ['M20 250 L110 180 L200 250 L200 360 L20 360 Z', 'M215 270 L290 212 L365 270 L365 360 L215 360 Z', 'M820 260 L905 195 L990 260 L990 360 L820 360 Z', 'M1000 280 L1060 235 L1120 280 L1120 360 L1000 360 Z']
      .forEach(function (d) { P(g, d, '#071535', '#16306A', 2); });
    const gb = g.createRadialGradient(590, 270, 10, 590, 270, 340); gb.addColorStop(0, 'rgba(255,210,122,.55)'); gb.addColorStop(1, 'rgba(255,210,122,0)');
    g.fillStyle = gb; g.beginPath(); g.ellipse(590, 270, 340, 160, 0, 0, Math.PI * 2); g.fill();
    P(g, 'M400 200 L590 65 L780 200 Z', '#B24A2A', '#7A2D18', 3);
    const gp = g.createLinearGradient(470, 98, 712, 224); gp.addColorStop(0, '#2D5BC4'); gp.addColorStop(1, '#0F2C6E');
    P(g, 'M470 182 L590 98 L650 140 L530 224 Z', gp, '#C9D6F2', 2);
    P(g, 'M600 105 L712 183 L680 205 L568 127 Z', gp, '#C9D6F2', 2);
    P(g, 'M420 198 H760 V360 H420 Z', '#F2E6CF', '#C9B48E', 3);
    [[450, 230], [652, 230]].forEach(function (q) { P(g, 'M' + q[0] + ' ' + q[1] + ' h78 v64 h-78 Z', '#FFD666', '#9C7A2E', 4); });
    P(g, 'M560 250 h60 v110 h-60 Z', '#6B3E22');
    P(g, 'M780 250 h70 v104 h-70 Z', '#E9EEF6', '#9AA9C3', 3); P(g, 'M792 266 h46 v72 h-46 Z', '#1B2D55');
    [[314, 1], [293, 1], [272, 0.45]].forEach(function (q) { g.globalAlpha = q[1]; g.fillStyle = '#3BD16F'; g.fillRect(797, q[0], 36, 18); g.globalAlpha = 1; });
    P(g, 'M-200 360 H1200 V420 H-200 Z', '#05122F');
    P(g, 'M880 100 L852 164 L878 164 L856 220 L912 146 L884 146 L906 100 Z', C.ouro);
    g.restore();
  }
  const CENAS = { casa: cenaCasa, comercio: cenaComercio, fazenda: cenaFazenda, noite: cenaNoite };

  /* ------------------------------------------------------------ rodapé branco com o logotipo */

  function rodape(g, W, H, hR, logo, T, centro) {
    const y = H - hR;
    g.fillStyle = C.branco; g.fillRect(0, y, W, hR);
    const pad = 64;
    if (centro) {
      // logo no centro e a observação embaixo (financiamento e tabela)
      if (logo) { const lh = hR * 0.5, lw = Math.min(W * 0.55, lh * logo.width / logo.height), lh2 = lw * logo.height / logo.width; g.drawImage(logo, (W - lw) / 2, y + hR * 0.1, lw, lh2); }
      paragrafo(g, [T.whatsapp ? 'WhatsApp ' + T.whatsapp : '', T.nota].filter(Boolean).join(' · '), pad, y + hR * 0.68, W - 2 * pad, { tam: 20, peso: 500, cor: C.cinza, alinhar: 'centro', lh: 1.3 }, true);
      return;
    }
    // logo à esquerda (grande), a observação embaixo dele; à direita, o WhatsApp ou o raio dourado
    if (logo) {
      const lw0 = W * 0.52, lh0 = hR * 0.52, k = Math.min(lw0 / logo.width, lh0 / logo.height);
      g.drawImage(logo, pad, y + hR * 0.1, logo.width * k, logo.height * k);
    }
    paragrafo(g, T.nota, pad + 6, y + hR * 0.68, W * 0.62, { tam: 20, peso: 500, cor: C.marinho, lh: 1.3 }, true);
    if (T.whatsapp) {
      const xw = W - pad, yw = y + hR * 0.3;
      g.font = fonte(700, 22); g.fillStyle = C.cinza; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText('Fale conosco', xw, yw);
      g.font = fonte(800, 34); g.fillStyle = C.marinho; const tw = g.measureText(T.whatsapp).width; g.fillText(T.whatsapp, xw, yw + 44);
      icZap(g, xw - tw - 50, yw + 14, 38, '#25A244');
    } else {
      // raio dourado vazado (como na arte da obra entregue)
      g.save(); g.strokeStyle = C.ouro; g.lineWidth = 3; g.lineJoin = 'miter';
      const bx = W - 260, by = y - 40;
      g.beginPath(); g.moveTo(bx + 140, by); g.lineTo(bx + 20, by + 150); g.lineTo(bx + 150, by + 150); g.lineTo(bx + 60, by + hR + 40); g.stroke(); g.restore();
    }
  }

  function botao(g, s, x, y, w, h, o) {
    o = o || {};
    g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
    if (o.escuro) { g.fillStyle = C.marinho; rr(g, x, y, w, h, 20); g.fill(); g.restore(); g.strokeStyle = C.ouro; g.lineWidth = 4; rr(g, x, y, w, h, 20); g.stroke(); }
    else { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, C.ouro2); gr.addColorStop(1, C.ouro); g.fillStyle = gr; rr(g, x, y, w, h, 16); g.fill(); g.restore(); }
    const cor = o.escuro ? C.branco : C.marinho, ic = o.icone ? 52 : 0, pad = 30;
    const larg = w - 2 * pad - (ic ? ic + 18 : 0);
    const tam = caber(g, s, larg, { tam: o.tam || 40, peso: 800 }, o.linhas || 2);
    const alt = paragrafo(g, s, 0, 0, larg, { tam: tam, peso: 800, lh: 1.05 }, false);
    g.font = fonte(800, tam);
    const lw = Math.min(larg, linhasRicas(g, trechos(s, '', ''), larg).reduce(function (a, l) { return Math.max(a, l.reduce(function (b, t, j) { return b + g.measureText(t.p).width + (j ? g.measureText(' ').width : 0); }, 0)); }, 0));
    const x0 = x + (w - lw - (ic ? ic + 18 : 0)) / 2;
    if (ic) icZap(g, x0, y + (h - ic) / 2, ic, cor);
    paragrafo(g, s, x0 + (ic ? ic + 18 : 0), y + (h - alt) / 2 - 2, lw + 2, { tam: tam, peso: 800, lh: 1.05, cor: cor, alinhar: 'centro' }, true);
  }

  /* ------------------------------------------------------------ modelo "foto + painel" (obra, kit, híbrido, comércio, fazenda) */

  function desenharPainel(g, W, H, st, T, rec, stories) {
    const m = A.modelo(st.modelo);
    const hR = stories ? 300 : 236, fotoH = H - hR;
    // foto (ou cena) ocupando o alto da arte
    if (rec.foto) cobrir(g, rec.foto, 0, 0, W, fotoH + 20, 0.65); else CENAS[m.cena || 'casa'](g, W, fotoH + 20);
    // faixa azul da esquerda, que some na foto
    const lp = W * (stories ? 0.86 : 0.78);
    const gr = g.createLinearGradient(0, 0, lp, 0);
    gr.addColorStop(0, 'rgba(8,38,91,.96)'); gr.addColorStop(0.62, 'rgba(8,38,91,.88)'); gr.addColorStop(1, 'rgba(8,38,91,0)');
    g.fillStyle = gr; g.fillRect(0, 0, lp, fotoH + 20);
    if (stories) { const gb = g.createLinearGradient(0, fotoH - 500, 0, fotoH); gb.addColorStop(0, 'rgba(8,38,91,0)'); gb.addColorStop(1, 'rgba(8,38,91,.75)'); g.fillStyle = gb; g.fillRect(0, fotoH - 500, W, 520); }
    const x = 60, wT = W * (stories ? 0.78 : 0.62), wD = W * (stories ? 0.74 : 0.52), wI = W * (stories ? 0.8 : 0.5);
    // tamanhos que cabem: reduz tudo um pouco até caber entre o topo e a foto
    let k = 1.16, plano = null;
    const topo = stories ? 200 : 36, fim = fotoH - (stories ? 70 : 34);
    for (; k > 0.62; k -= 0.04) {
      plano = medirPainel(g, T, wT, wD, wI, k, stories);
      if (topo + plano.total <= fim) break;
    }
    // a sobra de altura vai para os respiros (antes dos itens, entre eles e antes do botão)
    const sobra = Math.max(0, fim - topo - plano.total), nIt = Math.max(1, T.itens.length);
    const folga = { itens: sobra * 0.3, entre: sobra * 0.25 / nIt, botao: sobra * 0.45 };
    // bloco do título: fundo azul, filete dourado em cima e à esquerda
    let y = topo;
    const hTit = plano.hTit + 78 * k;
    g.fillStyle = 'rgba(8,38,91,.92)'; g.fillRect(0, y, wT + 110, hTit);
    g.save(); g.strokeStyle = C.ouro; g.lineWidth = 3;
    g.beginPath(); g.moveTo(wT + 110, y); g.lineTo(44, y); g.arcTo(22, y, 22, y + 22, 22); g.lineTo(22, y + hTit - 10); g.stroke(); g.restore();
    paragrafo(g, T.titulo, x, y + 40 * k, wT, { tam: plano.tTit, peso: 800, lh: 1.04, marcar: true }, true);
    y += hTit - 30 * k;
    // quadro de destaque: azul com borda dourada e a ponta de seta à direita
    if (T.destaque) {
      const hD = plano.hDest + 64 * k, wB = wD + 70, ponta = 46 * k;
      g.save(); g.beginPath(); g.moveTo(0, y); g.lineTo(wB, y); g.lineTo(wB + ponta, y + hD / 2); g.lineTo(wB, y + hD); g.lineTo(0, y + hD); g.closePath();
      g.fillStyle = 'rgba(8,38,91,.95)'; g.fill(); g.strokeStyle = C.ouro; g.lineWidth = 3; g.stroke(); g.restore();
      let yy = y + 32 * k;
      yy += paragrafo(g, T.destaque, x, yy, wD, { tam: plano.tDest, peso: 800, lh: 1.04, cor: C.ouro2, destaque: C.branco }, true);
      if (T.destaque2) paragrafo(g, T.destaque2, x, yy + 6 * k, wD, { tam: 28 * k, peso: 700, lh: 1.15, cor: C.branco }, true);
      y += hD + 34 * k;
    } else y += 40 * k;
    y += folga.itens;
    // itens com ✓
    const r = 34 * k;
    T.itens.forEach(function (s) {
      const hI = paragrafo(g, s, x + 2 * r + 22, y, wI, { tam: plano.tIt, peso: 700, lh: 1.25 }, false);
      const hL = Math.max(hI, 2 * r);
      check(g, x + r, y + hL / 2, r);
      paragrafo(g, s, x + 2 * r + 22, y + (hL - hI) / 2, wI, { tam: plano.tIt, peso: 700, lh: 1.25 }, true);
      y += hL + 20 * k + folga.entre;
    });
    // validade
    if (T.validade) {
      g.font = fonte(700, 26 * k);
      const tw = g.measureText('⏳ ' + T.validade).width, ph = 46 * k;
      g.fillStyle = 'rgba(246,168,28,.18)'; rr(g, x, y + 6 * k, tw + 40, ph, ph / 2); g.fill();
      g.strokeStyle = C.ouro; g.lineWidth = 2; rr(g, x, y + 6 * k, tw + 40, ph, ph / 2); g.stroke();
      g.fillStyle = C.ouro2; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('⏳ ' + T.validade, x + 20, y + 6 * k + ph / 2 + 1);
      y += ph + 24 * k;
    }
    // botão dourado (em Stories, encostado embaixo)
    const hB = plano.hBot, wBt = stories ? W - 2 * x : W * 0.5;
    const yB = stories ? Math.max(y + 10, fim - hB) : y + 6 * k + folga.botao * 0.4;
    botao(g, T.chamada, stories ? x : 40, yB, wBt, hB, { tam: 40 * k, icone: stories });
    rodape(g, W, H, hR, rec.logo, T);
  }
  function medirPainel(g, T, wT, wD, wI, k, stories) {
    const o = {};
    o.tTit = caber(g, T.titulo, wT, { tam: (stories ? 88 : 80) * k, peso: 800, marcar: true }, 3);
    o.hTit = paragrafo(g, T.titulo, 0, 0, wT, { tam: o.tTit, peso: 800, lh: 1.04, marcar: true }, false);
    o.tDest = T.destaque ? caber(g, T.destaque, wD, { tam: (stories ? 70 : 64) * k, peso: 800 }, 3) : 0;
    o.hDest = T.destaque ? paragrafo(g, T.destaque, 0, 0, wD, { tam: o.tDest, peso: 800, lh: 1.04 }, false) + (T.destaque2 ? 6 * k + paragrafo(g, T.destaque2, 0, 0, wD, { tam: 28 * k, peso: 700, lh: 1.15 }, false) : 0) : 0;
    o.tIt = (stories ? 34 : 30) * k;
    o.hIt = T.itens.reduce(function (a, s) { return a + Math.max(paragrafo(g, s, 0, 0, wI, { tam: o.tIt, peso: 700, lh: 1.25 }, false), 68 * k) + 20 * k; }, 0);
    o.hBot = (stories ? 120 : 130) * k;
    o.total = o.hTit + 78 * k - 30 * k + (T.destaque ? o.hDest + 64 * k + 34 * k : 40 * k) + o.hIt + (T.validade ? 76 * k : 0) + o.hBot + 6 * k;
    return o;
  }

  /* ------------------------------------------------------------ modelo "comparativo" (financiamento) */

  function lampada(g, cx, cy, s) {
    g.save(); g.translate(cx, cy); g.scale(s, s);
    g.strokeStyle = '#B23A2A'; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.arc(0, -10, 46, Math.PI * 0.8, Math.PI * 2.2); g.lineTo(18, 50); g.lineTo(-18, 50); g.closePath(); g.stroke();
    g.fillStyle = '#9AA0A8'; for (let i = 0; i < 3; i++) g.fillRect(-20, 56 + i * 12, 40, 8);
    [[-80, -10], [80, -10], [-60, -70], [60, -70], [0, -95]].forEach(function (p) { g.beginPath(); g.moveTo(p[0] * 0.8, p[1] * 0.8); g.lineTo(p[0], p[1]); g.stroke(); });
    g.restore();
  }
  function solMoeda(g, cx, cy, s) {
    g.save(); g.translate(cx, cy); g.scale(s, s);
    g.fillStyle = C.ouro2; g.beginPath(); g.arc(-70, 0, 36, 0, Math.PI * 2); g.fill();
    g.strokeStyle = C.ouro2; g.lineWidth = 7; g.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(-70 + Math.cos(a) * 48, Math.sin(a) * 48); g.lineTo(-70 + Math.cos(a) * 66, Math.sin(a) * 66); g.stroke(); }
    // cofrinho
    g.fillStyle = C.ouro; g.beginPath(); g.ellipse(80, 20, 62, 46, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(132, 12, 18, 16, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(45, 55, 16, 26); g.fillRect(100, 55, 16, 26);
    g.fillStyle = C.marinho; g.fillRect(65, -20, 34, 6);
    g.fillStyle = C.ouro2; g.beginPath(); g.arc(82, -62, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.marinho; g.font = '800 30px ' + familia; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 82, -60);
    g.restore();
  }
  function desenharComparativo(g, W, H, st, T, rec, stories) {
    const fundo = g.createLinearGradient(0, 0, 0, H); fundo.addColorStop(0, '#FFFFFF'); fundo.addColorStop(1, '#EEF2F7');
    g.fillStyle = fundo; g.fillRect(0, 0, W, H);
    if (rec.foto) { g.save(); g.globalAlpha = 0.22; cobrir(g, rec.foto, 0, 0, W * 0.45, H * 0.55, 0.5); g.restore(); const fz = g.createLinearGradient(0, 0, W * 0.45, 0); fz.addColorStop(0, 'rgba(255,255,255,0)'); fz.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = fz; g.fillRect(0, 0, W * 0.46, H * 0.55); }
    // sol vazado no canto
    g.save(); g.strokeStyle = 'rgba(246,168,28,.45)'; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.arc(W - 40, 250, 90, Math.PI * 0.6, Math.PI * 1.5); g.stroke();
    for (let i = 0; i < 6; i++) { const a = Math.PI * 0.55 + i * Math.PI * 0.2; g.beginPath(); g.moveTo(W - 40 + Math.cos(a) * 115, 250 + Math.sin(a) * 115); g.lineTo(W - 40 + Math.cos(a) * 150, 250 + Math.sin(a) * 150); g.stroke(); }
    g.restore();
    const x = 90, larg = W - 2 * x, hR = stories ? 330 : 250;
    let y = stories ? 220 : 60;
    const tT = caber(g, T.titulo, larg, { tam: stories ? 110 : 100, peso: 800, marcar: true }, 3);
    y += paragrafo(g, T.titulo, x, y, larg, { tam: tT, peso: 800, lh: 1.02, cor: C.marinho, destaque: C.ouro, marcar: true }, true) + 24;
    if (T.subtitulo) y += paragrafo(g, T.subtitulo, x, y, larg, { tam: stories ? 36 : 32, peso: 600, lh: 1.3, cor: C.marinho }, true) + 36;
    // dois cartões: hoje × com energia solar
    const hB = stories ? 130 : 110, yBot = H - hR - hB - (stories ? 70 : 40);
    const hC = Math.min(stories ? 640 : 470, yBot - y - 40), wC = (W - 2 * 50 - 40) / 2, x1 = 50, x2 = 50 + wC + 40;
    g.save(); g.shadowColor = 'rgba(0,0,0,.18)'; g.shadowBlur = 20; g.shadowOffsetY = 6;
    g.fillStyle = '#E9ECEF'; rr(g, x1, y, wC, hC, 28); g.fill(); g.restore();
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 6; rr(g, x1, y, wC, hC, 28); g.stroke();
    const tCard = (stories ? 46 : 40);
    paragrafo(g, 'Hoje:', x1 + 24, y + 30, wC - 48, { tam: tCard + 2, peso: 800, cor: '#4A4F57', alinhar: 'centro' }, true);
    const tE = caber(g, 'conta de luz de R$ ' + T.conta + '/mês', wC - 48, { tam: tCard, peso: 800 }, 2);
    const hE = paragrafo(g, 'conta de luz de R$ ' + T.conta + '/mês', x1 + 24, y + 30 + tCard * 1.35, wC - 48, { tam: tE, peso: 800, cor: C.vermelho, alinhar: 'centro', lh: 1.1 }, true);
    const yIcE = y + 30 + tCard * 1.35 + hE, espE = y + hC - yIcE;
    lampada(g, x1 + wC / 2, yIcE + espE * 0.5, Math.min(1.2, espE / 230));
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 20; g.shadowOffsetY = 6;
    g.fillStyle = C.marinho; rr(g, x2, y, wC, hC, 28); g.fill(); g.restore();
    g.strokeStyle = C.ouro; g.lineWidth = 6; rr(g, x2, y, wC, hC, 28); g.stroke();
    const tS = caber(g, 'Com energia solar:', wC - 48, { tam: tCard, peso: 800 }, 1);
    paragrafo(g, 'Com energia solar:', x2 + 24, y + 30, wC - 48, { tam: tS, peso: 800, cor: C.branco, alinhar: 'centro' }, true);
    const tP = caber(g, 'parcela + taxa mínima', wC - 48, { tam: tCard, peso: 800 }, 2);
    const hP2 = paragrafo(g, 'parcela + taxa mínima', x2 + 24, y + 30 + tCard * 1.35, wC - 48, { tam: tP, peso: 800, cor: C.ouro2, alinhar: 'centro', lh: 1.1 }, true);
    const yIcS = y + 30 + tCard * 1.35 + hP2, espS = y + hC - yIcS;
    solMoeda(g, x2 + wC / 2, yIcS + espS * 0.56, Math.min(1.1, espS / 230));
    // "VS"
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 14; g.fillStyle = C.branco; g.beginPath(); g.arc(W / 2, y + hC / 2, 52, 0, Math.PI * 2); g.fill(); g.restore();
    g.fillStyle = C.marinho; g.font = fonte(800, 40); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('VS', W / 2, y + hC / 2 + 2);
    if (T.validade) { g.font = fonte(700, 26); g.fillStyle = C.marinho; g.fillText('⏳ ' + T.validade, W / 2, yBot - 30); }
    botao(g, T.chamada, x + 30, yBot, larg - 60, hB, { icone: true, tam: 44, linhas: 1 });
    // rodapé: logo no branco e a faixa azul curva com a observação
    const yR = H - hR;
    if (rec.logo) { const lh = hR * 0.42, lw = Math.min(W * 0.5, lh * rec.logo.width / rec.logo.height), lh2 = lw * rec.logo.height / rec.logo.width; g.drawImage(rec.logo, (W - lw) / 2, yR, lw, lh2); }
    g.fillStyle = C.marinho; g.beginPath(); g.moveTo(0, H - hR * 0.42); g.quadraticCurveTo(W / 2, H - hR * 0.62, W, H - hR * 0.42); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
    g.strokeStyle = C.ouro; g.lineWidth = 4; g.beginPath(); g.moveTo(0, H - hR * 0.42); g.quadraticCurveTo(W / 2, H - hR * 0.62, W, H - hR * 0.42); g.stroke();
    paragrafo(g, [T.whatsapp ? 'WhatsApp ' + T.whatsapp : '', T.nota].filter(Boolean).join(' · '), 70, H - hR * 0.26, W - 140, { tam: 22, peso: 500, cor: C.branco, alinhar: 'centro', lh: 1.3 }, true);
  }

  /* ------------------------------------------------------------ modelo "tabela" (2 ou 3 kits) */

  function casinha(g, cx, cy, s, cor, sol) {
    g.save(); g.translate(cx, cy); g.scale(s, s);
    if (sol) { g.fillStyle = C.ouro2; g.beginPath(); g.arc(26, -46, 18, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.ouro2; g.lineWidth = 4; g.lineCap = 'round'; for (let i = 0; i < 7; i++) { const a = -Math.PI + i * Math.PI / 6; g.beginPath(); g.moveTo(26 + Math.cos(a) * 26, -46 + Math.sin(a) * 26); g.lineTo(26 + Math.cos(a) * 36, -46 + Math.sin(a) * 36); g.stroke(); } }
    g.strokeStyle = cor; g.lineWidth = 6; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-50, 0); g.lineTo(0, -40); g.lineTo(50, 0); g.stroke();
    g.strokeRect(-38, -4, 76, 54);
    g.fillStyle = '#2B5BC9'; g.beginPath(); g.moveTo(-30, -10); g.lineTo(0, -34); g.lineTo(10, -26); g.lineTo(-20, -2); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-6, -30); g.lineTo(4, -38); g.lineTo(34, -14); g.lineTo(24, -6); g.closePath(); g.fill();
    g.fillStyle = cor; g.fillRect(8, 16, 18, 34); g.fillRect(-28, 14, 20, 16);
    g.restore();
  }
  function desenharTabela(g, W, H, st, T, rec, stories) {
    const gr = g.createRadialGradient(W * 0.7, H * 0.2, 40, W * 0.6, H * 0.45, Math.max(W, H));
    gr.addColorStop(0, '#1C4598'); gr.addColorStop(0.55, C.azul); gr.addColorStop(1, '#061A44');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    if (rec.foto) { g.save(); g.globalAlpha = 0.16; cobrir(g, rec.foto, 0, 0, W, H, 0.5); g.restore(); }
    g.save(); g.globalAlpha = 0.06; g.strokeStyle = '#FFFFFF'; g.lineWidth = 2;
    for (let i = -H; i < W; i += 64) { g.beginPath(); g.moveTo(i, H); g.lineTo(i + H * 0.5, 0); g.stroke(); }
    g.restore();
    const ks = A.kitsDoAnuncio(st), x = 60, larg = W - 2 * x, hR = stories ? 300 : 210;
    let y = stories ? 210 : 56;
    casinha(g, W - 150, y + 120, 2.1, C.branco, true);
    y += paragrafo(g, T.titulo, x, y, larg - 230, { tam: caber(g, T.titulo, larg - 230, { tam: stories ? 84 : 76, peso: 800, marcar: true }, 3), peso: 800, lh: 1.04, marcar: true }, true) + 34;
    const hBot = stories ? 120 : 104, hFaixa = T.itens.length ? (stories ? 120 : 96) : 0;
    const yBot = H - hR - hBot - (stories ? 70 : 30);
    const yFaixa = yBot - hFaixa - 26;
    const nK = Math.max(1, ks.length), gap = stories ? 40 : 28;
    const hCard = Math.min(stories ? 300 : 230, (yFaixa - 20 - y - gap * (nK - 1)) / nK);
    const temDestaque = ks.some(function (k) { return k.destaque; });
    ks.forEach(function (k, i) {
      const dest = k.destaque || (!temDestaque && nK === 3 && i === 1);
      const cx = dest ? x - 10 : x, cw = dest ? larg + 20 : larg, colP = cw * 0.36, xp = cx + cw - colP;
      g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
      g.fillStyle = C.branco; rr(g, cx, y, cw, hCard, 24); g.fill(); g.restore();
      if (dest) {
        g.save(); rr(g, cx, y, cw, hCard, 24); g.clip();
        const go = g.createLinearGradient(0, y, 0, y + hCard); go.addColorStop(0, C.ouro2); go.addColorStop(1, C.ouro);
        g.fillStyle = go; g.fillRect(xp, y, colP, hCard); g.restore();
        g.strokeStyle = C.ouro; g.lineWidth = 8; rr(g, cx, y, cw, hCard, 24); g.stroke();
      } else { g.strokeStyle = '#D6DEEC'; g.lineWidth = 2; g.beginPath(); g.moveTo(xp, y + 22); g.lineTo(xp, y + hCard - 22); g.stroke(); }
      casinha(g, cx + 80, y + hCard / 2 + 6, Math.min(1.15, hCard / 200), C.marinho, true);
      const xt = cx + 150, lt = xp - xt - 16;
      let ty = y + hCard * 0.12;
      const tN = Math.min(46, hCard * 0.2);
      ty += paragrafo(g, k.nome || ('Kit ' + kwpTxt(k.kwp) + ' kWp'), xt, ty, lt, { tam: tN, peso: 800, cor: C.marinho, lh: 1.05 }, true) + 6;
      // módulos e inversor numa linha só ("5 módulos de 620 W + inversor de 3 kW"), que diminui se não couber
      const curto = function (x) { return String(x || '').trim().replace(/ de (?=[\d])/g, ' '); };   // "5 módulos de 620 W" → "5 módulos 620 W"
      const inv = curto(k.inversor), mods = curto(k.modulos);
      const equip = [mods, inv && mods ? inv.charAt(0).toLowerCase() + inv.slice(1) : inv].filter(Boolean).join(' + ');
      const dados = [equip ? '▦ ' + equip : '', n(k.geracao) > 0 ? '⚡ ≈ ' + U.fmt(n(k.geracao), 0) + ' kWh/mês' : '', n(k.conta) > 0 ? 'Conta de até R$ ' + A.reais(k.conta) : ''].filter(Boolean);
      const tD = Math.min(28, (y + hCard - hCard * 0.1 - ty) / Math.max(1, dados.length) / 1.28);
      dados.forEach(function (s, j) {
        const conta = j === dados.length - 1 && n(k.conta) > 0, t = equip && j === 0 ? Math.min(tD, caberLinha(g, s, lt, tD, 600)) : tD;
        paragrafo(g, s, xt, ty + j * tD * 1.28 + (tD - t) * 0.5, lt, { tam: t, peso: conta ? 800 : 600, cor: conta ? C.azul2 : '#2A3550', lh: 1.1 }, true);
      });
      if (n(k.preco) > 0) {
        const v = A.reais(k.preco);
        let t = Math.min(80, hCard * 0.4);
        g.font = fonte(800, t);
        while (g.measureText(v).width + t * 0.55 > colP - 26 && t > 26) { t -= 2; g.font = fonte(800, t); }
        const wv = g.measureText(v).width; g.font = fonte(800, t * 0.38); const wr = g.measureText('R$').width;
        const x0 = xp + (colP - wv - wr - 8) / 2, base = y + hCard / 2 + t * 0.2;
        g.fillStyle = C.marinho; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillText('R$', x0, base); g.font = fonte(800, t); g.fillText(v, x0 + wr + 8, base);
        g.font = fonte(700, t * 0.36); g.textAlign = 'center'; g.fillText('à vista', xp + colP / 2, base + t * 0.52);
      }
      if (dest) {
        const s = 'MAIS ESCOLHIDO';
        g.font = fonte(800, 26);
        const w = g.measureText(s).width + 48, hh = 46, px = cx + (cw - w) / 2, py = y - hh / 2;
        g.fillStyle = C.ouro; rr(g, px, py, w, hh, hh / 2); g.fill();
        g.fillStyle = C.marinho; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, px + w / 2, py + hh / 2 + 1);
      }
      y += hCard + gap;
    });
    if (T.itens.length) {
      const s = T.itens.join(' · ');
      g.fillStyle = C.ouro; g.fillRect(0, yFaixa, W, hFaixa);
      g.save(); g.translate(x + 6, yFaixa + hFaixa / 2 - 28); g.fillStyle = C.marinho;
      g.fill(new Path2D('M28 2 L52 11 V28 C52 43 41 53 28 56 C15 53 4 43 4 28 V11 Z'));
      g.strokeStyle = C.ouro2; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(16, 29); g.lineTo(25, 38); g.lineTo(41, 21); g.stroke(); g.restore();
      const tF = caber(g, s, larg - 100, { tam: 32, peso: 800 }, 2), hF = paragrafo(g, s, 0, 0, larg - 100, { tam: tF, peso: 800, lh: 1.15 }, false);
      paragrafo(g, s, x + 88, yFaixa + (hFaixa - hF) / 2, larg - 100, { tam: tF, peso: 800, lh: 1.15, cor: C.marinho }, true);
    }
    if (T.validade) { g.font = fonte(700, 26); g.fillStyle = C.ouro2; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('⏳ ' + T.validade, W / 2, yBot - 12); }
    botao(g, T.chamada, x + 20, yBot, larg - 40, hBot, { escuro: true, icone: true, tam: 40, linhas: 1 });
    rodape(g, W, H, hR, rec.logo, T, true);
  }

  /* ------------------------------------------------------------ modelo "geração" (kit solar em kWh/mês, também em carrossel) */

  const G = { laranja: '#FD7901', laranja1: '#FF8E1E', laranja2: '#F26C00', azulTopo: '#012050', azul: '#01245A', azulBase: '#011940', ciano: '#00B4F7', papel: '#F8F9F9' };

  function caberLinha(g, s, larg, tam, peso) {
    let t = tam;
    g.font = fonte(peso, t);
    while (t > 14 && g.measureText(s).width > larg) { t -= 2; g.font = fonte(peso, t); }
    return t;
  }
  const lerp = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  function quad(g, q) { g.beginPath(); g.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) g.lineTo(q[i][0], q[i][1]); g.closePath(); }
  // módulo fotovoltaico em perspectiva (q: cantos a partir do alto à esquerda, em sentido horário): células, reflexo e moldura
  function modulo(g, q, cols, lins, o) {
    o = o || {};
    g.save(); quad(g, q);
    const gr = g.createLinearGradient(q[0][0], q[0][1], q[2][0], q[2][1]);
    gr.addColorStop(0, o.c0 || '#2A4B8E'); gr.addColorStop(0.5, o.c1 || '#15306A'); gr.addColorStop(1, o.c2 || '#0B1C44');
    g.fillStyle = gr; g.fill(); g.clip();
    g.strokeStyle = o.grade || 'rgba(205,220,245,.5)'; g.lineWidth = o.lg || 1.6;
    for (let i = 1; i < cols; i++) { const a = lerp(q[0], q[1], i / cols), b = lerp(q[3], q[2], i / cols); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    for (let j = 1; j < lins; j++) { const a = lerp(q[0], q[3], j / lins), b = lerp(q[1], q[2], j / lins); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    if (o.brilho) {
      const b = o.brilho, rg = g.createRadialGradient(b[0], b[1], 4, b[0], b[1], b[2]);
      rg.addColorStop(0, 'rgba(255,196,120,.9)'); rg.addColorStop(0.3, 'rgba(255,140,60,.42)'); rg.addColorStop(1, 'rgba(255,140,60,0)');
      g.fillStyle = rg; g.fillRect(b[0] - b[2], b[1] - b[2], 2 * b[2], 2 * b[2]);
    }
    g.restore();
    if (o.moldura) { g.save(); quad(g, q); g.strokeStyle = o.moldura; g.lineWidth = o.lm || 5; g.lineJoin = 'round'; g.stroke(); g.restore(); }
  }
  // cena sem foto: entardecer, telhados com módulos ao fundo e, na frente, dois módulos e o inversor (desenho em 1080 × 320)
  function cenaKit(g, W, y0, y1, bandaTopo, bandaFim) {
    const s = Math.min(1.12, (bandaFim - bandaTopo) / 320), tx = (W - 1080 * s) / 2, ty = bandaFim - 320 * s;
    const hz = ty + 200 * s, f = function (y) { return Math.max(0, Math.min(1, (y - y0) / (y1 - y0))); };
    const ceu = g.createLinearGradient(0, y0, 0, y1);
    ceu.addColorStop(0, '#0A2A63'); ceu.addColorStop(f(hz - 170 * s), '#1C3C78'); ceu.addColorStop(f(hz - 60 * s), '#6A5A7A');
    ceu.addColorStop(f(hz), '#E8893C'); ceu.addColorStop(f(hz + 30 * s), '#5A3B37'); ceu.addColorStop(1, '#141C30');
    g.fillStyle = ceu; g.fillRect(0, y0, W, y1 - y0);
    const sol = g.createRadialGradient(W * 0.46, hz, 6, W * 0.46, hz, 300 * s);
    sol.addColorStop(0, 'rgba(255,214,140,.95)'); sol.addColorStop(0.25, 'rgba(255,150,70,.55)'); sol.addColorStop(1, 'rgba(255,130,60,0)');
    g.fillStyle = sol; g.fillRect(0, y0, W, y1 - y0);
    g.save(); g.translate(tx, ty); g.scale(s, s);
    // árvores à esquerda
    g.fillStyle = '#0C1828';
    [[10, 196, 70, 46], [95, 186, 60, 52], [165, 200, 55, 34], [-40, 205, 60, 30]].forEach(function (e) { g.beginPath(); g.ellipse(e[0], e[1], e[2], e[3], 0, 0, Math.PI * 2); g.fill(); });
    // casa à direita: parede, janela acesa e beiral
    const pw = g.createLinearGradient(880, 40, 1140, 200); pw.addColorStop(0, '#5A4438'); pw.addColorStop(1, '#2E2422');
    P(g, 'M870 52 L1160 84 L1160 205 L870 196 Z', pw);
    const jan = g.createLinearGradient(0, 96, 0, 160); jan.addColorStop(0, '#FFC27A'); jan.addColorStop(1, '#D9752E');
    g.fillStyle = jan; g.fillRect(955, 96, 120, 58); g.fillStyle = 'rgba(60,40,30,.8)'; g.fillRect(1012, 96, 5, 58);
    g.strokeStyle = '#15151C'; g.lineWidth = 20; g.lineCap = 'round'; g.beginPath(); g.moveTo(850, 40); g.lineTo(1170, 76); g.stroke();
    // chão / telhado da frente e os módulos ao fundo
    const ch = g.createLinearGradient(0, 200, 0, 330); ch.addColorStop(0, '#2A3047'); ch.addColorStop(1, '#0E1528');
    P(g, 'M-80 214 L1160 196 L1160 360 L-80 360 Z', ch);
    modulo(g, [[-60, 222], [232, 210], [246, 292], [-60, 306]], 8, 3, { c0: '#22427E', c1: '#142B5C', c2: '#0C1B3C', brilho: [200, 214, 150], grade: 'rgba(190,205,235,.35)', lg: 1.2 });
    modulo(g, [[862, 206], [1160, 190], [1160, 300], [842, 318]], 8, 3, { c0: '#22427E', c1: '#142B5C', c2: '#0C1B3C', brilho: [880, 206, 170], grade: 'rgba(190,205,235,.35)', lg: 1.2 });
    // sombra dos produtos
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(520, 318, 400, 20, 0, 0, Math.PI * 2); g.fill();
    // dois módulos em pé
    const frente = [[231, -3], [481, 40], [544, 305], [279, 314]];
    const tras = frente.map(function (p) { return [p[0] - 62, p[1] + 11]; });
    modulo(g, tras, 6, 10, { c0: '#1D3A75', c1: '#11285A', c2: '#0A1838', moldura: '#8D99AC', lm: 5 });
    P(g, 'M223 -1 L231 -3 L279 314 L270 316 Z', '#6E7A8E');
    modulo(g, frente, 6, 10, { brilho: [455, 58, 260], moldura: '#C9D2DE', lm: 6 });
    // inversor: lateral com aletas, frente prateada, faixa azul com o filete laranja, visor e conectores
    const lat = g.createLinearGradient(842, 0, 890, 0); lat.addColorStop(0, '#3E4654'); lat.addColorStop(1, '#1D2129');
    P(g, 'M836 6 L888 24 L888 258 L836 270 Z', lat);
    g.strokeStyle = '#161A20'; g.lineWidth = 3;
    for (let xx = 848; xx < 886; xx += 8) { g.beginPath(); g.moveTo(xx, 14 + (xx - 836) * 0.35); g.lineTo(xx, 262 - (xx - 836) * 0.2); g.stroke(); }
    g.save(); rr(g, 587, -3, 255, 274, 20);
    const fr = g.createLinearGradient(587, -3, 842, 271); fr.addColorStop(0, '#F7F9FB'); fr.addColorStop(0.55, '#D7DCE3'); fr.addColorStop(1, '#AEB6C2');
    g.fillStyle = fr; g.fill(); g.clip();
    P(g, 'M560 214 Q700 200 870 162 L870 300 L560 300 Z', '#22305C');
    g.strokeStyle = G.laranja; g.lineWidth = 7; g.beginPath(); g.moveTo(560, 210); g.quadraticCurveTo(700, 196, 870, 158); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; rr(g, 589, -1, 251, 270, 19); g.stroke();
    rr(g, 664, 110, 94, 46, 9); g.fillStyle = '#0D1116'; g.fill(); g.strokeStyle = '#3A424D'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = '#3DDC5F'; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.arc(685, 134, 9, -Math.PI * 0.3, Math.PI * 1.3); g.stroke(); g.beginPath(); g.moveTo(685, 122); g.lineTo(685, 132); g.stroke();
    g.fillStyle = '#3DDC5F'; for (let b = 0; b < 5; b++) g.fillRect(704 + b * 9, 146 - (5 + b * 4), 6, 5 + b * 4);
    g.fillStyle = '#8E97A3'; [[603, 13], [826, 13], [603, 255], [826, 255]].forEach(function (c) { g.beginPath(); g.arc(c[0], c[1], 4.5, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#14171C'; [622, 644, 666, 760, 782, 804].forEach(function (x) { rr(g, x, 268, 15, 30, 4); g.fill(); });
    g.restore();
  }
  // ícones dos serviços (traço branco) e o pino do local (laranja)
  function icone(g, tipo, cx, cy, tam, cor) {
    g.save(); g.translate(cx, cy); g.scale(tam / 48, tam / 48);
    g.strokeStyle = cor; g.fillStyle = cor; g.lineWidth = 3.6; g.lineJoin = 'round'; g.lineCap = 'round';
    if (tipo === 'doc') {
      rr(g, -16, -21, 32, 42, 5); g.stroke();
      [-10, -2, 6].forEach(function (y, i) { g.beginPath(); g.moveTo(-8, y); g.lineTo(i === 2 ? 3 : 8, y); g.stroke(); });
    } else if (tipo === 'engrenagem') {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        [[15, a - 0.3], [21, a - 0.16], [21, a + 0.16], [15, a + 0.3]].forEach(function (p, j) { const x = p[0] * Math.cos(p[1]), y = p[0] * Math.sin(p[1]); if (!i && !j) g.moveTo(x, y); else g.lineTo(x, y); });
      }
      g.closePath(); g.stroke(); g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.stroke();
    } else if (tipo === 'escudo') {
      g.stroke(new Path2D('M0 -21 L17 -14 L17 0 C17 11 9 18 0 22 C-9 18 -17 11 -17 0 L-17 -14 Z'));
      g.beginPath(); g.moveTo(-8, 0); g.lineTo(-2, 6); g.lineTo(9, -6); g.stroke();
    } else if (tipo === 'modulo') {
      // módulo: retângulo inclinado com a grade das células
      g.beginPath(); g.moveTo(-19, 15); g.lineTo(-11, -17); g.lineTo(19, -17); g.lineTo(11, 15); g.closePath(); g.stroke();
      g.lineWidth = 2.4;
      [-6, 4].forEach(function (yy) { g.beginPath(); g.moveTo(-18 + (15 - yy) * 0.25 + 1, yy); g.lineTo(12 + (15 - yy) * 0.25, yy); g.stroke(); });
      [-1, 9].forEach(function (xx) { g.beginPath(); g.moveTo(xx - 8, 15); g.lineTo(xx, -17); g.stroke(); });
    } else if (tipo === 'inversor') {
      // inversor: caixa com o visor e o raio
      rr(g, -16, -19, 32, 38, 5); g.stroke();
      g.lineWidth = 2.4; rr(g, -9, -12, 18, 9, 2); g.stroke();
      g.beginPath(); g.moveTo(2, 1); g.lineTo(-4, 9); g.lineTo(1, 9); g.lineTo(-3, 15); g.stroke();
    } else if (tipo === 'bateria') {
      rr(g, -18, -11, 33, 22, 4); g.stroke();
      g.fillRect(16, -5, 4, 10);
      g.fillRect(-13, -6, 8, 12); g.fillRect(-3, -6, 8, 12);
    } else if (tipo === 'pino') {
      g.fill(new Path2D('M0 22 C-5 14 -16 3 -16 -6 A16 16 0 1 1 16 -6 C16 3 5 14 0 22 Z'));
      g.fillStyle = G.azul; g.beginPath(); g.arc(0, -6, 6, 0, Math.PI * 2); g.fill();
    } else {
      g.beginPath(); g.arc(0, 0, 19, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(-8, 0); g.lineTo(-2, 6); g.lineTo(9, -6); g.stroke();
    }
    g.restore();
  }
  A.iconeDoServico = function (s) {
    const t = String(s || '').toLowerCase();
    return /projet|engenh|dimension|estudo/.test(t) ? 'doc' : /instala|montag|manuten|equipe/.test(t) ? 'engrenagem' : /homolog|garant|segur|aprova|distribuidora/.test(t) ? 'escudo' : 'ok';
  };
  // ícone do WhatsApp: círculo verde com o balão branco
  function zapRedondo(g, cx, cy, r) {
    g.save(); g.fillStyle = '#25D366'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = r * 0.07; g.stroke(); g.restore();
    const t = r * 1.36; icZap(g, cx - t / 2, cy - t * 15.8 / 32, t, '#FFFFFF');
  }

  // paletas de destaque: laranja (kit solar em kWh/mês e marcas) e dourada (demais modelos)
  const ACENTOS = { laranja: { a: '#FF8E1E', b: '#F26C00', linha: '#FD7901', texto: '#FFFFFF' }, ouro: { a: '#FFC233', b: '#F6A81C', linha: '#F6A81C', texto: '#08265B' } };
  // fundo azul com uma luz e o cabeçalho branco com o logotipo e o filete
  function fundoAzul(g, W, H, hH, yLuz, raio) {
    const fd = g.createLinearGradient(0, hH, 0, H); fd.addColorStop(0, G.azulTopo); fd.addColorStop(0.5, G.azul); fd.addColorStop(1, G.azulBase);
    g.fillStyle = fd; g.fillRect(0, 0, W, H);
    const luz = g.createRadialGradient(W / 2, yLuz, 20, W / 2, yLuz, raio);
    luz.addColorStop(0, 'rgba(40,96,190,.45)'); luz.addColorStop(1, 'rgba(40,96,190,0)');
    g.fillStyle = luz; g.fillRect(0, hH, W, H - hH);
  }
  function cabecalhoBranco(g, W, hH, logo, stories, cor) {
    g.fillStyle = G.papel; g.fillRect(0, 0, W, hH);
    if (logo) {
      const lh0 = hH * (stories ? 0.5 : 0.74), k2 = Math.min(W * 0.62 / logo.width, lh0 / logo.height), lw = logo.width * k2, lh = logo.height * k2;
      g.drawImage(logo, W / 2 - lw / 2, stories ? hH - lh - 26 : (hH - lh) / 2, lw, lh);
    }
    const sb = g.createLinearGradient(0, hH, 0, hH + 26); sb.addColorStop(0, 'rgba(0,0,0,.35)'); sb.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sb; g.fillRect(0, hH, W, 26);
    g.fillStyle = cor; g.fillRect(0, hH - 3, W, 6);
  }
  // base (de baixo para cima): observação, régua, WhatsApp e botão — as posições e o desenho
  function planoBase(g, W, H, T, k, stories) {
    const nota = T.validade ? T.validade + '. ' + T.nota : T.nota;
    const larNota = W - 150, hNota = nota ? paragrafo(g, nota, 0, 0, larNota, { tam: 22 * k, peso: 500, lh: 1.4, italico: true }, false) : 0;
    const yNota = H - (stories ? 200 : 26 * k) - hNota, yRegua = yNota - 16 * k;
    const zaps = [T.whatsapp, T.whatsapp2].filter(Boolean), cZap = yRegua - 48 * k;
    const hBot = 87 * k, yBot = (zaps.length ? cZap - 45 * k : yRegua - 30 * k) - hBot;
    return { nota: nota, larNota: larNota, yNota: yNota, yRegua: yRegua, zaps: zaps, cZap: cZap, hBot: hBot, yBot: yBot };
  }
  function desenharBase(g, W, T, k, b, ac) {
    const cx = W / 2, branco = '#FFFFFF';
    // botão
    const xB = 108, wB = W - 216, cham = String(T.chamada || '').toLocaleUpperCase('pt-BR');
    g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 22; g.shadowOffsetY = 7;
    const gb = g.createLinearGradient(0, b.yBot, 0, b.yBot + b.hBot); gb.addColorStop(0, ac.a); gb.addColorStop(1, ac.b);
    g.fillStyle = gb; rr(g, xB, b.yBot, wB, b.hBot, 28 * k); g.fill(); g.restore();
    const tC = caberLinha(g, cham, wB - 70, 50 * k, 800);
    g.save(); g.shadowColor = 'rgba(80,30,0,.3)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
    g.font = fonte(800, tC); g.fillStyle = ac.texto; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(cham, cx, b.yBot + b.hBot / 2 + 0.36 * tC); g.restore();
    // WhatsApp (um ou dois)
    if (b.zaps.length) {
      const rZ = 29 * k, gap = 70 * k;
      let tZ = 48 * k;
      const larg = function () { g.font = fonte(700, tZ); return b.zaps.reduce(function (a, z) { return a + 2 * rZ + 14 * k + g.measureText(z).width; }, 0) + (b.zaps.length - 1) * gap; };
      while (larg() > W - 60 && tZ > 20) tZ -= 1;
      let x = cx - larg() / 2;
      b.zaps.forEach(function (z) {
        zapRedondo(g, x + rZ, b.cZap, rZ);
        g.font = fonte(700, tZ); g.fillStyle = branco; g.textAlign = 'left'; g.fillText(z, x + 2 * rZ + 14 * k, b.cZap + 0.36 * tZ);
        x += 2 * rZ + 14 * k + g.measureText(z).width + gap;
      });
    }
    // régua azul e a observação em itálico (com a validade, quando há)
    g.fillStyle = G.ciano; g.fillRect(53, b.yRegua, W - 106, 3 * k);
    if (b.nota) paragrafo(g, b.nota, (W - b.larNota) / 2, b.yNota, b.larNota, { tam: 22 * k, peso: 500, lh: 1.4, italico: true, cor: 'rgba(255,255,255,.92)', alinhar: 'centro' }, true);
  }

  /* ------------------------------------------------------------ arte das marcas (inversores e módulos), sozinha ou no carrossel */

  function desenharMarcas(g, W, H, M, rec, stories, ac) {
    const k = stories ? 1.1 : 1, hH = stories ? 300 : 150, cx = W / 2, branco = '#FFFFFF';
    fundoAzul(g, W, H, hH, H * 0.5, 760 * k);
    cabecalhoBranco(g, W, hH, rec.logo, stories, ac.linha);
    // título (até 2 linhas, *destaque* na cor), filete e a frase
    const larT = W - 140, tT = caber(g, M.titulo, larT, { tam: (stories ? 100 : 86), peso: 800, marcar: true }, 2);
    const yT = hH + (stories ? 80 : 44) * k;
    g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 12; g.shadowOffsetY = 3;
    const hT = paragrafo(g, M.titulo, 70, yT, larT, { tam: tT, peso: 800, lh: 1.02, marcar: true, alinhar: 'centro', destaque: ac.a }, true); g.restore();
    const yF = yT + hT + 14 * k;
    g.fillStyle = G.ciano; rr(g, cx - 131 * k, yF, 262 * k, 7 * k, 3.5 * k); g.fill();
    let y = yF + 7 * k + 22 * k;
    if (M.subtitulo) {
      let tS = caber(g, M.subtitulo, W - 130, { tam: 34 * k, peso: 600 }, 1);   // numa linha; se ficar pequena demais, em duas
      if (tS < 27 * k) tS = caber(g, M.subtitulo, W - 160, { tam: 34 * k, peso: 600 }, 2);
      g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 10; g.shadowOffsetY = 2;
      y += paragrafo(g, M.subtitulo, 65, y, W - 130, { tam: tS, peso: 600, lh: 1.25, alinhar: 'centro' }, true); g.restore();
    }
    const b = planoBase(g, W, H, M, k, stories);
    // os grupos: rótulo com filetes e a grade de cartões brancos com os logotipos (ou o nome)
    const grupos = M.grupos.filter(function (gr) { return gr.itens.length; });
    const top = y + 34 * k, fim = b.yBot - 40 * k, mx = 64, gapC = 18 * k, hRot = 44 * k, gapG = 34 * k;
    const lay = grupos.map(function (gr) { const n = gr.itens.length, cols = n <= 4 ? n : (n <= 6 ? 3 : 4); return { cols: cols, lins: Math.ceil(n / cols) }; });
    const linhas = lay.reduce(function (a, l) { return a + l.lins; }, 0);
    const fixo = grupos.length * (hRot + 14 * k) + Math.max(0, grupos.length - 1) * gapG + lay.reduce(function (a, l) { return a + (l.lins - 1) * gapC; }, 0);
    const hC = Math.max(60, Math.min((stories ? 170 : 132) * k, (fim - top - fixo) / Math.max(1, linhas)));
    const sobra = Math.max(0, fim - top - fixo - hC * linhas);
    y = top + sobra * 0.35;
    grupos.forEach(function (gr, gi) {
      // rótulo
      g.font = fonte(800, 30 * k);
      const rot = gr.rotulo.toLocaleUpperCase('pt-BR'), tw = g.measureText(rot).width, yr = y + hRot / 2;
      g.fillStyle = ac.a; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(rot, cx, yr + 1);
      g.fillStyle = 'rgba(0,180,247,.75)'; g.fillRect(mx, yr - 1.5, cx - tw / 2 - 24 - mx, 3); g.fillRect(cx + tw / 2 + 24, yr - 1.5, W - mx - (cx + tw / 2 + 24), 3);
      g.textBaseline = 'alphabetic';
      y += hRot + 14 * k;
      // cartões
      const L = lay[gi], wC = (W - 2 * mx - (L.cols - 1) * gapC) / L.cols;
      gr.itens.forEach(function (it, i) {
        const lin = Math.floor(i / L.cols), col = i % L.cols, naLinha = Math.min(L.cols, gr.itens.length - lin * L.cols);
        const x0 = mx + (W - 2 * mx - (naLinha * wC + (naLinha - 1) * gapC)) / 2 + col * (wC + gapC), y0 = y + lin * (hC + gapC);
        g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 16; g.shadowOffsetY = 5; g.fillStyle = branco; rr(g, x0, y0, wC, hC, 18 * k); g.fill(); g.restore();
        const lg = rec.marcas ? rec.marcas[A.chaveLogo(it)] : null;
        if (lg) {
          const pw = wC - 40 * k, ph = hC - 30 * k, kl = Math.min(pw / lg.width, ph / lg.height), lw = lg.width * kl, lh = lg.height * kl;
          g.drawImage(lg, x0 + (wC - lw) / 2, y0 + (hC - lh) / 2, lw, lh);
        } else {
          const tN = Math.min(caberLinha(g, it.nome, wC - 44 * k, 40 * k, 800), hC * 0.42);
          g.font = fonte(800, tN); g.fillStyle = G.azul; g.textAlign = 'center'; g.fillText(it.nome, x0 + wC / 2, y0 + hC / 2 + 0.36 * tN);
        }
      });
      y += L.lins * hC + (L.lins - 1) * gapC + gapG;
    });
    desenharBase(g, W, M, k, b, ac);
  }

  // selos dos equipamentos: ícone + texto em cápsulas com borda azul-clara, centralizados numa linha
  function selosEquip(g, W, lista, y, h, k) {
    const tipo = function (s) { return /bateria/i.test(s) ? 'bateria' : (/inversor/i.test(s) ? 'inversor' : 'modulo'); };
    let t = 31 * k;
    const ic = 34 * k, pad = 18 * k, gap = 14 * k;
    const larg = function () { g.font = fonte(600, t); return lista.reduce(function (a, s) { return a + ic + 10 * k + g.measureText(s).width + 2 * pad; }, 0) + (lista.length - 1) * gap; };
    while (larg() > W - 70 && t > 18) t -= 1;
    let x = W / 2 - larg() / 2;
    lista.forEach(function (s) {
      g.font = fonte(600, t);
      const w = ic + 10 * k + g.measureText(s).width + 2 * pad;
      g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
      g.fillStyle = 'rgba(1,32,80,.82)'; rr(g, x, y, w, h, h / 2); g.fill(); g.restore();
      g.strokeStyle = G.ciano; g.lineWidth = 2 * k; rr(g, x, y, w, h, h / 2); g.stroke();
      icone(g, tipo(s), x + pad + ic / 2, y + h / 2, ic, '#FFFFFF');
      g.font = fonte(600, t); g.fillStyle = '#FFFFFF'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillText(s, x + pad + ic + 10 * k, y + h / 2 + 0.36 * t);
      x += w + gap;
    });
  }

  function desenharGeracao(g, W, H, st, T, rec, stories) {
    const k = stories ? 1.1 : 1, hH = stories ? 300 : 150, cx = W / 2, branco = '#FFFFFF';
    fundoAzul(g, W, H, hH, hH + 330 * k, 620 * k);   // a luz fica atrás do número

    // bloco de cima: título, filete azul, linha de cima, número, kWh/mês e a frase
    const tit = T.titulo.replace(/\*/g, ''), num = T.numero || '—';
    // com o preço e os equipamentos, título e número um pouco menores para a foto continuar grande
    const kp = (T.preco ? 0.93 : 1) * (T.equip && T.equip.length ? 0.94 : 1) * (T.contaKit && T.destaque ? 0.95 : 1);
    const tTit = caberLinha(g, tit, W - 120, 137 * k * kp, 800), tSub = T.subtitulo ? caberLinha(g, T.subtitulo, W - 140, 40 * k, 600) : 0;
    const tNum = caberLinha(g, num, W - 160, 210 * k * kp, 800), tUni = 66 * k, tFra = T.destaque ? caberLinha(g, T.destaque, W - 110, 36 * k, 600) : 0;
    const bTit = hH + (stories ? 70 : 38) * k + 0.72 * tTit, yFilete = bTit + 22 * k;
    const bSub = tSub ? yFilete + 21 * k + 0.72 * tSub : yFilete + 7 * k;
    // a conta de luz que o kit atende, em destaque, logo abaixo do kWh/mês
    const partesConta = T.contaKit ? [{ t: 'Para conta de luz de até ', p: 600, c: branco }, { t: 'R$\u00a0' + T.contaKit, p: 800, c: G.laranja1 }, { t: '/mês', p: 600, c: branco }] : [];
    let tCon = T.contaKit ? 38 * k : 0;
    const largConta = function () { return partesConta.reduce(function (a, q) { g.font = fonte(q.p, tCon); return a + g.measureText(q.t).width; }, 0); };
    while (tCon && largConta() > W - 100 && tCon > 18) tCon -= 1;
    const bNum = bSub + 24 * k + 0.72 * tNum, bUni = bNum + 4 * k + 0.72 * tUni, bCon = tCon ? bUni + 16 * k + 0.72 * tCon : bUni;
    const bFra = tFra ? bCon + 14 * k + 0.72 * tFra : bCon;
    // equipamentos do kit (módulos, inversor e bateria) em selos logo abaixo da frase
    const hEq = T.equip && T.equip.length ? 58 * k : 0, yEq = bFra + 18 * k;
    const bandaTopo = (hEq ? yEq + hEq : bFra) + 12 * k;
    // bloco de baixo (de baixo para cima): observação, régua, WhatsApp, botão, local e serviços
    const base = planoBase(g, W, H, T, k, stories), yBot = base.yBot;
    const tLin = 33 * k, bLocal = yBot - 21 * k, bServ = (T.local ? bLocal - 52 * k : bLocal);
    const its = T.itens.slice(0, 4), fimBase = its.length ? bServ - 0.72 * tLin - 28 * k : (T.local ? bLocal - 0.72 * tLin - 28 * k : yBot - 24 * k);
    // o preço: etiqueta azul com borda laranja, metade sobre a parte de baixo da foto
    const hPreco = T.preco ? 100 * k : 0, yPreco = fimBase + 6 * k - hPreco, bandaFim = T.preco ? yPreco + hPreco * 0.55 : fimBase;

    // a foto (ou a cena) no meio, sumindo no azul em cima e embaixo
    const bandaH = Math.max(120, bandaFim - bandaTopo), r0 = Math.round(bandaTopo - 0.45 * bandaH), r1 = Math.round(bandaFim + 0.25 * bandaH);
    const off = document.createElement('canvas'); off.width = W; off.height = r1 - r0;
    const o2 = off.getContext('2d');
    // a foto cobre a largura e a faixa do meio (centrada nela), sem ampliar além disso; o que sobra some no degradê
    let fTopo = r0, fFim = r1;
    if (rec.foto) {
      const im = rec.foto, kf = Math.max(W / im.naturalWidth, bandaH * 1.12 / im.naturalHeight), iw = im.naturalWidth * kf, ih = im.naturalHeight * kf;
      fTopo = Math.max(r0, (bandaTopo + bandaFim) / 2 - ih / 2); fFim = Math.min(r1, fTopo + ih);
      o2.drawImage(im, (W - iw) / 2, (bandaTopo + bandaFim) / 2 - ih / 2 - r0, iw, ih);
    } else cenaKit(o2, W, 0, r1 - r0, bandaTopo - r0, bandaFim - r0);
    o2.globalCompositeOperation = 'destination-in';
    const ms = o2.createLinearGradient(0, 0, 0, r1 - r0), fr = function (y) { return Math.max(0, Math.min(1, (y - r0) / (r1 - r0))); };
    const t0 = fr(fTopo), t1 = fr(Math.max(fTopo + 70, bandaTopo + 0.1 * bandaH)), b1 = fr(fFim), b0 = fr(Math.min(fFim - 70, bandaFim - 0.12 * bandaH));
    ms.addColorStop(0, 'rgba(0,0,0,0)'); ms.addColorStop(t0, 'rgba(0,0,0,0)'); ms.addColorStop(t0 + (t1 - t0) * 0.45, 'rgba(0,0,0,.22)'); ms.addColorStop(t0 + (t1 - t0) * 0.8, 'rgba(0,0,0,.7)');
    ms.addColorStop(t1, 'rgba(0,0,0,1)'); ms.addColorStop(Math.max(t1, b0), 'rgba(0,0,0,1)'); ms.addColorStop(Math.max(t1, b0 + (b1 - b0) * 0.45), 'rgba(0,0,0,.5)');
    ms.addColorStop(Math.max(t1, b1), 'rgba(0,0,0,0)'); ms.addColorStop(1, 'rgba(0,0,0,0)');
    o2.fillStyle = ms; o2.fillRect(0, 0, W, r1 - r0);
    g.drawImage(off, 0, r0);

    cabecalhoBranco(g, W, hH, rec.logo, stories, G.laranja);

    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const sombra = function (cor, blur, dy) { g.shadowColor = cor; g.shadowBlur = blur; g.shadowOffsetY = dy || 0; };
    // título com brilho
    g.save(); g.font = fonte(800, tTit); g.fillStyle = branco;
    sombra('rgba(130,185,255,.5)', 34); g.fillText(tit, cx, bTit); sombra('rgba(0,0,0,.4)', 10, 3); g.fillText(tit, cx, bTit); g.restore();
    g.fillStyle = G.ciano; rr(g, cx - 131 * k, yFilete, 262 * k, 7 * k, 3.5 * k); g.fill();
    g.save(); sombra('rgba(0,0,0,.45)', 10, 2); g.fillStyle = branco;
    if (tSub) { g.font = fonte(600, tSub); g.fillText(T.subtitulo, cx, bSub); }
    g.restore();
    // número laranja
    g.save(); g.font = fonte(800, tNum);
    const gn = g.createLinearGradient(0, bNum - 0.72 * tNum, 0, bNum); gn.addColorStop(0, G.laranja1); gn.addColorStop(1, G.laranja2);
    g.fillStyle = gn; sombra('rgba(0,0,0,.45)', 22, 6); g.fillText(num, cx, bNum); g.restore();
    g.save(); sombra('rgba(0,0,0,.55)', 14, 3); g.fillStyle = branco;
    g.font = fonte(800, tUni); g.fillText('kWh/mês', cx, bUni);
    if (tFra) { g.font = fonte(600, tFra); g.fillText(T.destaque, cx, bFra); }
    if (tCon) {
      let xc = cx - largConta() / 2;
      g.textAlign = 'left';
      partesConta.forEach(function (q) { g.font = fonte(q.p, tCon); g.fillStyle = q.c; g.fillText(q.t, xc, bCon); xc += g.measureText(q.t).width; });
      g.textAlign = 'center';
    }
    g.restore();
    if (hEq) selosEquip(g, W, T.equip, yEq, hEq, k);

    // serviços com ícones, separados por filetes azuis
    if (its.length) {
      const ic = 46 * k, esp = 16 * k, sep = 32 * k;
      let tS = tLin;
      const larg = function () { g.font = fonte(600, tS); return its.reduce(function (a, s2) { return a + ic + esp + g.measureText(s2).width; }, 0) + (its.length - 1) * (2 * sep + 3 * k); };
      while (larg() > W - 70 && tS > 18) tS -= 1;
      let x = cx - larg() / 2;
      const yc = bServ - 0.36 * tS;
      g.save(); sombra('rgba(0,0,0,.5)', 10, 2);
      its.forEach(function (s2, i) {
        if (i) { g.fillStyle = G.ciano; g.fillRect(x + sep, yc - 26 * k, 3 * k, 52 * k); x += 2 * sep + 3 * k; }
        icone(g, A.iconeDoServico(s2), x + ic / 2, yc, ic, branco);
        g.font = fonte(600, tS); g.fillStyle = branco; g.textAlign = 'left'; g.fillText(s2, x + ic + esp, bServ);
        x += ic + esp + g.measureText(s2).width;
      });
      g.restore();
    }
    // local
    if (T.local) {
      const tL = caberLinha(g, T.local, W - 160, tLin, 600), ip = 40 * k, lw = ip + 14 * k + g.measureText(T.local).width, x = cx - lw / 2;
      g.save(); sombra('rgba(0,0,0,.5)', 10, 2);
      icone(g, 'pino', x + ip / 2, bLocal - 0.36 * tL, ip, G.laranja);
      g.font = fonte(600, tL); g.fillStyle = branco; g.textAlign = 'left'; g.fillText(T.local, x + ip + 14 * k, bLocal); g.restore();
    }
    // etiqueta do preço
    if (T.preco) {
      const partes = [{ t: 'R$', p: 800, f: 42, c: G.laranja1 }, { t: T.preco, p: 800, f: 70, c: branco }].concat(T.precoRotulo ? [{ t: T.precoRotulo, p: 600, f: 32, c: branco }] : []);
      let kz = k;
      const larg = function () { return partes.reduce(function (a, q) { g.font = fonte(q.p, q.f * kz); return a + g.measureText(q.t).width; }, 0) + (partes.length - 1) * 14 * kz; };
      while (larg() > W - 220 && kz > 0.5) kz -= 0.03;
      const wP = Math.max(460 * k, larg() + 96 * k), xP = cx - wP / 2;
      g.save(); sombra('rgba(0,0,0,.5)', 24, 8); g.fillStyle = 'rgba(1,32,80,.94)'; rr(g, xP, yPreco, wP, hPreco, hPreco / 2); g.fill(); g.restore();
      g.strokeStyle = G.laranja; g.lineWidth = 4 * k; rr(g, xP, yPreco, wP, hPreco, hPreco / 2); g.stroke();
      let x = cx - larg() / 2;
      const bP = yPreco + hPreco / 2 + 0.36 * 70 * kz;
      g.textAlign = 'left';
      partes.forEach(function (q) { g.font = fonte(q.p, q.f * kz); g.fillStyle = q.c; g.fillText(q.t, x, bP); x += g.measureText(q.t).width + 14 * kz; });
    }
    desenharBase(g, W, T, k, base, ACENTOS.laranja);
  }

  /* ------------------------------------------------------------ desenho */

  /** Desenha a arte `i` (a do i-ésimo kit, no carrossel) no canvas, já com a largura e a altura do formato. rec: {logo, foto} de A.recursos. */
  A.desenhar = function (cv, st, rec, i) {
    rec = rec || {};
    const F = A.FORMATOS.find(function (f) { return f.v === st.formato; }) || A.FORMATOS[0];
    cv.width = F.w; cv.height = F.h;
    const g = cv.getContext('2d'), m = A.modelo(st.modelo), sl = A.slide(st, i), stories = F.v === 'stories';
    g.clearRect(0, 0, F.w, F.h);
    if (sl.marcas) { desenharMarcas(g, F.w, F.h, A.textosMarcas(st), rec, stories, m.tpl === 'painel' ? ACENTOS.ouro : ACENTOS.laranja); return; }
    const T = A.textos(st, sl.kit);
    if (m.tpl === 'tabela') desenharTabela(g, F.w, F.h, st, T, rec, stories);
    else if (m.tpl === 'comparativo') desenharComparativo(g, F.w, F.h, st, T, rec, stories);
    else if (m.tpl === 'geracao') desenharGeracao(g, F.w, F.h, st, T, rec, stories);
    else desenharPainel(g, F.w, F.h, st, T, rec, stories);
  };

  /** PNG da arte (Blob). */
  A.png = function (cv) { return new Promise(function (res, rej) { cv.toBlob(function (b) { if (b) res(b); else rej(new Error('Não foi possível gerar a imagem.')); }, 'image/png'); }); };

  const limparNome = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\\/:*?"<>|]/g, ''); };
  const NOMES = { obra: 'Obra entregue', tabela: 'Tabela de kits', hibrido: 'Kit hibrido', financiamento: 'Financiamento', comercio: 'Comercio', fazenda: 'Fazenda', geracao: 'Kit solar', destaque: 'Kit', marcas: 'Marcas' };
  /** Nome do arquivo da arte `i`: "Anuncio - Kit 4,96 kWp - feed.png"; no carrossel, numerado ("Anuncio - 02 - Kit solar 700 kWh - feed.png"). */
  A.nomeArquivo = function (st, i, total) {
    const ks = A.kitsDoAnuncio(st), m = A.modelo(st.modelo), sl = A.slide(st, i), k = ks[sl.kit || 0];
    let base = m.carrossel || !NOMES[m.v] ? ((k && k.nome) || NOMES[m.v]) : NOMES[m.v];
    if (m.v === 'geracao') { const T = A.textos(st, sl.kit); base = 'Kit solar' + (T.numero ? ' ' + T.numero + ' kWh' : ''); }
    if (m.v === 'hibrido') base = 'Kit hibrido' + (total > 1 && k && k.nome ? ' ' + k.nome.replace(/^Kit /, '') : '');
    if (sl.marcas) base = 'Marcas';
    const num = total > 1 ? String((i || 0) + 1).padStart(2, '0') + ' - ' : '';
    return limparNome('Anuncio - ' + num + base + ' - ' + (st.formato === 'stories' ? 'stories' : 'feed') + '.png');
  };
  /** Código sugerido para o anúncio (o cliente manda no WhatsApp e o lead chega com a origem): KIT700, KIT496, OBRA, MARCAS… */
  A.codigoSugerido = function (st) {
    const m = A.modelo(st.modelo), ks = A.kitsDoAnuncio(st), k = ks[0];
    const dig = function (v) { return String(v || '').replace(/\D/g, ''); };
    if (m.v === 'geracao') return ks.length > 1 ? 'KITSKWH' : 'KIT' + (dig(k && Math.round(n(k.geracao))) || 'SOLAR');
    if (m.v === 'destaque') return ks.length > 1 ? 'KITS' : 'KIT' + (dig(k && k.kwp) || 'SOLAR');
    return { obra: 'OBRA', tabela: 'TABELA', hibrido: 'HIBRIDO', financiamento: 'FINANC', comercio: 'COMERCIO', fazenda: 'FAZENDA', marcas: 'MARCAS' }[m.v] || 'ANUNCIO';
  };
  /** Nome curto do anúncio para a mensagem do cliente e a campanha ("Kit solar 700 kWh", "Obra entregue", "Marcas que trabalhamos"). */
  A.nomeCampanha = function (st) {
    const m = A.modelo(st.modelo), ks = A.kitsDoAnuncio(st), k = ks[0];
    if (m.v === 'geracao') return 'Kit solar' + (ks.length === 1 && n(k.geracao) > 0 ? ' ' + A.reais(k.geracao) + ' kWh' : '');
    if (m.v === 'destaque') return ks.length === 1 && n(k.kwp) > 0 ? 'Kit solar ' + kwpTxt(k.kwp) + ' kWp' : 'Kits solares';
    return { obra: 'Obra entregue', tabela: 'Tabela de kits solares', hibrido: 'Kit híbrido com bateria', financiamento: 'Financiamento solar', comercio: 'Energia solar para o comércio',
      fazenda: 'Energia solar na fazenda', marcas: 'Marcas que trabalhamos' }[m.v] || 'Energia solar';
  };
  /** Nome do pacote do carrossel: "Anuncio - Carrossel Kit solar - feed.zip". */
  A.nomeCarrossel = function (st) {
    return limparNome('Anuncio - Carrossel ' + (NOMES[st.modelo] || 'Kits') + ' - ' + (st.formato === 'stories' ? 'stories' : 'feed') + '.zip');
  };

  App.Anuncios = A;
})(window.App);
