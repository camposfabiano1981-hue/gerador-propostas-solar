/*
 * Leads (vendas): os contatos antes da proposta — quem é, de onde veio (origem e código do anúncio), em que etapa está, o próximo
 * contato, a estimativa pela conta de luz e o histórico. Uma porta de entrada só (L.receber) para o cadastro na tela, a planilha
 * dos formulários do Facebook/Instagram e o robô do WhatsApp: o mesmo WhatsApp com um lead em aberto vira um novo contato no
 * histórico, sem duplicar. Campanhas (código do anúncio, investimento) e o relatório por origem e por campanha (custo por lead,
 * por venda e retorno). Sem dependência da tela: o robô pode usar este arquivo no servidor (Node) e gravar o lead na nuvem no
 * formato de L.documentoNuvem (usuarios/{uid do dono}/leads/{id}).
 */
(function (raiz) {
  'use strict';

  const App = raiz.App = raiz.App || {};
  const L = {};

  L.ETAPAS = [
    { id: 'novo', t: 'Novo', desc: 'Chegou e ainda não foi atendido' },
    { id: 'contato', t: 'Em contato', desc: 'Conversa em andamento' },
    { id: 'visita', t: 'Visita / simulação', desc: 'Visita técnica ou simulação marcada' },
    { id: 'proposta', t: 'Proposta', desc: 'Proposta feita, em negociação' },
    { id: 'ganho', t: 'Ganho', desc: 'Fechou' },
    { id: 'perdido', t: 'Perdido', desc: 'Não fechou' }
  ];
  L.ORIGENS = [
    { id: 'instagram', t: 'Instagram' }, { id: 'facebook', t: 'Facebook' }, { id: 'google', t: 'Google' }, { id: 'indicacao', t: 'Indicação' },
    { id: 'whatsapp', t: 'WhatsApp direto' }, { id: 'site', t: 'Site' }, { id: 'evento', t: 'Feira / evento' }, { id: 'visita', t: 'Visita / porta a porta' },
    { id: 'outro', t: 'Outro' }
  ];
  L.CANAIS = { manual: 'cadastro na tela', robo: 'robô do WhatsApp', planilha: 'planilha do Facebook/Instagram', site: 'site' };
  L.INTERESSES = [{ id: 'ongrid', t: 'On-grid (conectado à rede)' }, { id: 'hibrido', t: 'Híbrido (com bateria)' }, { id: 'offgrid', t: 'Off-grid (sem rede)' }, { id: 'naosei', t: 'Ainda não sabe' }];
  L.TELHADOS = [{ id: 'ceramica', t: 'Cerâmica' }, { id: 'fibrocimento', t: 'Fibrocimento' }, { id: 'metalico', t: 'Metálico' }, { id: 'laje', t: 'Laje' }, { id: 'solo', t: 'No solo' }, { id: 'outro', t: 'Outro' }];
  L.MOTIVOS_PERDA = ['Preço', 'Fechou com outra empresa', 'Desistiu ou adiou', 'Sem resposta', 'Telhado ou local inviável', 'Financiamento negado', 'Proposta recusada', 'Outro'];
  L.TIPOS_HIST = { criado: '✨', contato: '💬', nota: '📝', ligacao: '📞', whatsapp: '📲', visita: '🏠', etapa: '➡️', proposta: '📄', robo: '🤖' };
  const FINAIS = ['ganho', 'perdido'];

  /* ------------------------------------------------------------ utilidades (sem depender da tela) */

  const U = function () { return App.U || null; };
  /** Número em reais ou kWh a partir de "1.234,56", "R$ 450", 450. */
  const num = function (v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let s = String(v == null ? '' : v).replace(/[^\d,.-]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const x = parseFloat(s);
    return isFinite(x) ? x : 0;
  };
  L.num = num;
  const dois = function (n) { return (n < 10 ? '0' : '') + n; };
  const isoDia = function (d) { return d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()); };
  L.hoje = function () { return isoDia(new Date()); };
  /** "2026-11-29" mais n dias ("2026-10-30" com n = -30). */
  L.somarDias = function (iso, n) { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return ''; return isoDia(new Date(+m[1], +m[2] - 1, +m[3] + n, 12)); };
  const diaDe = function (s) { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null; };
  const dias = function (a, b) { const x = diaDe(a), y = diaDe(b); return x && y ? Math.round((y - x) / 86400000) : 0; };
  const vazio = function (v) { return v == null || v === '' || (Array.isArray(v) && !v.length); };
  const uid = function () { return U() && U().uid ? U().uid() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  const clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  const semAcento = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  const reais = function (v) { return Math.round(num(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  L.rotulo = function (lista, id) { const x = lista.find(function (o) { return o.id === id; }); return x ? x.t : (id || ''); };

  /* ------------------------------------------------------------ telefone, código do anúncio e link do WhatsApp */

  /** WhatsApp só com os dígitos e o 55 do Brasil ("(67) 99999-0000" → "5567999990000"); vazio se não parecer um número. */
  L.fone = function (s) {
    let d = String(s || '').replace(/\D/g, '').replace(/^0+/, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return d.length >= 12 && d.length <= 15 ? d : '';
  };
  /** "5567999990000" → "(67) 99999-0000" (de fora do Brasil: "+..."). */
  L.formatarFone = function (s) {
    const d = L.fone(s);
    if (!d) return String(s || '').trim();
    if (d.indexOf('55') === 0 && (d.length === 12 || d.length === 13)) {
      const r = d.slice(4);
      return '(' + d.slice(2, 4) + ') ' + r.slice(0, r.length - 4) + '-' + r.slice(-4);
    }
    return '+' + d;
  };
  /** Código do anúncio dentro da mensagem do cliente: "código KIT700", "cód. KIT700", "[KIT700]" ou "#KIT700". */
  L.codigoDe = function (texto) {
    const t = String(texto || '');
    const m = t.match(/c[óo]d(?:igo)?\.?\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9-]{1,19})/i) || t.match(/\[([A-Za-z0-9][A-Za-z0-9-]{1,19})\]/) || t.match(/#([A-Za-z][A-Za-z0-9-]{2,19})/);
    return m ? L.codigo(m[1]) : '';
  };
  /** Código de campanha limpo: letras e números maiúsculos e hífen, até 20 ("kit 700" → "KIT700"). */
  L.codigo = function (s) { return semAcento(s).toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9-]/g, '').slice(0, 20); };
  /** Link que abre a conversa no WhatsApp (com a mensagem, se houver). */
  L.linkWhatsApp = function (fone, texto) {
    const d = L.fone(fone);
    return d ? 'https://wa.me/' + d + (texto ? '?text=' + encodeURIComponent(texto) : '') : '';
  };
  /** Mensagem que o cliente manda ao tocar no anúncio: traz o código, para saber de onde ele veio. */
  L.mensagemCampanha = function (c) {
    if (c && String(c.mensagem || '').trim()) return String(c.mensagem).replace(/\{codigo\}/g, L.codigo(c.codigo));
    return 'Olá! Vi o anúncio' + (c && c.nome ? ' "' + String(c.nome).trim() + '"' : '') + ' (código ' + L.codigo(c && c.codigo) + ') e quero um orçamento de energia solar.';
  };
  /** Link do anúncio: o WhatsApp da empresa com a mensagem que traz o código. */
  L.linkCampanha = function (c, foneEmpresa) { return L.linkWhatsApp(foneEmpresa, L.mensagemCampanha(c)); };

  /* ------------------------------------------------------------ o lead */

  L.novo = function (d) {
    const agora = new Date().toISOString();
    return Object.assign({
      nome: '', whatsapp: '', fone: '', email: '', cidade: '', uf: '',
      conta: '', consumo: '', ligacao: '', telhado: '', interesse: '', obs: '',
      origem: '', campanha: '', canal: 'manual',
      etapa: 'novo', etapaEm: agora.slice(0, 10), motivoPerda: '', proximoContato: '', visitaEm: '', responsavel: null,
      clienteId: '', propostaId: '',
      estimativa: null, fotoContaId: '',
      // preenchido pelo robô: quem está atendendo, resumo da conversa, pedido de atendente e o aceite dos dados (LGPD)
      robo: null,
      historico: []
    }, d || {});
  };
  L.aberto = function (l) { return FINAIS.indexOf(l && l.etapa) < 0; };
  L.etapaIndice = function (id) { return L.ETAPAS.findIndex(function (e) { return e.id === id; }); };

  /** Anota no histórico (o mais novo no fim). */
  L.registrar = function (lead, tipo, texto, por, quando) {
    lead.historico = Array.isArray(lead.historico) ? lead.historico : [];
    lead.historico.push({ em: quando || new Date().toISOString(), tipo: tipo || 'nota', texto: String(texto || '').trim(), por: por || '' });
    return lead;
  };

  /** Muda a etapa (com o motivo, quando perdido); fechado não tem próximo contato. */
  L.mudarEtapa = function (lead, etapa, o) {
    o = o || {};
    if (L.etapaIndice(etapa) < 0 || lead.etapa === etapa) return lead;
    lead.etapa = etapa;
    lead.etapaEm = (o.quando || new Date().toISOString()).slice(0, 10);
    if (etapa === 'perdido') lead.motivoPerda = o.motivo || lead.motivoPerda || 'Outro'; else lead.motivoPerda = '';
    if (!L.aberto(lead)) { lead.proximoContato = ''; if (lead.robo) lead.robo.precisaHumano = false; }
    L.registrar(lead, 'etapa', 'Etapa: ' + L.rotulo(L.ETAPAS, etapa) + (etapa === 'perdido' ? ' (' + lead.motivoPerda + ')' : '') + (o.nota ? ' — ' + o.nota : ''), o.por, o.quando);
    return lead;
  };

  // campos que um novo contato completa num lead que já existe (sem apagar o que foi digitado)
  const COMPLETAR = ['nome', 'email', 'cidade', 'uf', 'conta', 'consumo', 'ligacao', 'telhado', 'interesse', 'origem', 'campanha', 'fotoContaId', 'visitaEm'];

  /**
   * Porta de entrada única (tela, planilha e robô). lista: os leads que já existem; dados: {nome, whatsapp, cidade, conta,
   * mensagem, origem, campanha, ...}; o: {canal, por, agora, campanhas}. O mesmo WhatsApp com um lead em aberto não duplica: os
   * campos vazios são completados e o contato entra no histórico. Devolve {lead, novo} (o lead é uma cópia para gravar).
   */
  L.receber = function (lista, dados, o) {
    o = o || {};
    dados = Object.assign({}, dados || {});
    const canal = o.canal || dados.canal || 'manual', agora = o.agora || new Date().toISOString();
    const fone = L.fone(dados.whatsapp || dados.fone || dados.telefone);
    const msg = String(dados.mensagem || '').trim();
    if (!dados.campanha && msg) dados.campanha = L.codigoDe(msg);
    if (dados.campanha) dados.campanha = L.codigo(dados.campanha);
    // a origem pela campanha (o canal em que o anúncio roda)
    if (!dados.origem && dados.campanha) {
      const c = (o.campanhas || []).find(function (x) { return L.codigo(x.codigo) === dados.campanha; });
      if (c && c.canal) dados.origem = c.canal;
    }
    if (!dados.origem && canal === 'robo') dados.origem = 'whatsapp';
    ['conta', 'consumo'].forEach(function (k) { if (!vazio(dados[k])) dados[k] = String(Math.round(num(dados[k]) * 100) / 100); });
    const via = canal !== 'manual' ? ' pelo ' + (L.CANAIS[canal] || canal) : '';
    const ex = fone ? (lista || []).find(function (x) { return x.fone === fone && L.aberto(x); }) : null;
    if (ex) {
      const lead = clone(ex);
      COMPLETAR.forEach(function (k) { if (vazio(lead[k]) && !vazio(dados[k])) lead[k] = dados[k]; });
      if (dados.estimativa) lead.estimativa = dados.estimativa;
      if (dados.robo) lead.robo = Object.assign({}, lead.robo || {}, dados.robo);
      L.registrar(lead, canal === 'robo' ? 'robo' : 'contato', 'Novo contato' + via + (dados.campanha && dados.campanha !== ex.campanha ? ' (anúncio ' + dados.campanha + ')' : '') + (msg ? ': "' + msg + '"' : ''), o.por, agora);
      return { lead: lead, novo: false };
    }
    const lead = L.novo({ etapaEm: agora.slice(0, 10) });
    Object.keys(dados).forEach(function (k) { if (k !== 'mensagem' && k !== 'telefone' && k !== 'historico' && k in lead && !vazio(dados[k])) lead[k] = dados[k]; });
    lead.fone = fone;
    lead.whatsapp = fone ? L.formatarFone(fone) : String(dados.whatsapp || dados.telefone || '').trim();
    lead.nome = String(lead.nome || '').trim() || (lead.whatsapp ? 'Contato ' + lead.whatsapp : 'Sem nome');
    lead.canal = canal;
    lead.id = dados.id || ('lead-' + uid());
    if (dados.criadoEm) lead.criadoEm = dados.criadoEm;
    L.registrar(lead, canal === 'robo' ? 'robo' : 'criado', 'Lead criado' + via + (lead.campanha ? ' (anúncio ' + lead.campanha + ')' : '') + (msg ? ': "' + msg + '"' : ''), o.por, agora);
    return { lead: lead, novo: true };
  };

  /** Formato do documento na nuvem (o mesmo do app): o robô grava em usuarios/{uid do dono}/leads/{lead.id}. */
  L.documentoNuvem = function (lead) {
    const l = Object.assign({}, lead);
    l.atualizadoEm = l.atualizadoEm || new Date().toISOString();
    if (!l.criadoEm) l.criadoEm = l.atualizadoEm;
    return { json: JSON.stringify(l), partes: 0, atualizadoEm: l.atualizadoEm, excluido: false };
  };

  /* ------------------------------------------------------------ o que fazer hoje e a ligação com as propostas */

  /**
   * Leads que pedem ação: o robô pediu atendente, retorno atrasado ou marcado para hoje, lead novo esperando resposta e lead
   * parado há 7 dias. Devolve [{lead, motivo, peso}] (peso 0 = mais urgente).
   */
  L.acompanhar = function (leads, dia) {
    dia = dia || L.hoje();
    return (leads || []).filter(L.aberto).map(function (l) {
      const criado = String(l.criadoEm || l.etapaEm || dia).slice(0, 10), mov = String(l.atualizadoEm || l.criadoEm || dia).slice(0, 10);
      let motivo = '', peso = 9, ordem = 9;
      if (l.robo && l.robo.precisaHumano) { motivo = '🤖 Pediu um atendente'; peso = 0; ordem = 0; }
      else if (l.proximoContato && l.proximoContato < dia) { const n = dias(l.proximoContato, dia); motivo = '⚠ Retorno atrasado ' + (n === 1 ? '1 dia' : n + ' dias'); peso = 0; ordem = 1; }
      else if (l.proximoContato === dia) { motivo = '📞 Retornar hoje'; peso = 1; ordem = 3; }
      else if (l.etapa === 'novo' && !l.proximoContato) {
        const n = dias(criado, dia);
        if (n >= 2) { motivo = '⚠ Novo, sem resposta há ' + n + ' dias'; peso = 0; ordem = 2; } else { motivo = '✨ Novo: responda logo'; peso = 1; ordem = 4; }
      } else if (!l.proximoContato && dias(mov, dia) >= 7) { motivo = '💤 Parado há ' + dias(mov, dia) + ' dias'; peso = 2; ordem = 5; }
      return { lead: l, motivo: motivo, peso: peso, ordem: ordem };
    }).filter(function (x) { return x.motivo; }).sort(function (a, b) { return (a.ordem - b.ordem) || String(a.lead.proximoContato || a.lead.criadoEm || '').localeCompare(String(b.lead.proximoContato || b.lead.criadoEm || '')); });
  };

  /** Liga a proposta gerada ao lead (e o lead passa a "Proposta", se estava antes). */
  L.ligarProposta = function (lead, p, por) {
    const nova = lead.propostaId !== p.id;
    lead.propostaId = p.id;
    if (p.clienteId) lead.clienteId = p.clienteId;
    if (nova) L.registrar(lead, 'proposta', 'Proposta ' + (p.numero || '') + ' criada', por);
    if (L.aberto(lead) && L.etapaIndice(lead.etapa) < L.etapaIndice('proposta')) L.mudarEtapa(lead, 'proposta', { por: por });
    return lead;
  };

  /** Acerta a etapa pelos status das propostas ligadas (aprovada → ganho; recusada → perdido). Devolve os leads alterados. */
  L.sincronizar = function (leads, propostas) {
    const porId = {};
    (propostas || []).forEach(function (p) { porId[p.id] = p; });
    const out = [];
    (leads || []).forEach(function (l0) {
      const p = l0.propostaId && porId[l0.propostaId];
      if (!p) return;
      const l = clone(l0);
      if (p.status === 'aprovada' && l.etapa !== 'ganho') L.mudarEtapa(l, 'ganho', { nota: 'proposta ' + (p.numero || '') + ' aprovada', por: 'sistema' });
      else if (p.status === 'recusada' && L.aberto(l)) L.mudarEtapa(l, 'perdido', { motivo: 'Proposta recusada', por: 'sistema' });
      else if ((p.status === 'enviada' || p.status === 'negociacao') && L.aberto(l) && L.etapaIndice(l.etapa) < L.etapaIndice('proposta')) L.mudarEtapa(l, 'proposta', { por: 'sistema' });
      else return;
      out.push(l);
    });
    return out;
  };

  /** Dados do cliente a partir do lead (para gerar a proposta). */
  L.paraCliente = function (lead) {
    return {
      nome: String(lead.nome || '').trim(), documento: '', telefone: lead.whatsapp || L.formatarFone(lead.fone), email: lead.email || '', cep: '', endereco: '', numero: '', bairro: '',
      cidade: lead.cidade || '', uf: lead.uf || '',
      observacoes: ['Lead ' + (L.rotulo(L.ORIGENS, lead.origem) || 'sem origem') + (lead.campanha ? ' · anúncio ' + lead.campanha : ''), lead.obs].filter(Boolean).join('\n')
    };
  };
  /** Cliente já cadastrado com o mesmo WhatsApp (ou o ligado ao lead). */
  L.clienteDoLead = function (lead, clientes) {
    if (lead.clienteId) { const c = (clientes || []).find(function (x) { return x.id === lead.clienteId; }); if (c) return c; }
    const f = lead.fone || L.fone(lead.whatsapp);
    return f ? (clientes || []).find(function (c) { return L.fone(c.telefone) === f; }) || null : null;
  };

  /* ------------------------------------------------------------ estimativa pela conta de luz (o mesmo cálculo da proposta) */

  /**
   * Pré-orçamento do lead: consumo (pela conta, descontada a iluminação pública, ou o informado), potência, módulos, geração,
   * economia por mês e o preço do menor kit do cadastro que cobre o consumo (pela fórmula da proposta). Só no navegador.
   */
  L.estimar = function (lead, ctx, kits) {
    const Cc = App.Calc, K = App.Kit;
    if (!Cc || !ctx) return null;
    const p = Cc.novaProposta(ctx);
    const cid = semAcento(lead.cidade).toLowerCase().trim();
    const loc = cid ? (ctx.localidades || []).find(function (l) { return semAcento(l.cidade).toLowerCase().trim() === cid && (!lead.uf || !l.uf || l.uf === lead.uf); }) : null;
    if (loc) { p.localidadeId = loc.id; if (loc.concessionariaId) p.concessionariaId = loc.concessionariaId; }
    if (lead.ligacao) p.ligacao = lead.ligacao;
    let consumo = num(lead.consumo), r;
    if (!(consumo > 0) && num(lead.conta) > 0) {
      const r0 = Cc.calcular(Object.assign({}, p, { consumoMedio: 300 }), ctx);
      if (r0.tarifa > 0) consumo = Math.max(r0.disponibilidade || 0, (num(lead.conta) - (r0.cosip || 0)) / r0.tarifa);
    }
    if (!(consumo > 0)) return null;
    p.consumoMedio = Math.round(consumo);
    r = Cc.calcular(p, ctx);
    const out = { consumo: Math.round(consumo), kwp: r.kwpNecessario || r.kwp, modulos: r.nModulos, geracao: Math.round(r.geracaoMensal || 0), economia: 0, preco: 0, kit: '', cidade: loc ? loc.cidade : '', em: L.hoje() };
    // o menor kit ativo do cadastro que cobre a potência necessária
    const eqs = ctx.equipamentos || [];
    const cand = (kits || []).filter(function (k) { return k.ativo !== false && K && K.potencia(k, eqs) > 0; })
      .map(function (k) { return { k: k, kwp: K.potencia(k, eqs) }; }).sort(function (a, b) { return a.kwp - b.kwp; });
    const kit = cand.find(function (x) { return x.kwp >= out.kwp * 0.97; });
    if (kit) {
      try {
        K.aplicar(p, kit.k, eqs);
        const rk = Cc.calcular(p, ctx);
        out.kwp = rk.kwp; out.modulos = rk.nModulos; out.geracao = Math.round(rk.geracaoMensal || 0);
        out.preco = rk.total > 0 ? Math.round(rk.total / 10) * 10 : 0;
        out.economia = rk.fin && rk.fin.economiaMes1 > 0 ? Math.round(rk.fin.economiaMes1) : 0;
        out.kit = kit.k.nome || ('Kit ' + (Math.round(kit.kwp * 100) / 100).toString().replace('.', ',') + ' kWp');
      } catch (e) { /* kit incompleto: fica a estimativa sem preço */ }
    }
    if (!out.economia && r.fin && r.fin.economiaMes1 > 0) out.economia = Math.round(r.fin.economiaMes1);
    out.kwp = Math.round(out.kwp * 100) / 100;
    return out;
  };

  /* ------------------------------------------------------------ planilha dos formulários do Facebook/Instagram */

  /** Texto do arquivo (UTF-16 da Meta, UTF-8 com ou sem BOM). */
  L.lerArquivo = function (buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b.subarray(3));
    return new TextDecoder('utf-8').decode(b);
  };
  function linhasCSV(texto) {
    const t = String(texto || '').replace(/^\uFEFF/, '');
    const primeira = t.split(/\r?\n/)[0] || '';
    const sep = ['\t', ';', ','].map(function (s) { return { s: s, n: primeira.split(s).length }; }).sort(function (a, b) { return b.n - a.n; })[0].s;
    const out = [];
    let lin = [], campo = '', aspas = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (aspas) {
        if (ch === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (ch === '"') aspas = false; else campo += ch;
      } else if (ch === '"') aspas = true;
      else if (ch === sep) { lin.push(campo); campo = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; lin.push(campo); out.push(lin); lin = []; campo = ''; }
      else campo += ch;
    }
    if (campo || lin.length) { lin.push(campo); out.push(lin); }
    return out.filter(function (l) { return l.some(function (c) { return String(c).trim(); }); });
  }
  const chave = function (s) { return semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); };
  const COLS = {
    nome: ['full_name', 'nome_completo', 'nome', 'name'], primeiro: ['first_name', 'primeiro_nome'], sobrenome: ['last_name', 'sobrenome'],
    fone: ['phone_number', 'phone', 'telefone', 'whatsapp', 'celular', 'numero_de_telefone', 'telefone_celular'],
    email: ['email', 'e_mail'], cidade: ['city', 'cidade'], uf: ['state', 'estado', 'uf'],
    anuncio: ['ad_name', 'nome_do_anuncio', 'anuncio'], campanha: ['campaign_name', 'nome_da_campanha', 'campanha'], plataforma: ['platform', 'plataforma'],
    criado: ['created_time', 'data_de_criacao', 'data', 'criado_em'],
    ignorar: ['id', 'ad_id', 'adset_id', 'adset_name', 'campaign_id', 'form_id', 'form_name', 'is_organic', 'lead_status', 'inbox_url']
  };
  /**
   * Planilha de leads (formulário de cadastro dos anúncios do Facebook/Instagram, ou outra com nome e telefone) → dados para
   * L.receber: nome, WhatsApp, e-mail, cidade, conta de luz (pergunta com "conta"), origem pela plataforma, campanha pelo nome
   * do anúncio e as outras perguntas na observação.
   */
  L.lerCSV = function (texto) {
    const ls = linhasCSV(texto);
    if (ls.length < 2) return [];
    const cab = ls[0].map(chave);
    const idx = function (lista) { for (let i = 0; i < lista.length; i++) { const j = cab.indexOf(lista[i]); if (j >= 0) return j; } return -1; };
    const ix = {};
    Object.keys(COLS).forEach(function (k) { ix[k] = idx(COLS[k]); });
    const usados = Object.keys(ix).map(function (k) { return ix[k]; }).concat(cab.map(function (c, i) { return COLS.ignorar.indexOf(c) >= 0 ? i : -1; }));
    const iConta = cab.findIndex(function (c) { return /conta/.test(c) && (/luz|energia|valor|media|gasto/.test(c)); });
    return ls.slice(1).map(function (l) {
      const v = function (i) { return i >= 0 ? String(l[i] == null ? '' : l[i]).trim() : ''; };
      const fone = v(ix.fone).replace(/^p:/i, '');
      const nome = v(ix.nome) || [v(ix.primeiro), v(ix.sobrenome)].filter(Boolean).join(' ');
      const pl = v(ix.plataforma).toLowerCase();
      const extras = [];
      cab.forEach(function (c, i) {
        if (usados.indexOf(i) >= 0 || i === iConta || !v(i)) return;
        extras.push(String(ls[0][i]).replace(/_/g, ' ').replace(/\?$/, '').trim() + ': ' + v(i).replace(/_/g, ' '));
      });
      const criado = v(ix.criado).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
      return {
        nome: nome, whatsapp: fone, email: v(ix.email), cidade: v(ix.cidade), uf: v(ix.uf).toUpperCase().slice(0, 2),
        conta: iConta >= 0 ? v(iConta) : '',
        origem: pl === 'ig' || /instagram/.test(pl) ? 'instagram' : (pl === 'fb' || /facebook/.test(pl) ? 'facebook' : ''),
        campanha: L.codigo(v(ix.anuncio) || v(ix.campanha)), obs: extras.join('\n'),
        criadoEm: /^\d{4}-\d{2}-\d{2}/.test(criado) ? new Date(criado).toISOString() : ''
      };
    }).filter(function (d) { return d.nome || d.whatsapp; });
  };

  /* ------------------------------------------------------------ campanhas e relatório */

  L.novaCampanha = function (d) {
    return Object.assign({ codigo: '', nome: '', canal: 'instagram', inicio: L.hoje(), fim: '', investido: '', mensagem: '', obs: '' }, d || {});
  };

  /**
   * Relatório do período ({ini, fim} em AAAA-MM-DD; sem eles, tudo): funil por etapa, por origem e por campanha (leads,
   * propostas, ganhos, conversão, valor vendido, investido, custo por lead, custo por venda e retorno), motivos de perda e o
   * tempo médio até fechar. O investido é o da campanha que roda no período (valor total informado).
   */
  L.relatorio = function (leads, campanhas, propostas, iv) {
    iv = iv || {};
    const dentro = function (d) { d = String(d || '').slice(0, 10); return (!iv.ini || d >= iv.ini) && (!iv.fim || d <= iv.fim); };
    const ls = (leads || []).filter(function (l) { return dentro(l.criadoEm || l.etapaEm); });
    const pId = {};
    (propostas || []).forEach(function (p) { pId[p.id] = p; });
    const vendido = function (l) { const p = l.propostaId && pId[l.propostaId]; return l.etapa === 'ganho' && p ? num(p.resumo && p.resumo.total) : 0; };
    const camps = (campanhas || []).filter(function (c) { return (!iv.fim || !c.inicio || c.inicio <= iv.fim) && (!iv.ini || !c.fim || c.fim >= iv.ini); });
    const linha = function (rot, grupo, investido) {
      const n = grupo.length, ganhos = grupo.filter(function (l) { return l.etapa === 'ganho'; });
      const props = grupo.filter(function (l) { return l.propostaId || L.etapaIndice(l.etapa) >= L.etapaIndice('proposta') && l.etapa !== 'perdido'; }).length;
      const v = ganhos.reduce(function (s, l) { return s + vendido(l); }, 0);
      return {
        rotulo: rot, leads: n, propostas: props, ganhos: ganhos.length, perdidos: grupo.filter(function (l) { return l.etapa === 'perdido'; }).length,
        conversao: n ? ganhos.length / n : 0, vendido: v, investido: investido || 0,
        custoLead: investido && n ? investido / n : 0, custoVenda: investido && ganhos.length ? investido / ganhos.length : 0, retorno: investido ? v / investido : 0
      };
    };
    const porOrigem = L.ORIGENS.concat([{ id: '', t: 'Sem origem' }]).map(function (o) {
      const g = ls.filter(function (l) { return (l.origem || '') === o.id; });
      const inv = camps.filter(function (c) { return (c.canal || '') === o.id; }).reduce(function (s, c) { return s + num(c.investido); }, 0);
      return g.length || inv ? Object.assign(linha(o.t, g, inv), { id: o.id }) : null;
    }).filter(Boolean).sort(function (a, b) { return b.leads - a.leads; });
    const codigos = {};
    camps.forEach(function (c) { codigos[L.codigo(c.codigo)] = c; });
    ls.forEach(function (l) { if (l.campanha && !codigos[l.campanha]) codigos[l.campanha] = { codigo: l.campanha, nome: '', investido: 0 }; });
    const porCampanha = Object.keys(codigos).map(function (cod) {
      const c = codigos[cod];
      return Object.assign(linha(cod + (c.nome ? ' — ' + c.nome : ''), ls.filter(function (l) { return l.campanha === cod; }), num(c.investido)), { codigo: cod });
    }).sort(function (a, b) { return (b.ganhos - a.ganhos) || (b.leads - a.leads); });
    const funil = L.ETAPAS.map(function (e) { return { id: e.id, t: e.t, n: ls.filter(function (l) { return l.etapa === e.id; }).length }; });
    const motivos = {};
    ls.filter(function (l) { return l.etapa === 'perdido'; }).forEach(function (l) { const m = l.motivoPerda || 'Outro'; motivos[m] = (motivos[m] || 0) + 1; });
    const ganhos = ls.filter(function (l) { return l.etapa === 'ganho' && l.etapaEm; });
    const tempo = ganhos.length ? ganhos.reduce(function (s, l) { return s + Math.max(0, dias(String(l.criadoEm || l.etapaEm).slice(0, 10), l.etapaEm)); }, 0) / ganhos.length : null;
    const invTotal = camps.reduce(function (s, c) { return s + num(c.investido); }, 0);
    return {
      total: linha('Total', ls, invTotal), funil: funil, porOrigem: porOrigem, porCampanha: porCampanha,
      motivos: Object.keys(motivos).map(function (k) { return { motivo: k, n: motivos[k] }; }).sort(function (a, b) { return b.n - a.n; }), diasAteFechar: tempo
    };
  };

  /* ------------------------------------------------------------ mensagens prontas */

  /** Variáveis das mensagens do lead: {cliente} (primeiro nome), {empresa}, {vendedor}, {conta}, {kwp}, {economia}, {preco}, {visita}. */
  L.variaveis = function (lead, x) {
    const e = lead.estimativa || {};
    const vis = String(lead.visitaEm || '');
    const m = vis.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    return Object.assign({
      cliente: String(lead.nome || '').trim().split(/\s+/)[0] || '',
      conta: num(lead.conta) > 0 ? reais(lead.conta) : '', kwp: e.kwp ? String(e.kwp).replace('.', ',') : '',
      economia: e.economia ? reais(e.economia) : '', preco: e.preco ? reais(e.preco) : '',
      visita: m ? m[3] + '/' + m[2] + (m[4] ? ' às ' + m[4] + 'h' + (m[5] !== '00' ? m[5] : '') : '') : ''
    }, x || {});
  };

  App.Leads = L;
})(typeof window !== 'undefined' ? window : globalThis);
