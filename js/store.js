/* Camada de dados: persiste cadastros, configurações e propostas no localStorage do navegador. */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const D = App.DEFAULTS;
  const PREFIX = 'gsp.';
  const VERSAO = 22;
  // equipamentos cadastrados a partir do datasheet (sem catálogo de fábrica desde a versão 7)
  const TIPOS_DATASHEET = ['modulo', 'inversor', 'micro', 'hibrido', 'bateria'];
  const COLECOES = ['clientes', 'equipamentos', 'concessionarias', 'localidades', 'pagamentos', 'propostas', 'servicos', 'avulsas', 'contratos', 'projetos', 'instalacoes', 'ordens', 'compras', 'kits', 'lancamentos', 'contasFin', 'categoriasFin', 'recibos', 'leads', 'campanhas', 'quadros', 'comandos'];

  const mem = {}; // fallback quando o localStorage não estiver disponível

  function ler(chave, def) {
    try {
      const v = localStorage.getItem(PREFIX + chave);
      return v == null ? def : JSON.parse(v);
    } catch (e) {
      return mem[chave] !== undefined ? U.clone(mem[chave]) : def;
    }
  }

  function gravar(chave, valor) {
    mem[chave] = U.clone(valor);
    try {
      localStorage.setItem(PREFIX + chave, JSON.stringify(valor));
    } catch (e) {
      if (e && /quota/i.test(e.name + e.message)) {
        throw new Error('Espaço de armazenamento do navegador esgotado. Faça um backup e exclua propostas antigas.');
      }
    }
  }

  /** Mescla profunda: completa `alvo` com chaves ausentes de `base` (não sobrescreve valores existentes). */
  function completar(alvo, base) {
    if (alvo == null) return U.clone(base);
    if (typeof base !== 'object' || base == null || Array.isArray(base)) return alvo;
    Object.keys(base).forEach(function (k) {
      if (alvo[k] === undefined) alvo[k] = U.clone(base[k]);
      else if (typeof base[k] === 'object' && base[k] && !Array.isArray(base[k])) alvo[k] = completar(alvo[k], base[k]);
    });
    return alvo;
  }

  const Store = {};

  /*
   * Ganchos da sincronização com a nuvem (App.Nuvem): chamados após cada alteração feita neste aparelho.
   * aoSalvar(col, obj), aoRemover(col, id, ts), aoSalvarConfig(config), aoSubstituirTudo().
   */
  Store.ganchos = {};
  function avisar(nome) {
    const fn = Store.ganchos[nome];
    if (!fn) return;
    try { fn.apply(null, Array.prototype.slice.call(arguments, 1)); } catch (e) { console.error(e); }
  }

  /** Exclusões feitas neste aparelho (coleção → id → data), para não trazer de volta da nuvem o que foi excluído. */
  Store.excluidos = function (col) { return (ler('sync.excluidos', {}) || {})[col] || {}; };
  function marcarExcluido(col, id, ts) {
    const ex = ler('sync.excluidos', {}) || {};
    ex[col] = ex[col] || {};
    if (ts) ex[col][id] = ts; else delete ex[col][id];
    gravar('sync.excluidos', ex);
  }

  Store.init = function () {
    const v = ler('v', null);
    if (v == null) Store.semear();
    else if (v < VERSAO) Store.migrar(v);
  };

  /** Atualiza bases criadas por versões anteriores sem perder dados. */
  Store.migrar = function (v) {
    if (v < 2) {
      if (ler('col.servicos', null) == null) gravar('col.servicos', U.clone(D.servicos));
      if (ler('col.avulsas', null) == null) gravar('col.avulsas', []);
      if (ler('col.contratos', null) == null) gravar('col.contratos', []);
      const eqs = Store.list('equipamentos');
      if (!eqs.some(function (e) { return e.tipo === 'bess'; })) {
        D.equipamentos.filter(function (e) { return e.tipo === 'bess'; }).forEach(function (e) { eqs.push(U.clone(e)); });
        gravar('col.equipamentos', eqs);
      }
    }
    if (v < 3) {
      // catálogo ampliado: acrescenta os itens novos (por id) sem alterar os já cadastrados/editados
      const eqs = Store.list('equipamentos');
      const ids = {};
      eqs.forEach(function (e) { ids[e.id] = true; });
      D.equipamentos.forEach(function (e) { if (!ids[e.id]) eqs.push(U.clone(e)); });
      // cabos CC e MC4 do catálogo original deixam de entrar em propostas com microinversores
      eqs.forEach(function (e) {
        if (['mat-cabo-vm', 'mat-cabo-pt', 'mat-mc4'].indexOf(e.id) >= 0 && (!e.aplicaEm || e.aplicaEm === 'ambos')) e.aplicaEm = 'string';
      });
      gravar('col.equipamentos', eqs);
    }
    if (v < 4) {
      // baterias de alta tensão: capacidade máxima por inversor (módulos por torre × torres)
      const eqs = Store.list('equipamentos');
      eqs.forEach(function (e) { if (D.CAP_MAX_SISTEMA[e.id] && e.capMaxSistema === undefined) e.capMaxSistema = D.CAP_MAX_SISTEMA[e.id]; });
      gravar('col.equipamentos', eqs);
    }
    if (v < 5) {
      // baterias do catálogo: potência contínua de descarga confirmada no datasheet
      const eqs = Store.list('equipamentos');
      eqs.forEach(function (e) { if (D.POT_BATERIA[e.id] && !(U.num(e.potencia) > 0)) e.potencia = D.POT_BATERIA[e.id]; });
      gravar('col.equipamentos', eqs);
    }
    if (v < 6) {
      // portfólio de projetos realizados (seção da proposta após a apresentação da empresa)
      if (ler('col.projetos', null) == null) gravar('col.projetos', []);
    }
    if (v < 7) zerarCatalogoDatasheet();
    if (v < 8) separarMateriaisAvulsas();
    // gestão das instalações (obras das propostas aprovadas)
    if (v < 9 && ler('col.instalacoes', null) == null) gravar('col.instalacoes', []);
    // ordens de serviço das instalações
    if (v < 10 && ler('col.ordens', null) == null) gravar('col.ordens', []);
    // pedidos de compra (orçamentos dos fornecedores e custo dos materiais)
    if (v < 11 && ler('col.compras', null) == null) gravar('col.compras', []);
    // financeiro: lançamentos, contas (caixa e bancos) e o plano de contas padrão
    if (v < 12) {
      if (ler('col.lancamentos', null) == null) gravar('col.lancamentos', []);
      if (ler('col.contasFin', null) == null) gravar('col.contasFin', U.clone(D.contasFin));
      if (ler('col.categoriasFin', null) == null) gravar('col.categoriasFin', U.clone(D.categoriasFin));
    }
    // resultado por obra: categoria dos custos adicionais lançados na obra (fora da composição da proposta)
    if (v < 13) {
      const cats = ler('col.categoriasFin', null);
      const nova = D.categoriasFin.find(function (c) { return c.id === 'cat-cus-adicionais'; });
      if (Array.isArray(cats) && !cats.some(function (c) { return c.id === nova.id; })) { cats.push(U.clone(nova)); gravar('col.categoriasFin', cats); }
    }
    // instalação concluída só pelo botão: as que já tinham todas as etapas concluídas continuam concluídas (data da última etapa)
    if (v < 14) {
      const insts = ler('col.instalacoes', null);
      if (Array.isArray(insts)) {
        let mudou = false;
        insts.forEach(function (i) {
          const et = Array.isArray(i.etapas) ? i.etapas : [];
          if ((i.conclusao && i.conclusao.data) || !et.length || !et.every(function (e) { return e.status === 'concluida'; })) return;
          const data = et.map(function (e) { return e.concluidoEm || ''; }).sort().pop() || String(i.atualizadoEm || '').slice(0, 10) || U.todayISO();
          i.conclusao = { data: data, em: '', por: '', antes: null, situacaoAntes: i.situacao || 'ativa', etapas: 0, avisadoEm: '', legado: true };
          i.atualizadoEm = new Date().toISOString();
          mudou = true;
        });
        if (mudou) gravar('col.instalacoes', insts);
      }
    }
    // kits fotovoltaicos salvos (cotações dos distribuidores puxadas pelas propostas)
    if (v < 15 && ler('col.kits', null) == null) gravar('col.kits', []);
    // materiais e insumos de refrigeração (splits de 9.000 a 60.000 BTU/h): acrescenta os itens do catálogo (por id) sem alterar os já cadastrados
    if (v < 16) {
      const eqs = ler('col.equipamentos', null);
      if (Array.isArray(eqs)) {
        const ids = {};
        eqs.forEach(function (e) { ids[e.id] = true; });
        const novos = (D.materiaisRefrigeracao || []).filter(function (e) { return !ids[e.id]; });
        if (novos.length) { novos.forEach(function (e) { eqs.push(U.clone(e)); }); gravar('col.equipamentos', eqs); }
      }
    }
    // tarifas de 2026 da Energisa MS (REH ANEEL 3.582/2026): só no cadastro que ainda tem os valores de fábrica anteriores
    if (v < 17) atualizarEnergisa2026();
    // Tarifa Hora Certa (REN ANEEL 1.192/2026): a Energisa MS recebe as tarifas e os componentes por posto (só onde ainda não há)
    if (v < 18) horaCertaEnergisa();
    // revisão do motor: a TUSD Fio B é reajustada com a tarifa (antes ficava congelada por padrão, o que subestimava o Fio B)
    if (v < 19) {
      const cfg = ler('config', null);
      if (cfg && cfg.premissas && cfg.premissas.reajustarTusd === false) {
        cfg.premissas.reajustarTusd = true;
        cfg.atualizadoEm = new Date().toISOString();
        gravar('config', cfg);
      }
    }
    // Hora Certa pela simulação da ANEEL (NT Conjuntas 14 e 18/2026): TE Energia da Energisa MS, corte de novas GD em 05/04/2027 e perfis médios
    if (v < 20) horaCertaANEEL();
    // fator do ECR aprovado pela ANEEL para 2027
    if (v < 21) fatorEcr2027();
    // sombra já incluída no PR: 0% (o PR de 80% foi conferido com usinas medidas sem sombra relatada)
    if (v < 22) sombraDoPR();
    gravar('v', VERSAO);
  };

  /**
   * Versão 20: a Energisa MS recebe a TE Energia por posto (conversão dos créditos, REN 1.000/2021, art. 655-G, § 5º) quando ainda não a tem,
   * e as premissas da Hora Certa que ainda estão nos valores de fábrica anteriores passam aos da decisão da ANEEL (corte de 05/04/2027 e
   * perfis médios da NT 18/2026). Valores editados pelo usuário ficam como estão; as propostas já feitas guardam as suas premissas.
   */
  function horaCertaANEEL() {
    const agora = new Date().toISOString();
    const lista = ler('col.concessionarias', null);
    const novo = (D.concessionarias || []).find(function (x) { return x.id === 'energisa-ms'; });
    const c = Array.isArray(lista) && novo ? lista.find(function (x) { return x && x.id === 'energisa-ms'; }) : null;
    if (c && c.horaCerta && novo.horaCerta && novo.horaCerta.teEnergia) {
      const te = c.horaCerta.teEnergia;
      if (!(te && U.num(te.fp) > 0 && U.num(te.i) > 0 && U.num(te.p) > 0)) {
        c.horaCerta.teEnergia = U.clone(novo.horaCerta.teEnergia);
        c.atualizadoEm = agora;
        gravar('col.concessionarias', lista);
      }
    }
    const cfg = ler('config', null);
    const hc = cfg && cfg.premissas && cfg.premissas.horaCerta;
    if (!hc) return;
    const NOVO = D.premissas.horaCerta;
    const ANTIGO = { corteNovasGD: '2027-03-15', resPonta: 0.10, resInter: 0.07, rurPonta: 0.08, rurInter: 0.06, comPonta: 0.08, comInter: 0.07 };
    let mudou = false;
    Object.keys(ANTIGO).forEach(function (k) {
      const a = ANTIGO[k], atual = hc[k];
      const igual = typeof a === 'number' ? Math.abs(U.num(atual) - a) < 1e-9 : String(atual || '') === a;
      if (igual && atual !== NOVO[k]) { hc[k] = NOVO[k]; mudou = true; }
    });
    if (mudou) { cfg.atualizadoEm = agora; gravar('config', cfg); }
  }
  Store._horaCertaANEEL = horaCertaANEEL;

  /**
   * Versão 21: o fator do ECR das premissas passa da prévia (52,4%, NT 192/2026) ao aprovado pela ANEEL para 2027 (52,9%). Só quando o fator
   * e a fonte ainda são os de fábrica; valores editados ficam como estão, e as propostas já feitas guardam os seus.
   */
  function fatorEcr2027() {
    const cfg = ler('config', null), e = cfg && cfg.premissas && cfg.premissas.ecr;
    if (!e || Math.abs(U.num(e.fator) - 0.524) > 1e-9 || e.fonte !== 'prévia da ANEEL para 2027 (NT 192/2026)') return;
    e.fator = D.premissas.ecr.fator;
    e.fonte = D.premissas.ecr.fonte;
    cfg.atualizadoEm = new Date().toISOString();
    gravar('config', cfg);
  }
  Store._fatorEcr2027 = fatorEcr2027;

  /**
   * Versão 22: a "sombra já incluída no PR", que só vale com o estudo do telhado em 3D, passa de 3% para 0%: devolver 3% a um PR que já é de telhado
   * sem sombra aumentava a geração. Só onde ainda está o valor de fábrica: na configuração, nas propostas em rascunho e nas que não usam o estudo
   * (nestas nenhum número muda). As que já saíram do rascunho com o estudo ficam com os números que o cliente recebeu.
   */
  function sombraDoPR() {
    const antigo = function (pr) { return !!pr && Math.abs(U.num(pr.sombraPR) - 0.03) < 1e-9; }, agora = new Date().toISOString();
    const cfg = ler('config', null);
    if (cfg && antigo(cfg.premissas)) {
      cfg.premissas.sombraPR = D.premissas.sombraPR;
      cfg.atualizadoEm = agora;
      gravar('config', cfg);
    }
    const props = ler('col.propostas', null);
    if (!Array.isArray(props)) return;
    let mudou = false;
    props.forEach(function (p) {
      if (!p || !antigo(p.premissas)) return;
      const usa = p.telhado3d && (p.sombraModo === 'calculo' || p.sombraModo === 'pagina');
      if (usa && p.status && p.status !== 'rascunho') return;
      p.premissas.sombraPR = D.premissas.sombraPR;
      p.atualizadoEm = agora;
      mudou = true;
    });
    if (mudou) gravar('col.propostas', props);
  }
  Store._sombraDoPR = sombraDoPR;

  /**
   * Versão 17: a Energisa MS do cadastro de fábrica (B1 0,9762, B2 0,72, B3 0,98 e Fio B 0,32) recebe as tarifas de 2026, a tarifa SCEE
   * e, quando vazias, as tarifas branca, verde e azul. Cadastro editado pelo usuário fica como está. A data de alteração é renovada para a
   * sincronização levar o novo cadastro aos outros aparelhos. As propostas já feitas com as tarifas do cadastro (campos em branco)
   * recebem as tarifas antigas nos seus campos, para continuarem com os números que o cliente recebeu; só as novas usam as de 2026.
   */
  const OBS_ENERGISA_ANTIGA = 'Tarifas finais com impostos (R$/kWh e R$/kW). Confira sempre com a fatura do cliente e a resolução homologatória vigente.';
  function atualizarEnergisa2026() {
    const lista = ler('col.concessionarias', null);
    const novo = (D.concessionarias || []).find(function (x) { return x.id === 'energisa-ms'; });
    if (!Array.isArray(lista) || !novo) return;
    const c = lista.find(function (x) { return x && x.id === 'energisa-ms'; });
    if (!c) return;
    const igual = function (a, b) { return Math.abs(U.num(a) - b) < 1e-9; };
    const t = c.tarifas || {};
    if (!(igual(t.B1, 0.9762) && igual(t.B2, 0.72) && igual(t.B3, 0.98) && igual(c.tusdFioB, 0.32))) return;
    const vazio = function (o) { return !o || Object.keys(o).every(function (k) { return o[k] === '' || o[k] == null; }); };
    c.tarifas = U.clone(novo.tarifas);
    c.tusdFioB = novo.tusdFioB;
    if (!(U.num(c.tarifaSCEE) > 0)) c.tarifaSCEE = novo.tarifaSCEE;
    ['branca', 'verde', 'azul'].forEach(function (k) { if (vazio(c[k])) c[k] = U.clone(novo[k]); });
    c.vigencia = novo.vigencia;
    if (!c.obs || c.obs === OBS_ENERGISA_ANTIGA) c.obs = novo.obs;
    const agora = new Date().toISOString();
    c.atualizadoEm = agora;
    gravar('col.concessionarias', lista);
    // propostas existentes: fixa as tarifas antigas onde o campo estava em branco (usava o cadastro)
    const props = ler('col.propostas', null);
    if (!Array.isArray(props)) return;
    const locs = ler('col.localidades', null) || [];
    const ANTIGAS = { B1: 0.9762, B2: 0.72, B3: 0.98 };
    const branco = function (x) { return x == null || String(x).trim() === ''; };
    let mudou = false;
    props.forEach(function (p) {
      if (!p || p.tipoSistema === 'offgrid') return;
      const loc = locs.find(function (l) { return l && l.id === p.localidadeId; });
      const concId = p.concessionariaId || (loc && loc.concessionariaId);
      if (concId !== 'energisa-ms') return;
      let alterou = false;
      const cls = (D.CLASSES || []).find(function (x) { return x.id === p.classe; }) || (D.CLASSES || [])[0];
      if ((!p.modalidade || p.modalidade === 'conv') && branco(p.tarifa) && cls && ANTIGAS[cls.tarifa]) { p.tarifa = ANTIGAS[cls.tarifa]; alterou = true; }
      if (branco(p.tusdFioB)) { p.tusdFioB = 0.32; alterou = true; }
      if (alterou) { p.atualizadoEm = agora; mudou = true; }
    });
    if (mudou) gravar('col.propostas', props);
  }
  Store._atualizarEnergisa2026 = atualizarEnergisa2026;

  /**
   * Versão 18: a Energisa MS recebe a Tarifa Hora Certa por classe (tarifas, Fio B e SCEE por posto, e a TE dos postos) e o horário de ponta,
   * só se o cadastro ainda não os tem. Não muda as tarifas convencionais nem as propostas (as antigas ficam sem a Hora Certa).
   */
  function horaCertaEnergisa() {
    const lista = ler('col.concessionarias', null);
    const novo = (D.concessionarias || []).find(function (x) { return x.id === 'energisa-ms'; });
    if (!Array.isArray(lista) || !novo) return;
    const c = lista.find(function (x) { return x && x.id === 'energisa-ms'; });
    if (!c) return;
    const temHC = c.horaCerta && c.horaCerta.B1 && U.num(c.horaCerta.B1.ponta) > 0;
    let mudou = false;
    if (!temHC) { c.horaCerta = U.clone(novo.horaCerta); mudou = true; }
    if (!String(c.horarioPonta || '').trim() && novo.horarioPonta) { c.horarioPonta = novo.horarioPonta; mudou = true; }
    if (mudou) { c.atualizadoEm = new Date().toISOString(); gravar('col.concessionarias', lista); }
  }
  Store._horaCertaEnergisa = horaCertaEnergisa;

  /**
   * Versão 8: cada material indica onde é usado (proposta solar, propostas avulsas ou as duas). Os criados pelo usuário e já
   * usados em propostas avulsas entravam sozinhos na lista de materiais das propostas solares: passam a ser só das avulsas.
   * Sem alterar a data de gravação: os aparelhos que receberem a versão antiga pela nuvem chegam ao mesmo resultado (App.Calc.usoMaterial).
   */
  function separarMateriaisAvulsas() {
    const C = App.Calc;
    if (!C || !C.usoMaterial) return;
    const ctx = { avulsas: Store.list('avulsas') };
    const eqs = Store.list('equipamentos');
    eqs.forEach(function (e) {
      if (e.tipo !== 'material' || e.uso) return;
      e.uso = C.usoMaterial(e, ctx);
      if (e.uso === 'avulsa') e.autoIncluir = false;
    });
    gravar('col.equipamentos', eqs);
  }

  /**
   * Versão 7: módulos, inversores, microinversores, híbridos e baterias passam a ser cadastrados pelo datasheet. Os que não estão em
   * nenhuma proposta são removidos (cópia em gsp.removidos.v7, restaurável); os usados ficam inativos para a proposta continuar
   * igual. Propostas com escolha automática recebem o equipamento que o cálculo já usava, para não mudarem de resultado.
   */
  function zerarCatalogoDatasheet() {
    const eqs = Store.list('equipamentos');
    const propostas = Store.list('propostas');
    const C = App.Calc;
    if (C && propostas.length) {
      let ctx = null;
      try { ctx = C.contexto(); } catch (e) { ctx = null; }
      propostas.forEach(function (p) {
        if (!ctx || (p.inversorId && p.bateriaId && p.moduloId)) return;
        try {
          const r = C.calcular(U.clone(p), ctx);
          const inv = r.inversor, bat = r.hibrido && r.hibrido.bateria;
          if (!p.inversorId && inv && TIPOS_DATASHEET.indexOf(inv.tipo) >= 0) {
            p.inversorId = inv.id;
            // com o inversor fixado a quantidade automática pode mudar; mantém a do cálculo original
            if (!(U.num(p.nInversores) > 0) && C.calcular(U.clone(p), ctx).nInversores !== r.nInversores) p.nInversores = r.nInversores;
          }
          if (!p.bateriaId && bat && bat.tipo === 'bateria') p.bateriaId = bat.id;
          if (!p.moduloId && r.modulo) p.moduloId = r.modulo.id;
        } catch (e) { /* proposta incompleta: segue sem fixar */ }
      });
      gravar('col.propostas', propostas);
    }
    const usados = {};
    propostas.forEach(function (p) {
      [p.moduloId, p.inversorId, p.bateriaId].concat((p.itens || []).map(function (i) { return i.equipamentoId; })).forEach(function (id) { if (id) usados[id] = true; });
    });
    const manter = [], removidos = [];
    eqs.forEach(function (e) {
      if (TIPOS_DATASHEET.indexOf(e.tipo) < 0) { manter.push(e); return; }
      if (usados[e.id]) {
        e.ativo = false;
        e.arquivado = true;
        manter.push(e);
      } else removidos.push(e);
    });
    if (removidos.length) gravar('removidos.v7', removidos);
    gravar('col.equipamentos', manter);
  }

  /** Equipamentos removidos na versão 7 (cópia de segurança). */
  Store.removidosV7 = function () { return ler('removidos.v7', []) || []; };

  /** Devolve ao cadastro os equipamentos removidos na versão 7 (inativos, para revisão com o datasheet). */
  Store.restaurarRemovidosV7 = function () {
    const lista = Store.removidosV7();
    const eqs = Store.list('equipamentos');
    const ids = {};
    eqs.forEach(function (e) { ids[e.id] = true; });
    let n = 0;
    lista.forEach(function (e) { if (!ids[e.id]) { e.ativo = false; Store.save('equipamentos', e); n++; } });
    Store.descartarRemovidosV7();
    return n;
  };

  Store.descartarRemovidosV7 = function () {
    delete mem['removidos.v7'];
    try { localStorage.removeItem(PREFIX + 'removidos.v7'); } catch (e) { /* indisponível */ }
  };

  Store.semear = function () {
    gravar('config', { empresa: U.clone(D.empresa), premissas: U.clone(D.premissas), textos: U.clone(D.textos), seq: {} });
    gravar('col.clientes', []);
    gravar('col.equipamentos', U.clone(D.equipamentos));
    gravar('col.concessionarias', U.clone(D.concessionarias));
    gravar('col.localidades', U.clone(D.localidades));
    gravar('col.pagamentos', U.clone(D.pagamentos));
    gravar('col.propostas', []);
    gravar('col.servicos', U.clone(D.servicos));
    gravar('col.avulsas', []);
    gravar('col.contratos', []);
    gravar('col.projetos', []);
    gravar('col.instalacoes', []);
    gravar('col.ordens', []);
    gravar('col.compras', []);
    gravar('col.kits', []);
    gravar('col.quadros', []);
    gravar('col.comandos', []);
    gravar('col.lancamentos', []);
    gravar('col.contasFin', U.clone(D.contasFin));
    gravar('col.categoriasFin', U.clone(D.categoriasFin));
    gravar('v', VERSAO);
  };

  /**
   * Premissas gravadas por versões anteriores: a eficiência de ciclo padrão do híbrido passa de 90% para 92%;
   * a faixa do FDI (P inversor ÷ P FV) vira FDG (P FV ÷ P inversor) — a padrão antiga usa a nova e uma personalizada é invertida.
   */
  /** Performance Ratio como fração entre 0,30 e 1: aceita 80 (em %) e volta ao padrão quando vazio ou inválido. */
  Store.normalizarPR = function (v) {
    let n = U.num(v);
    if (isFinite(n) && n > 1 && n <= 100) n = n / 100;
    return isFinite(n) && n >= 0.3 && n <= 1 ? U.round(n, 4) : D.premissas.pr;
  };

  Store.ajustarPremissas = function (prem) {
    if (!prem) return prem;
    // híbrido: premissas anteriores ao consumo próprio do inversor usavam 90% de eficiência de ciclo como padrão
    if (prem.hibrido && prem.hibrido.consumoProprioW === undefined && prem.hibrido.eficiencia === 0.9) prem.hibrido.eficiencia = D.premissas.hibrido.eficiencia;
    // Performance Ratio: fração (0,80); digitado em % (80) vira 0,80; vazio, zero ou absurdo volta ao padrão
    if ('pr' in prem) prem.pr = Store.normalizarPR(prem.pr);
    if (prem.fdiMin === undefined) return prem;
    const padraoAntigo = prem.fdiMin === 0.75 && prem.fdiMax === 1.2 && prem.fdiAlvo === 0.9;
    const inverso = function (x) { const n = U.num(x); return n > 0 ? U.round(1 / n, 2) : undefined; };
    if (prem.fdgMin === undefined && !padraoAntigo) {
      prem.fdgMin = inverso(prem.fdiMax);
      prem.fdgMax = inverso(prem.fdiMin);
      prem.fdgAlvo = inverso(prem.fdiAlvo);
    }
    delete prem.fdiMin; delete prem.fdiMax; delete prem.fdiAlvo;
    return prem;
  };

  /** Textos personalizados com o marcador antigo {fdi} passam a exibir o FDG. */
  function ajustarTextos(tx) {
    if (tx && Array.isArray(tx.conformidade)) {
      tx.conformidade.forEach(function (c) {
        if (c && typeof c.descricao === 'string') c.descricao = c.descricao.replace(/FDI \{fdi\}/g, 'FDG {fdg}').replace(/\{fdiIcone\}/g, '{fdgIcone}');
      });
    }
    return tx;
  }

  Store.config = function () {
    const c = ler('config', {}) || {};
    c.empresa = completar(c.empresa, D.empresa);
    c.premissas = completar(Store.ajustarPremissas(c.premissas), D.premissas);
    c.textos = completar(ajustarTextos(c.textos), D.textos);
    c.contrato = completar(c.contrato, D.contrato);
    c.seq = c.seq || {};
    return c;
  };

  /** Configuração como gravada (sem completar com os padrões), para que padrões nunca editados continuem acompanhando as novas versões. */
  function configBruta() {
    const c = ler('config', {}) || {};
    c.seq = c.seq || {};
    return c;
  }

  Store.salvarConfig = function (parte, valor) {
    const c = configBruta();
    c[parte] = valor;
    c.atualizadoEm = new Date().toISOString();
    gravar('config', c);
    avisar('aoSalvarConfig', c);
  };

  Store.configBruta = configBruta;

  Store.list = function (col) {
    return ler('col.' + col, []) || [];
  };

  Store.get = function (col, id) {
    return Store.list(col).find(function (x) { return x.id === id; }) || null;
  };

  Store.save = function (col, obj) {
    const lista = Store.list(col);
    if (!obj.id) obj.id = U.uid();
    obj.atualizadoEm = new Date().toISOString();
    if (!obj.criadoEm) obj.criadoEm = obj.atualizadoEm;
    const i = lista.findIndex(function (x) { return x.id === obj.id; });
    if (i >= 0) lista[i] = obj; else lista.push(obj);
    gravar('col.' + col, lista);
    if (Store.excluidos(col)[obj.id]) marcarExcluido(col, obj.id, null);
    avisar('aoSalvar', col, obj);
    return obj;
  };

  Store.remove = function (col, id) {
    gravar('col.' + col, Store.list(col).filter(function (x) { return x.id !== id; }));
    const ts = new Date().toISOString();
    marcarExcluido(col, id, ts);
    avisar('aoRemover', col, id, ts);
  };

  /* Alterações vindas da nuvem: gravadas como chegaram (sem nova data) e sem disparar os ganchos. */
  Store.aplicarRemoto = function (col, obj) {
    const lista = Store.list(col);
    const i = lista.findIndex(function (x) { return x.id === obj.id; });
    if (i >= 0) lista[i] = obj; else lista.push(obj);
    gravar('col.' + col, lista);
    if (Store.excluidos(col)[obj.id]) marcarExcluido(col, obj.id, null);
  };

  Store.excluirRemoto = function (col, id, ts) {
    gravar('col.' + col, Store.list(col).filter(function (x) { return x.id !== id; }));
    marcarExcluido(col, id, ts);
  };

  /** Devolve true quando este aparelho tinha numeração mais adiantada (a configuração mesclada deve voltar à nuvem). */
  Store.aplicarConfigRemota = function (c) {
    const local = configBruta();
    if (!c.seq) c.seq = {};
    // numeração: preserva o maior número já reservado em qualquer aparelho
    let adiantado = false;
    Object.keys(local.seq || {}).forEach(function (k) {
      if ((local.seq[k] || 0) > (c.seq[k] || 0)) { c.seq[k] = local.seq[k]; adiantado = true; }
    });
    if (adiantado) c.atualizadoEm = new Date().toISOString();
    gravar('config', c);
    return adiantado;
  };

  // numeração dos documentos: propostas (solares e avulsas compartilham a sequência), contratos, ordens de serviço e pedidos de compra
  const TIPOS_NUM = {
    proposta: { pre: '', cols: ['propostas', 'avulsas'], rotulo: 'Propostas' },
    contrato: { pre: 'CT:', cols: ['contratos'], rotulo: 'Contratos' },
    os: { pre: 'OS:', cols: ['ordens'], rotulo: 'Ordens de serviço' },
    compra: { pre: 'PC:', cols: ['compras'], rotulo: 'Pedidos de compra' },
    recibo: { pre: 'RC:', cols: ['recibos'], rotulo: 'Recibos' }
  };
  Store.TIPOS_NUMERO = TIPOS_NUM;
  Store.FORMATOS_NUMERO = [
    { v: 'ano', t: 'Sequencial por ano — GE-2026-0001' },
    { v: 'anoBarra', t: 'Sequencial por ano — GE-0001/2026' },
    { v: 'continuo', t: 'Sequencial contínuo — GE-00001' },
    { v: 'dia', t: 'Por dia (antigo) — GE-20261121-001' }
  ];
  function prefixoNum(emp, tipo) {
    if (tipo === 'contrato') return String(emp.prefixoContrato || 'CT').trim() || 'CT';
    if (tipo === 'os') return 'OS';
    if (tipo === 'compra') return 'PC';
    if (tipo === 'recibo') return 'REC';
    return String(emp.prefixo || 'PR').trim() || 'PR';
  }
  function escRe(t) { return String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  /** Número no formato: 'ano' GE-2026-0001, 'anoBarra' GE-0001/2026, 'continuo' GE-00001, 'dia' GE-20261121-001. */
  Store.formatarNumero = function (prefixo, fmt, dia, seq) {
    const ano = String(dia).slice(0, 4);
    if (fmt === 'dia') return prefixo + '-' + dia + '-' + String(seq).padStart(3, '0');
    if (fmt === 'anoBarra') return prefixo + '-' + String(seq).padStart(4, '0') + '/' + ano;
    if (fmt === 'continuo') return prefixo + '-' + String(seq).padStart(5, '0');
    return prefixo + '-' + ano + '-' + String(seq).padStart(4, '0');
  };
  Store.prefixoNumero = function (tipo, emp) { return prefixoNum(emp || Store.config().empresa, TIPOS_NUM[tipo] ? tipo : 'proposta'); };

  /**
   * Próximo número do documento. Formatos (Configurações › Empresa): 'ano' PREFIXO-AAAA-NNNN (padrão: sequência que recomeça a cada
   * ano), 'anoBarra' PREFIXO-NNNN/AAAA, 'continuo' PREFIXO-NNNNN (nunca recomeça) e 'dia' PREFIXO-AAAAMMDD-NNN (o antigo).
   * tipo 'proposta' (propostas solares e avulsas), 'contrato', 'os', 'compra' ou 'recibo'. A sequência continua da maior entre: o número já
   * reservado (em qualquer aparelho), o maior emitido no formato e — sem "próximo número" definido à mão — a quantidade de documentos
   * do período (ao trocar de formato, a numeração segue a contagem do ano em vez de voltar a 1).
   * o: {formato, empresa} para a prévia na tela de configurações.
   */
  Store.proximoNumero = function (dataISO, tipo, o) {
    o = o || {};
    const c = Store.config(), emp = o.empresa || c.empresa, t = TIPOS_NUM[tipo] || TIPOS_NUM.proposta;
    const tp = TIPOS_NUM[tipo] ? tipo : 'proposta';
    const dia = String(dataISO || U.todayISO()).replace(/-/g, '').slice(0, 8), ano = dia.slice(0, 4);
    const fmt = o.formato || emp.numeracao || 'ano', prefixo = prefixoNum(emp, tp);
    if (fmt === 'dia') {
      const chaveD = t.pre + dia, usadosD = [];
      t.cols.forEach(function (col) {
        Store.list(col).forEach(function (p) { const n = p.numero || ''; if (n.indexOf('-' + dia + '-') >= 0) usadosD.push(parseInt(n.split('-').pop(), 10) || 0); });
      });
      const sq = Math.max(c.seq[chaveD] || 0, usadosD.length ? Math.max.apply(null, usadosD) : 0) + 1;
      return { numero: Store.formatarNumero(prefixo, 'dia', dia, sq), dia: dia, seq: sq, chave: chaveD };
    }
    const chave = t.pre + (fmt === 'continuo' ? 'SEQ' : 'ANO:' + ano);
    const re = fmt === 'anoBarra' ? new RegExp('^' + escRe(prefixo) + '-(\\d+)/' + ano + '$')
      : (fmt === 'continuo' ? new RegExp('^' + escRe(prefixo) + '-(\\d+)$') : new RegExp('^' + escRe(prefixo) + '-' + ano + '-(\\d+)$'));
    let maior = 0, qtd = 0;
    t.cols.forEach(function (col) {
      Store.list(col).forEach(function (p) {
        const m = String(p.numero || '').match(re);
        if (m) maior = Math.max(maior, parseInt(m[1], 10) || 0);
        if (fmt === 'continuo' || String(p.data || '').slice(0, 4) === ano) qtd++;
      });
    });
    const manual = !!(c.seqManual && c.seqManual[chave]);
    const seq = Math.max(c.seq[chave] || 0, maior, manual ? 0 : qtd) + 1;
    return { numero: Store.formatarNumero(prefixo, fmt, dia, seq), dia: dia, seq: seq, chave: chave };
  };

  Store.reservarNumero = function (dia, seq, chave) {
    const c = configBruta();
    const k = chave || dia;
    c.seq[k] = Math.max(c.seq[k] || 0, seq);
    c.atualizadoEm = new Date().toISOString();
    gravar('config', c);
    avisar('aoSalvarConfig', c);
  };

  /**
   * Define o próximo número de um tipo no formato e no período atuais (Configurações › Empresa): a sequência passa a seguir este
   * número (não volta abaixo de um número já emitido no formato).
   */
  Store.definirProximo = function (tipo, proximo, o) {
    o = o || {};
    const n = Math.max(1, Math.round(U.num(proximo)));
    if (!isFinite(n)) return null;
    const c = configBruta(), emp = Object.assign({}, c.empresa || {}, o.empresa || {});
    const fmt = o.formato || emp.numeracao || 'ano';
    const ref = Store.proximoNumero(U.todayISO(), tipo, { formato: fmt, empresa: emp });
    c.seq = c.seq || {}; c.seqManual = c.seqManual || {};
    c.seq[ref.chave] = n - 1;
    if (fmt !== 'dia') c.seqManual[ref.chave] = true;
    c.atualizadoEm = new Date().toISOString();
    gravar('config', c);
    avisar('aoSalvarConfig', c);
    return Store.proximoNumero(U.todayISO(), tipo, { formato: fmt, empresa: emp });
  };

  Store.exportar = function () {
    const out = { app: 'gerador-propostas-solar', versao: VERSAO, exportadoEm: new Date().toISOString(), config: configBruta(), colecoes: {} };
    COLECOES.forEach(function (c) { out.colecoes[c] = Store.list(c); });
    return out;
  };

  Store.importar = function (dados) {
    if (!dados || dados.app !== 'gerador-propostas-solar' || !dados.colecoes) {
      throw new Error('Arquivo de backup inválido.');
    }
    if (dados.config) gravar('config', dados.config);
    COLECOES.forEach(function (c) {
      if (Array.isArray(dados.colecoes[c])) gravar('col.' + c, dados.colecoes[c]);
    });
    // backup de versão anterior: aplica as mesmas atualizações de base
    const vb = parseInt(dados.versao, 10) || 1;
    if (vb < VERSAO) Store.migrar(vb);
    else gravar('v', VERSAO);
    carimbarTudo();
    avisar('aoSubstituirTudo');
  };

  /**
   * Apaga os dados da empresa deste aparelho (outra pessoa entrou ou saiu limpando o aparelho): coleções vazias, sem os padrões,
   * para nada ser enviado à nuvem — os dados voltam pela sincronização, conforme o perfil de quem entrar.
   */
  Store.limparDados = function () {
    COLECOES.forEach(function (c) { gravar('col.' + c, []); });
    gravar('config', { seq: {} });
    gravar('sync.excluidos', {});
    gravar('v', VERSAO);
    if (App.Fotos && App.Fotos.limpar) App.Fotos.limpar();
  };

  Store.restaurarPadroes = function () {
    Store.semear();
    carimbarTudo();
    avisar('aoSubstituirTudo');
  };

  /** Importação e restauração substituem a base inteira: tudo passa a valer como a versão mais nova (inclusive na nuvem). */
  function carimbarTudo() {
    const ts = new Date().toISOString();
    COLECOES.forEach(function (col) {
      const lista = Store.list(col);
      lista.forEach(function (x) { x.atualizadoEm = ts; });
      gravar('col.' + col, lista);
    });
    const c = configBruta();
    c.atualizadoEm = ts;
    gravar('config', c);
    gravar('sync.excluidos', {});
  }

  Store.uso = function () {
    let total = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.indexOf(PREFIX) === 0) total += (localStorage.getItem(k) || '').length * 2;
      }
    } catch (e) { /* indisponível */ }
    return total;
  };

  Store.COLECOES = COLECOES;
  App.Store = Store;
})(window.App);
