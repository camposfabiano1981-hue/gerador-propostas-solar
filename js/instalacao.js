/*
 * Gestão das instalações (obras): cada proposta aprovada vira uma instalação com as etapas do cronograma de execução
 * (Configurações › Textos padrão › Passo a passo), datas previstas e realizadas, checklist, dados da obra e histórico.
 * O histórico registra cada mudança de etapa — base para avisar o cliente a cada avanço.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;

  const SITUACOES = [{ id: 'ativa', label: 'Ativa' }, { id: 'pausada', label: 'Pausada' }, { id: 'cancelada', label: 'Cancelada' }];
  const STATUS_ETAPA = [{ id: 'pendente', label: 'A fazer' }, { id: 'andamento', label: 'Em andamento' }, { id: 'concluida', label: 'Concluída' }];
  // situação exibida (calculada pelas etapas, salvo obra pausada ou cancelada)
  const STATUS = [
    { id: 'iniciar', label: 'A iniciar', cor: 'cinza' }, { id: 'andamento', label: 'Em andamento', cor: 'azul' },
    { id: 'concluida', label: 'Concluída', cor: 'ok' }, { id: 'pausada', label: 'Pausada', cor: 'ambar' }, { id: 'cancelada', label: 'Cancelada', cor: 'erro' }
  ];

  // checklist da instalação em três grupos (itens padrão em Configurações › Textos padrão)
  const GRUPOS = [
    { id: 'estrutura', titulo: 'Estrutura de fixação e módulos', chave: 'checklistEstrutura' },
    { id: 'stringbox', titulo: 'String box', chave: 'checklistStringBox' },
    { id: 'inversor', titulo: 'Inversor', chave: 'checklistInversor' }
  ];

  function agora() { return new Date().toISOString(); }

  /** Checklist padrão; com microinversores a string box (CC) começa marcada como "não se aplica". */
  function checklistPadrao(textos, micro) {
    return GRUPOS.map(function (g) {
      return { id: g.id, titulo: g.titulo, naoSeAplica: g.id === 'stringbox' && !!micro,
        itens: ((textos && textos[g.chave]) || []).filter(Boolean).map(function (t) { return { texto: t, ok: false, obs: '' }; }) };
    });
  }

  /**
   * Módulo e inversor efetivamente instalados: equipamento do cadastro (equipamentoId) ou marca e modelo digitados,
   * nº de série e as fotos das etiquetas (ids em App.Fotos).
   */
  function placasVazias() {
    return {
      modulo: { equipamentoId: '', marca: '', modelo: '', potencia: '', quantidade: '', serie: '', fotos: [], legendas: {} },
      inversor: { equipamentoId: '', marca: '', modelo: '', potencia: '', quantidade: '', serie: '', fotos: [], legendas: {} },
      inversoresExtras: [] // obra com mais de um inversor: "Inversor 2", "Inversor 3"…
    };
  }

  /** Inversor adicional (obra com mais de um inversor, inclusive de modelos diferentes): mesmos campos e fotos do inversor. */
  function novoInversor() { return Object.assign(placasVazias().inversor, { quantidade: 1 }); }
  /** Garante a lista de inversores adicionais (instalações gravadas antes dela ou ainda não salvas). */
  function extrasDe(inst) {
    inst.placas = inst.placas || placasVazias();
    if (!Array.isArray(inst.placas.inversoresExtras)) inst.placas.inversoresExtras = [];
    return inst.placas.inversoresExtras;
  }

  /**
   * Placas na ordem de exibição: módulos, inversor e os inversores adicionais ("Inversor 2", "Inversor 3"…).
   * [{chave, tipo, rotulo, placa, un}] — chave única (fotos do relatório), tipo do cadastro ('modulo' | 'inversor').
   */
  function listaPlacas(inst) {
    const pl = (inst && inst.placas) || {};
    const extras = Array.isArray(pl.inversoresExtras) ? pl.inversoresExtras.filter(Boolean) : [];
    const lista = [{ chave: 'modulo', tipo: 'modulo', rotulo: 'Módulos', placa: pl.modulo, un: 'Wp' },
      { chave: 'inversor', tipo: 'inversor', rotulo: extras.length ? 'Inversor 1' : 'Inversor', placa: pl.inversor, un: 'kW' }]
      .concat(extras.map(function (x, i) { return { chave: 'inversor' + (i + 2), tipo: 'inversor', rotulo: 'Inversor ' + (i + 2), placa: x, un: 'kW' }; }));
    return lista.filter(function (x) { return x.placa; });
  }

  /** Inversores instalados com marca ou modelo (o principal e os adicionais). */
  function inversoresInstalados(inst) {
    return listaPlacas(inst).filter(function (x) { return x.tipo === 'inversor' && (x.placa.marca || x.placa.modelo); }).map(function (x) { return x.placa; });
  }

  // tipos do cadastro de equipamentos aceitos em cada placa
  const TIPOS_PLACA = { modulo: ['modulo'], inversor: ['inversor', 'micro', 'hibrido'] };

  /** Equipamentos do cadastro para a placa (ativos primeiro, depois por fabricante e modelo). */
  function opcoesCadastro(equipamentos, qual) {
    const tipos = TIPOS_PLACA[qual] || [];
    return (equipamentos || []).filter(function (e) { return tipos.indexOf(e.tipo) >= 0; }).slice().sort(function (a, b) {
      return ((a.ativo === false) - (b.ativo === false)) || [a.fabricante, a.modelo].join(' ').localeCompare([b.fabricante, b.modelo].join(' '), 'pt-BR');
    });
  }

  /** Preenche a placa com um equipamento do cadastro (marca, modelo e potência); sem equipamento, passa a ser digitada. */
  function placaDoCadastro(placa, e) {
    placa.equipamentoId = e ? e.id : '';
    if (e) { placa.marca = e.fabricante || ''; placa.modelo = e.modelo || ''; placa.potencia = e.potencia || ''; }
    return placa;
  }

  function norm(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  /** Liga a placa digitada ao equipamento do cadastro com a mesma marca e modelo (quando houver). */
  function vincularCadastro(placa, equipamentos, qual) {
    if (placa.equipamentoId || !placa.modelo) return placa;
    const e = opcoesCadastro(equipamentos, qual).find(function (x) { return norm(x.modelo) === norm(placa.modelo) && (!placa.marca || norm(x.fabricante) === norm(placa.marca)); });
    if (e) placa.equipamentoId = e.id;
    return placa;
  }

  /** Marca, modelo, potência e quantidade do módulo e do inversor da proposta (mantém nº de série e fotos). Devolve false sem equipamentos. */
  function placasDaProposta(inst, p, ctx) {
    let r = null;
    try { r = App.Calc.calcular(U.clone(p), ctx); } catch (e) { r = null; }
    if (!r || !r.incluiFV) return false;
    const pv = placasVazias();
    inst.placas = inst.placas || pv;
    inst.placas.modulo = Object.assign(pv.modulo, inst.placas.modulo || {});
    inst.placas.inversor = Object.assign(pv.inversor, inst.placas.inversor || {});
    let ok = false;
    if (r.modulo) { placaDoCadastro(inst.placas.modulo, r.modulo); inst.placas.modulo.quantidade = r.nModulos || ''; ok = true; }
    if (r.inversor) { placaDoCadastro(inst.placas.inversor, r.inversor); inst.placas.inversor.quantidade = r.nInversores || ''; ok = true; }
    return ok;
  }

  function progressoChecklist(inst) {
    let feitos = 0, total = 0;
    (inst.checklistInstalacao || []).forEach(function (g) {
      if (g.naoSeAplica) return;
      (g.itens || []).forEach(function (it) { total++; if (it.ok) feitos++; });
    });
    return { feitos: feitos, total: total };
  }

  /** Marca um item; quando o grupo fica completo, registra no histórico. */
  function marcarItem(inst, grupo, item, ok) {
    item.ok = !!ok;
    if (ok && (grupo.itens || []).length && grupo.itens.every(function (x) { return x.ok; })) registrar(inst, 'Checklist "' + grupo.titulo + '" concluído.', 'etapa');
    return inst;
  }

  /** Prazo do cronograma em dias ("5 dias úteis", "15–30 dias úteis", "1 dia"): o maior número; null quando não há número ("Após aprovação"). */
  function prazoDias(texto) {
    const m = String(texto || '').match(/(\d+)\s*(?:[–—-]\s*(\d+))?\s*dias?(\s*[úu]teis)?/i);
    return m ? { dias: parseInt(m[2] || m[1], 10), uteis: !!m[3] } : null;
  }

  /** Soma dias corridos ou úteis (segunda a sexta) a uma data ISO. */
  function somarDias(iso, n, uteis) {
    const d = new Date(String(iso || U.todayISO()) + 'T12:00:00');
    if (!uteis) d.setDate(d.getDate() + n);
    else {
      let k = 0;
      while (k < n) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) k++; }
    }
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /**
   * Datas previstas em sequência: cada etapa termina após o seu prazo, contado do fim da anterior (ou do início previsto).
   * Etapas concluídas mantêm a previsão e passam a contar a partir da data em que foram concluídas.
   */
  function preverDatas(inst) {
    let ref = inst.inicioPrevisto || U.todayISO();
    (inst.etapas || []).forEach(function (e) {
      if (e.status === 'concluida' && e.concluidoEm) { ref = e.concluidoEm; return; }
      const p = prazoDias(e.prazo);
      e.previsto = p ? somarDias(ref, p.dias, p.uteis) : ref;
      ref = e.previsto;
    });
    return inst;
  }

  function novaEtapa(titulo, prazo) {
    return { id: 'et-' + U.uid(), titulo: titulo || '', prazo: prazo || '', status: 'pendente', previsto: '', iniciadoEm: '', concluidoEm: '', obs: '', checklist: [] };
  }

  /** Etapas do cronograma de execução (Textos padrão), com os marcadores substituídos. */
  function etapasPadrao(textos, vars, offgrid) {
    const sub = App.Documento ? App.Documento.nos.substituir : function (x) { return x; };
    // off-grid: sem as etapas da rede (homologação, troca do medidor)
    return ((textos && textos.cronograma) || []).filter(function (c) { return c && (c.etapa || c.prazo) && !(offgrid && /homolog|medidor|concession/i.test(c.etapa + ' ' + c.prazo)); })
      .map(function (c) { return novaEtapa(sub(c.etapa || '', vars), sub(c.prazo || '', vars)); });
  }

  function varsTexto(ctx, conc, clienteNome) {
    const emp = ctx.empresa || {};
    return { empresa: emp.razao || '', empresaCurta: emp.nomeCurto || emp.razao || '', concessionaria: conc || 'concessionária', cliente: clienteNome || '', registroTipo: emp.registroTipo || '' };
  }

  /** Instalação em branco (sem proposta de origem). */
  function nova(ctx) {
    const emp = ctx.empresa || {};
    const inst = {
      titulo: '', propostaId: '', propostaNumero: '', clienteId: '', clienteNome: '', telefone: '', email: '', documento: '', endereco: '', cep: '', cidade: '', uf: emp.uf || '',
      tipoSistema: 'ongrid', kwp: 0, kwh: 0, valor: 0, equipamentos: { modulos: '', inversor: '', armazenamento: '', estrutura: '' },
      geracaoMes: 0, economiaMes: 0, reducaoPct: 0, segmento: 'residencial', classe: '', ligacaoUC: '', tensao: '', consumoMes: 0, monitoramento: '', vendedor: '',
      origemProposta: null, // valores que vieram da proposta (campos travados; só o administrador edita)
      situacao: 'ativa', responsavel: emp.responsavel || '', equipe: '', inicioPrevisto: U.todayISO(),
      uc: '', art: '', protocolo: '', medidor: '', ligacao: '', fotosLink: '', observacoes: '', projetoId: '', concessionaria: '',
      placas: placasVazias(), checklistInstalacao: checklistPadrao(ctx.textos, false), materiais: [], comprasLancadas: [],
      assinaturas: { cliente: { fotoId: '', nome: '', em: '' }, tecnico: { fotoId: '', nome: '', em: '' } },
      etapas: etapasPadrao(ctx.textos, varsTexto(ctx, '', '')), historico: []
    };
    return preverDatas(inst);
  }

  /** Classe da unidade consumidora para a ficha: "Residencial B1", "Comercial B3 — tarifa branca", "Grupo A — A4 — modalidade verde". */
  function classeUC(p, r) {
    if (p.tipoSistema === 'offgrid') return '';
    if (!r) return p.classe || '';
    if (r.grupo === 'A') return ['Grupo A', r.subgrupo, 'modalidade ' + String(r.modalidade.curto || '').toLowerCase()].join(' — ');
    return r.classe + (r.modalidade && r.modalidade.id === 'branca' ? ' — tarifa branca' : '');
  }

  /** Instalação a partir de uma proposta: cliente, endereço, sistema, equipamentos e as etapas com o nome da concessionária. */
  function deProposta(p, ctx) {
    const C = App.Calc;
    let r = null;
    try { r = C.calcular(U.clone(p), ctx); } catch (e) { r = null; }
    const cli = (ctx.clientes || []).find(function (x) { return x.id === p.clienteId; }) || null;
    const conc = r && r.concessionaria ? r.concessionaria.nome : (((ctx.concessionarias || []).find(function (x) { return x.id === p.concessionariaId; }) || {}).nome || '');
    const rs = p.resumo || {};
    const inst = nova(ctx);
    const nomeCli = (cli && cli.nome) || p.clienteNome || '';
    const kwp = r && r.incluiFV ? r.kwp : U.numOr(rs.kwp, 0);
    const kwh = r && r.armazenamentoAtivo && r.hibrido ? U.numOr(r.hibrido.capInstalada, 0) : U.numOr(rs.kwh, 0);
    const tipo = { hibrido: 'Híbrido', offgrid: 'Off-Grid', bess: 'BESS' }[p.tipoSistema] || 'On-Grid';
    Object.assign(inst, {
      propostaId: p.id || '', propostaNumero: p.numero || '', clienteId: p.clienteId || '', clienteNome: nomeCli, telefone: (cli && cli.telefone) || '', concessionaria: conc,
      email: (cli && cli.email) || '', documento: (cli && cli.documento) || '', cep: (!p.enderecoInstalacao && cli && cli.cep) || '',
      classe: classeUC(p, r), ligacaoUC: p.tipoSistema === 'offgrid' ? '' : ((r && r.ligacao) || p.ligacao || ''), tensao: p.tensao || '',
      vendedor: (p.vendedor && (p.vendedor.nome || p.vendedor.email)) || '',
      endereco: p.enderecoInstalacao || (cli ? [cli.endereco, cli.numero, cli.bairro].filter(Boolean).join(', ') : ''),
      cidade: (r && r.cidade) || rs.cidade || (cli && cli.cidade) || '', uf: (r && r.uf) || (cli && cli.uf) || inst.uf,
      tipoSistema: p.tipoSistema || 'ongrid', kwp: kwp, kwh: kwh, valor: r ? r.total : U.numOr(rs.total, 0),
      titulo: [nomeCli, [kwp > 0 ? U.kwp(kwp) + ' kWp' : '', kwh > 0 ? U.fmtSmart(kwh, 2) + ' kWh' : ''].filter(Boolean).join(' + '), tipo].filter(Boolean).join(' — '),
      etapas: etapasPadrao(ctx.textos, varsTexto(ctx, conc, nomeCli), p.tipoSistema === 'offgrid'),
      // materiais CA previstos na proposta; o consumo real é lançado na obra
      materiais: App.Materiais ? App.Materiais.daProposta(p) : []
    });
    if (r) {
      const nome = function (e) { return e ? [e.fabricante, e.modelo].filter(Boolean).join(' ') : ''; };
      inst.equipamentos = {
        modulos: r.incluiFV && r.modulo ? r.nModulos + ' × ' + nome(r.modulo) + ' (' + U.fmtSmart(r.modulo.potencia, 0) + ' Wp)' : '',
        inversor: r.incluiFV && r.inversor ? (r.nInversores > 1 ? r.nInversores + ' × ' : '') + nome(r.inversor) : '',
        armazenamento: r.armazenamentoAtivo && r.hibrido && r.hibrido.bateria ? nome(r.hibrido.bateria) + ' — ' + U.fmtSmart(r.hibrido.capInstalada, 2) + ' kWh' : '',
        estrutura: [p.telhado, r.estruturaTexto].filter(Boolean).join(' — ')
      };
      inst.placas = placasVazias();
      if (r.incluiFV && r.modulo) { placaDoCadastro(inst.placas.modulo, r.modulo); inst.placas.modulo.quantidade = r.nModulos || ''; }
      if (r.incluiFV && r.inversor) { placaDoCadastro(inst.placas.inversor, r.inversor); inst.placas.inversor.quantidade = r.nInversores || ''; }
      inst.checklistInstalacao = checklistPadrao(ctx.textos, r.micro);
      // mesmo ano de referência da proposta (com o ECR incluído a partir do 2º ano, o 1º ano com o encargo)
      const aRef = r.fin && App.Calc.anoReferencia(r.fin);
      inst.geracaoMes = r.incluiFV ? U.round(r.geracaoMensal, 0) : 0;
      inst.economiaMes = aRef ? U.round(aRef.economiaMes, 2) : 0;
      inst.reducaoPct = aRef && aRef.contaSem > 0 ? U.round(App.Calc.reducaoConta(aRef) * 100, 0) : 0;
      inst.consumoMes = U.round(U.numOr(r.consumoMedio, 0), 0);
      inst.monitoramento = r.incluiFV ? (r.monitoramento || '') : '';
      inst.segmento = r.grupo === 'A' ? 'industrial' : (String(r.classe || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(' ')[0].replace('poder', 'publico') || 'residencial');
      if (!App.DEFAULTS.SEGMENTOS.some(function (s) { return s.id === inst.segmento; })) inst.segmento = 'residencial';
    }
    preverDatas(inst);
    marcarOrigem(inst, p);
    registrar(inst, 'Instalação criada' + (p.numero ? ' a partir da proposta ' + p.numero : '') + '.', 'sistema');
    return inst;
  }

  /* ------------------------------------------------------------ dados vindos da proposta (travados; o administrador edita) */

  /**
   * Campos da instalação preenchidos pela proposta de origem (cliente, endereço, unidade consumidora, sistema e o módulo e o
   * inversor da proposta). Na tela ficam travados com o selo "da proposta"; só o administrador destrava e edita, e a edição
   * fica no histórico. k é o caminho no registro; valores: só para quem vê valores (o técnico não vê).
   */
  const CAMPOS_PROPOSTA = [
    { k: 'titulo', label: 'Nome da obra' }, { k: 'clienteId', label: 'Cliente' }, { k: 'telefone', label: 'Telefone' }, { k: 'email', label: 'E-mail' },
    { k: 'documento', label: 'CPF / CNPJ' }, { k: 'endereco', label: 'Endereço da instalação' }, { k: 'cep', label: 'CEP' }, { k: 'cidade', label: 'Cidade' },
    { k: 'uf', label: 'UF' }, { k: 'vendedor', label: 'Vendedor' }, { k: 'concessionaria', label: 'Concessionária' }, { k: 'classe', label: 'Classe / grupo tarifário' },
    { k: 'ligacaoUC', label: 'Ligação da UC' }, { k: 'tensao', label: 'Tensão' }, { k: 'tipoSistema', label: 'Tipo de sistema' }, { k: 'segmento', label: 'Segmento' },
    { k: 'kwp', label: 'Potência FV' }, { k: 'kwh', label: 'Armazenamento' }, { k: 'valor', label: 'Valor da obra', valores: true },
    { k: 'consumoMes', label: 'Consumo médio' }, { k: 'geracaoMes', label: 'Geração média' }, { k: 'economiaMes', label: 'Economia no mês', valores: true },
    { k: 'reducaoPct', label: 'Redução da conta' }, { k: 'monitoramento', label: 'Monitoramento' },
    { k: 'equipamentos.armazenamento', label: 'Baterias / BESS' }, { k: 'equipamentos.estrutura', label: 'Estrutura / telhado' },
    { k: 'placas.modulo.equipamentoId', label: 'Módulo (cadastro)' }, { k: 'placas.modulo.marca', label: 'Marca do módulo' }, { k: 'placas.modulo.modelo', label: 'Modelo do módulo' },
    { k: 'placas.modulo.potencia', label: 'Potência do módulo' }, { k: 'placas.modulo.quantidade', label: 'Quantidade de módulos' },
    { k: 'placas.inversor.equipamentoId', label: 'Inversor (cadastro)' }, { k: 'placas.inversor.marca', label: 'Marca do inversor' }, { k: 'placas.inversor.modelo', label: 'Modelo do inversor' },
    { k: 'placas.inversor.potencia', label: 'Potência do inversor' }, { k: 'placas.inversor.quantidade', label: 'Quantidade de inversores' }
  ];
  const CHAVES_PROPOSTA = CAMPOS_PROPOSTA.map(function (c) { return c.k; });

  function ehCampoProposta(k) { return CHAVES_PROPOSTA.indexOf(k) >= 0; }

  const vazioProposta = function (v) { return v == null || String(v).trim() === '' || (typeof v === 'number' && v === 0); };

  /** O campo veio preenchido da proposta de origem (fica travado; sem valor na proposta, qualquer perfil preenche). */
  function vindoDaProposta(inst, k) {
    const o = inst && inst.origemProposta;
    return !!(o && o.valores && k in o.valores && ehCampoProposta(k) && !vazioProposta(o.valores[k]));
  }

  // mesmo valor para a comparação: números pelo valor (6 = "6,0"), textos sem espaços nas pontas; vazio, nulo e 0 numérico não
  // se distinguem nos campos numéricos
  function mesmoValor(a, b) {
    const sa = String(a == null ? '' : a).trim(), sb = String(b == null ? '' : b).trim();
    if (sa === sb) return true;
    const na = sa === '' ? 0 : U.num(sa), nb = sb === '' ? 0 : U.num(sb);
    if (isFinite(na) && isFinite(nb) && (sa !== '' || nb === 0) && (sb !== '' || na === 0)) return Math.abs(na - nb) < 1e-9;
    return false;
  }

  /** Guarda os valores da proposta de origem (base do "da proposta", das edições do administrador e do ↺ restaurar). */
  function marcarOrigem(inst, p, valores) {
    const v = {};
    CHAVES_PROPOSTA.forEach(function (k) { const x = U.get(valores || inst, k); v[k] = x == null ? '' : U.clone(x); });
    inst.origemProposta = { propostaId: (p && p.id) || inst.propostaId || '', numero: (p && p.numero) || inst.propostaNumero || '', em: agora(), valores: v };
    return inst;
  }

  /** Campos da proposta com valor diferente do que veio dela (editados pelo administrador): [{k, label, proposta, atual}]. */
  function camposEditados(inst) {
    const o = inst && inst.origemProposta;
    if (!o || !o.valores) return [];
    return CAMPOS_PROPOSTA.filter(function (c) { return vindoDaProposta(inst, c.k) && !mesmoValor(U.get(inst, c.k), o.valores[c.k]); })
      .map(function (c) { return { k: c.k, label: c.label, valores: !!c.valores, proposta: o.valores[c.k], atual: U.get(inst, c.k) }; });
  }

  /** Volta o campo ao valor da proposta. */
  function restaurarCampo(inst, k) {
    const o = inst && inst.origemProposta;
    if (!o || !o.valores || !(k in o.valores)) return false;
    U.set(inst, k, U.clone(o.valores[k]));
    return true;
  }

  /** Campos vindos da proposta que mudaram entre duas versões do registro (para o histórico): rótulos, sem os valores. */
  function mudancasProposta(antes, depois) {
    return CAMPOS_PROPOSTA.filter(function (c) {
      return (vindoDaProposta(depois, c.k) || vindoDaProposta(antes, c.k)) && !mesmoValor(U.get(antes, c.k), U.get(depois, c.k));
    }).map(function (c) { return c.label; });
  }

  /**
   * Instalação gravada antes destes campos (ou aberta sem a marcação da origem): completa os campos vazios pela proposta de
   * origem, sem trocar o que já foi preenchido, e guarda os valores da proposta. Devolve os rótulos dos campos completados.
   */
  function completarDaProposta(inst, p, ctx) {
    if (!p) return [];
    const ref = deProposta(p, ctx);
    const vazio = vazioProposta;
    const feitos = [];
    // placa escolhida à mão com outro equipamento: não recebe a marca, a potência nem a quantidade do equipamento da proposta
    const livre = {};
    ['modulo', 'inversor'].forEach(function (q) {
      const pl = inst.placas && inst.placas[q], rp = (ref.placas && ref.placas[q]) || {};
      livre[q] = !pl || (!pl.modelo && !pl.equipamentoId) || (!!pl.equipamentoId && pl.equipamentoId === rp.equipamentoId) || (!!pl.modelo && mesmoValor(pl.modelo, rp.modelo));
    });
    CAMPOS_PROPOSTA.forEach(function (c) {
      const atual = U.get(inst, c.k), novo = U.get(ref, c.k);
      const m = /^placas\.(modulo|inversor)\./.exec(c.k);
      if (m && !livre[m[1]]) return;
      if (vazio(atual) && !vazio(novo)) { U.set(inst, c.k, U.clone(novo)); feitos.push(c.label); }
    });
    if (vazio(inst.clienteNome) && ref.clienteNome) inst.clienteNome = ref.clienteNome;
    marcarOrigem(inst, p, ref);
    return feitos;
  }

  /** Registra um evento no histórico (mais recente primeiro). tipo: 'etapa', 'nota' ou 'sistema'. */
  function registrar(inst, texto, tipo, etapaId) {
    inst.historico = inst.historico || [];
    inst.historico.unshift({ data: agora(), tipo: tipo || 'nota', texto: texto, etapaId: etapaId || '' });
    return inst;
  }

  /** Muda a situação de uma etapa: datas de início/conclusão automáticas e registro no histórico. */
  function mudarEtapa(inst, etapa, novo, hoje) {
    const dia = hoje || U.todayISO();
    if (!etapa || etapa.status === novo) return inst;
    const antes = etapa.status;
    etapa.status = novo;
    if (novo === 'andamento' && !etapa.iniciadoEm) etapa.iniciadoEm = dia;
    if (novo === 'concluida') { if (!etapa.iniciadoEm) etapa.iniciadoEm = dia; etapa.concluidoEm = dia; }
    if (novo !== 'concluida') etapa.concluidoEm = '';
    if (novo === 'pendente') etapa.iniciadoEm = '';
    const n = (inst.etapas || []).indexOf(etapa) + 1;
    const rot = 'Etapa ' + n + ' — ' + etapa.titulo;
    registrar(inst, novo === 'concluida' ? rot + ': concluída.' : (novo === 'andamento' ? rot + (antes === 'concluida' ? ': reaberta.' : ': iniciada.') : rot + ': voltou para "a fazer".'), 'etapa', etapa.id);
    preverDatas(inst);
    return inst;
  }

  function progresso(inst) {
    const et = inst.etapas || [];
    const feitas = et.filter(function (e) { return e.status === 'concluida'; }).length;
    return { feitas: feitas, total: et.length, pct: et.length ? feitas / et.length : 0 };
  }

  /** Etapa em que a obra está: a primeira em andamento ou, sem nenhuma, a primeira a fazer. */
  function etapaAtual(inst) {
    const et = inst.etapas || [];
    return et.find(function (e) { return e.status === 'andamento'; }) || et.find(function (e) { return e.status !== 'concluida'; }) || null;
  }

  /** Situação da obra: concluída só pelo botão "Concluir instalação" (com todas as etapas feitas, fica pronta para concluir). */
  function status(inst) {
    if (inst.situacao === 'cancelada') return 'cancelada';
    if (inst.situacao === 'pausada') return 'pausada';
    if (inst.conclusao && inst.conclusao.data) return 'concluida';
    const pr = progresso(inst);
    if (pr.feitas || (inst.etapas || []).some(function (e) { return e.status === 'andamento'; })) return 'andamento';
    return 'iniciar';
  }

  /** Todas as etapas concluídas e a obra ainda não concluída pelo botão. */
  function prontaParaConcluir(inst) {
    const pr = progresso(inst);
    return status(inst) === 'andamento' && pr.total > 0 && pr.feitas === pr.total;
  }

  /** Etapa de projeto elétrico (+ ART): a primeira com "projeto" no título. */
  function ehEtapaProjeto(inst, e) {
    const p = (inst.etapas || []).find(function (x) { return /projeto/i.test(x.titulo || ''); });
    return !!e && p === e;
  }

  /** Concessionária da obra: a gravada na instalação ou a da proposta de origem. */
  function concessionariaDe(inst, ctx) {
    if (inst.concessionaria) return inst.concessionaria;
    const p = inst.propostaId && App.Store ? App.Store.get('propostas', inst.propostaId) : null;
    const c = p && ((ctx && ctx.concessionarias) || (App.Store ? App.Store.list('concessionarias') : [])).find(function (x) { return x.id === p.concessionariaId; });
    return c ? c.nome : '';
  }

  /**
   * Conclui a obra de uma vez: as etapas que faltam ficam concluídas na data informada (obra pausada volta a ativa). Guarda como
   * estavam as etapas, para desfazer. Devolve quantas etapas foram concluídas agora.
   */
  function concluir(inst, data, por) {
    const dia = data || U.todayISO();
    if (!Array.isArray(inst.etapas)) inst.etapas = [];
    if (!inst.etapas.length) inst.etapas.push(novaEtapa('Instalação', ''));
    const antes = inst.etapas.map(function (e) { return { id: e.id, status: e.status, iniciadoEm: e.iniciadoEm || '', concluidoEm: e.concluidoEm || '' }; });
    let n = 0;
    inst.etapas.forEach(function (e) {
      if (e.status === 'concluida') return;
      e.status = 'concluida';
      if (!e.iniciadoEm) e.iniciadoEm = dia;
      e.concluidoEm = dia;
      n++;
    });
    const situacaoAntes = inst.situacao || 'ativa';
    if (inst.situacao === 'pausada') inst.situacao = 'ativa';
    inst.conclusao = { data: dia, em: agora(), por: por || '', antes: antes, situacaoAntes: situacaoAntes, etapas: n, avisadoEm: '' };
    registrar(inst, '✅ Instalação concluída em ' + U.dataBR(dia) + (n ? ' (' + n + (n === 1 ? ' etapa concluída' : ' etapas concluídas') + ' de uma vez).' : '.'), 'sistema');
    return n;
  }

  /**
   * Desfaz a conclusão: as etapas voltam como estavam antes do "Concluir instalação" (as criadas depois ficam como estão); sem
   * esse registro (obras concluídas antes desta versão), só tira a conclusão — as etapas continuam concluídas e a obra fica
   * pronta para concluir de novo. Devolve o que foi feito ('restaurada' | 'removida' | '').
   */
  function desfazerConclusao(inst) {
    const c = inst.conclusao;
    if (!c) return '';
    let feito = 'removida';
    if (Array.isArray(c.antes)) {
      c.antes.forEach(function (a) {
        const e = (inst.etapas || []).find(function (x) { return x.id === a.id; });
        if (e) { e.status = a.status; e.iniciadoEm = a.iniciadoEm; e.concluidoEm = a.concluidoEm; }
      });
      if (c.situacaoAntes) inst.situacao = c.situacaoAntes;
      feito = 'restaurada';
    }
    inst.conclusao = null;
    registrar(inst, '↺ Conclusão da instalação desfeita' + (feito === 'restaurada' ? ': as etapas voltaram como estavam.' : ': a obra voltou para em andamento.'), 'sistema');
    preverDatas(inst);
    return feito;
  }

  /** Data de conclusão da obra (a do "Concluir instalação"), só quando concluída. */
  function dataConclusao(inst) {
    return status(inst) === 'concluida' ? inst.conclusao.data : '';
  }

  /** Inclui no checklist da instalação os itens recomendados (Textos padrão); devolve {grupos, itens} incluídos. */
  function incluirRecomendados(inst, textos) {
    if (!Array.isArray(inst.checklistInstalacao)) inst.checklistInstalacao = [];
    const modelo = App.Checklist.doModelo((textos && textos.checklistComissionamento) || App.DEFAULTS.textos.checklistComissionamento, 'Comissionamento');
    return App.Checklist.mesclar(inst.checklistInstalacao, modelo);
  }

  /** Etapas não concluídas com a data prevista já vencida. */
  function atrasadas(inst, hoje) {
    const dia = hoje || U.todayISO();
    if (inst.situacao === 'cancelada') return [];
    return (inst.etapas || []).filter(function (e) { return e.status !== 'concluida' && e.previsto && e.previsto < dia; });
  }

  /** Data prevista para terminar a obra (a da última etapa) ou a de conclusão, quando já terminou. */
  function previsaoConclusao(inst) {
    const et = inst.etapas || [];
    if (!et.length) return '';
    const ult = et[et.length - 1];
    return ult.status === 'concluida' && ult.concluidoEm ? ult.concluidoEm : (ult.previsto || '');
  }

  /** Ficha para Projetos realizados (portfólio das propostas) a partir de uma instalação concluída; as 2 fotos ficam para o usuário. */
  function paraProjeto(inst) {
    const fim = previsaoConclusao(inst);
    const eq = inst.equipamentos || {};
    const pl = inst.placas || {};
    const desc = function (x, un) {
      if (!x || !(x.marca || x.modelo)) return '';
      return (U.num(x.quantidade) > 1 ? U.fmtSmart(U.num(x.quantidade), 0) + ' × ' : '') + [x.marca, x.modelo].filter(Boolean).join(' ') + (U.num(x.potencia) > 0 ? ' (' + U.fmtSmart(U.num(x.potencia), 2) + ' ' + un + ')' : '');
    };
    const local = inst.endereco ? String(inst.endereco).split(',').slice(-1)[0].trim() : '';
    return {
      titulo: (inst.segmento === 'residencial' ? 'Residência' : App.DEFAULTS.SEGMENTOS.find(function (s) { return s.id === inst.segmento; }).label) + (local ? ' — ' + local : ''),
      segmento: inst.segmento || 'residencial', tipoSistema: inst.tipoSistema || 'ongrid', cidade: inst.cidade || '', uf: inst.uf || '',
      conclusao: fim ? fim.slice(5, 7) + '/' + fim.slice(0, 4) : '', potenciaKwp: inst.kwp || '',
      modulos: desc(pl.modulo, 'Wp') || eq.modulos || '', inversor: inversoresInstalados(inst).map(function (x) { return desc(x, 'kW'); }).filter(Boolean).join(' + ') || eq.inversor || '', armazenamento: eq.armazenamento || '', estrutura: eq.estrutura || '',
      geracaoMes: inst.geracaoMes || '', economiaMes: inst.economiaMes || '', reducaoPct: inst.reducaoPct || '',
      descricao: '', foto1: null, foto2: null, exibir: true, instalacaoId: inst.id || ''
    };
  }

  App.Instalacao = {
    SITUACOES: SITUACOES, STATUS_ETAPA: STATUS_ETAPA, STATUS: STATUS, GRUPOS: GRUPOS,
    checklistPadrao: checklistPadrao, placasVazias: placasVazias, novoInversor: novoInversor, extrasDe: extrasDe, listaPlacas: listaPlacas, inversoresInstalados: inversoresInstalados, progressoChecklist: progressoChecklist, marcarItem: marcarItem,
    opcoesCadastro: opcoesCadastro, placaDoCadastro: placaDoCadastro, vincularCadastro: vincularCadastro, placasDaProposta: placasDaProposta,
    prazoDias: prazoDias, somarDias: somarDias, preverDatas: preverDatas, novaEtapa: novaEtapa, etapasPadrao: etapasPadrao,
    nova: nova, deProposta: deProposta, registrar: registrar, mudarEtapa: mudarEtapa,
    progresso: progresso, etapaAtual: etapaAtual, status: status, atrasadas: atrasadas, previsaoConclusao: previsaoConclusao, paraProjeto: paraProjeto,
    concluir: concluir, desfazerConclusao: desfazerConclusao, dataConclusao: dataConclusao, prontaParaConcluir: prontaParaConcluir,
    ehEtapaProjeto: ehEtapaProjeto, concessionariaDe: concessionariaDe, incluirRecomendados: incluirRecomendados,
    CAMPOS_PROPOSTA: CAMPOS_PROPOSTA, ehCampoProposta: ehCampoProposta, vindoDaProposta: vindoDaProposta, mesmoValor: mesmoValor, marcarOrigem: marcarOrigem, camposEditados: camposEditados,
    restaurarCampo: restaurarCampo, mudancasProposta: mudancasProposta, completarDaProposta: completarDaProposta
  };
})(window.App);
