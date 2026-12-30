/* Formulário da proposta: dados, dimensionamento On-Grid/Híbrido ao vivo, materiais, preço, pagamento e geração do .docx. */
(function (App) {
  'use strict';

  const U = App.U, UI = App.UI, S = App.Store, D = App.DEFAULTS, C = App.Calc;
  const h = U.h;

  UI.rota('/proposta/nova', function (cont, params, qs) { formulario(cont, null, qs); });
  UI.rota('/proposta/:id', function (cont, params, qs) { formulario(cont, params.id, qs); });

  function normalizar(p, ctx) {
    const base = C.novaProposta(ctx);
    // propostas gravadas antes do preço pela margem continuam com o valor informado (o total não muda ao abrir)
    if (p.precificacao === undefined) p.precificacao = 'informado';
    // propostas gravadas antes da lista de materiais CA continuam com o valor informado
    if (p.infraModo === undefined) p.infraModo = 'manual';
    // propostas gravadas antes da Tarifa Hora Certa, do ECR e do controle de injeção continuam sem eles (os números não mudam ao abrir)
    if (p.id) ['horaCerta', 'ecrModo', 'otimizacao'].forEach(function (k) { if (p[k] === undefined) p[k] = 'nao'; });
    Object.keys(base).forEach(function (k) {
      if (p[k] === undefined && k !== '_seq' && k !== 'numero') p[k] = U.clone(base[k]);
    });
    // premissas gravadas por versões anteriores são atualizadas antes de completar com as atuais (mesma regra do cálculo)
    p.premissas = Object.assign(U.clone(ctx.premissas), S.ajustarPremissas(U.clone(p.premissas || {})));
    p.premissas.hibrido = Object.assign(U.clone(ctx.premissas.hibrido), (p.premissas && p.premissas.hibrido) || {});
    p.premissas.armazenamento = Object.assign(U.clone(ctx.premissas.armazenamento || D.premissas.armazenamento), (p.premissas && p.premissas.armazenamento) || {});
    if (!Array.isArray(p.consumoMensal) || p.consumoMensal.length !== 12) p.consumoMensal = Array(12).fill('');
    if (!Array.isArray(p.cargas)) p.cargas = [];
    if (p.incluirProjetos === undefined) p.incluirProjetos = true;
    if (!Array.isArray(p.itens)) p.itens = [];
    // materiais das propostas avulsas que entraram sozinhos na lista: ficam só os do sistema
    p.itens = p.itens.filter(function (i) { return !C.itemDeAvulsa(i, ctx); });
    return p;
  }

  function assinaturaItens(itens) {
    return JSON.stringify((itens || []).map(function (i) { return [i.equipamentoId, i.descricao, i.qtd, i.unidade, i.precoUnit]; }));
  }

  function opcoesEquip(ctx, tipo, atual) {
    return ctx.equipamentos.filter(function (e) { return e.tipo === tipo && (e.ativo !== false || e.id === atual); })
      .sort(function (a, b) { return U.numOr(a.potencia || a.energia, 0) - U.numOr(b.potencia || b.energia, 0); })
      .map(function (e) { return { v: e.id, t: C.nomeEquip(e) + (U.num(e.preco) > 0 ? ' — ' + U.brl(e.preco) : '') }; });
  }

  function formulario(cont, id, qs) {
    let ctx = C.contexto();
    let p;
    if (id) {
      const salvo = S.get('propostas', id);
      if (!salvo) { UI.toast('Proposta não encontrada.', 'erro'); UI.ir('#/propostas'); return; }
      p = normalizar(U.clone(salvo), ctx);
    } else {
      p = C.novaProposta(ctx);
      p.itensSync = true;
      const sessao = App.Acesso.sessao();
      if (sessao && sessao.perfil !== 'tecnico' && App.Nuvem && App.Nuvem.configurada()) p.vendedor = { email: sessao.email, nome: sessao.nome };
      if (qs && qs.get('cliente')) p.clienteId = qs.get('cliente');
      if (qs && (qs.get('tipo') === 'hibrido' || qs.get('tipo') === 'offgrid')) p.tipoSistema = qs.get('tipo');
      // proposta a partir de um lead (Leads › Gerar proposta): o vínculo com o lead, o consumo, a ligação e a cidade
      const leadQs = qs && qs.get('lead') && App.Leads ? S.get('leads', qs.get('lead')) : null;
      if (leadQs) {
        const LD = App.Leads, cons = LD.num(leadQs.consumo) || LD.num(leadQs.estimativa && leadQs.estimativa.consumo);
        p.leadId = leadQs.id;
        if (cons > 0) { p.consumoModo = 'media'; p.consumoMedio = Math.round(cons); }
        if (leadQs.ligacao) p.ligacao = leadQs.ligacao;
        const locL = leadQs.cidade ? ctx.localidades.find(function (l) { return U.slug(l.cidade) === U.slug(leadQs.cidade) && (!leadQs.uf || l.uf === leadQs.uf); }) : null;
        if (locL) { p.localidadeId = locL.id; if (locL.concessionariaId) p.concessionariaId = locL.concessionariaId; }
      }
      if (p.tipoSistema === 'hibrido') p.cargas = U.clone(D.cargasExemplo);
      if (p.tipoSistema === 'offgrid') p.cargas = U.clone(D.cargasOffgridExemplo);
    }
    // proposta em aberto: custos dos materiais lançados por pedidos de compra depois da última gravação
    const resumoSalvo = id ? U.numOr((p.resumo || {}).total, 0) : 0;
    const custosNovos = id && ['aprovada', 'recusada'].indexOf(p.status) < 0 ? C.atualizarCustosProposta(p, ctx) : null;
    // proposta em aberto com kit salvo: o preço do kit mudou depois de aplicado → o valor do kit acompanha
    const kitNovo = id && ['aprovada', 'recusada'].indexOf(p.status) < 0 && App.Acesso.podeLer('kits') ? App.Kit.atualizarNaProposta(p, S.list('kits')) : null;
    const ehArm = function () { return p.tipoSistema === 'hibrido' || p.tipoSistema === 'bess' || p.tipoSistema === 'offgrid'; };
    const ehOg = function () { return p.tipoSistema === 'offgrid'; };
    const grupoA = function () { return App.Energia.modalidade(p.modalidade).grupo === 'A'; };
    const garantirCenarios = function () { p.cenarios = C.cenariosConfig(p); return p.cenarios; };
    let r = null;
    let sujo = !id;
    let inicial = null; // estado de uma proposta nova ainda não tocada
    let doTelhado = false; // o estudo do Telhado 3D acabou de entrar neste formulário
    const alterada = function () { return sujo && (p.id || inicial === null || JSON.stringify(p) !== inicial); };
    UI.guarda = function () { return !alterada() || confirm('A proposta tem alterações não salvas. Deseja sair mesmo assim?'); };
    window.onbeforeunload = function (e) { if (alterada() && document.body.contains(cont.firstChild)) { e.preventDefault(); e.returnValue = ''; } };

    const secoes = {};
    const infos = {};

    /* ---------------- cabeçalho */
    const subtitulo = h('p.sub');
    const btnSalvar = h('button.btn', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar');
    const btnPdf = h('button.btn.primario', { type: 'button', onclick: function () { gerar('pdf'); } }, '⬇ Proposta em PDF');
    const btnDocx = h('button.btn', { type: 'button', onclick: function () { gerar('docx'); } }, '⬇ Word (.docx)');
    const btnVer = h('button.btn', {
      type: 'button', onclick: function () {
        if (!p.clienteId) { UI.toast('Selecione o cliente.', 'erro'); return; }
        atualizar();
        App.Visualizar.abrir(function () { return App.Pdf.gerar(p, ctx); }, { titulo: 'Proposta ' + p.numero });
      }
    }, '👁 Visualizar');
    const btnEnviar = h('button.btn', {
      type: 'button', onclick: function () {
        if (!p.clienteId) { UI.toast('Selecione o cliente.', 'erro'); return; }
        atualizar();
        if ((sujo || !p.id) && !salvar(false)) return;
        App.enviarProposta(p, function () { salvar(false); desenhar('ident'); });
      }
    }, '📲 Enviar ao cliente');
    const titulo = h('h1', id ? 'Proposta ' + p.numero : 'Nova proposta');
    cont.appendChild(h('div.pagina-topo', h('div', titulo, subtitulo), h('div.acoes', btnSalvar, btnEnviar, btnVer, btnDocx, btnPdf)));

    const nav = h('nav.passos');
    const colForm = h('div.form-col');
    const resumo = h('aside.resumo-col');
    cont.appendChild(h('div.form-layout', h('div', nav, colForm), resumo));

    /** Rola até a seção sem deixar o título atrás da barra de seções, que fica fixa no topo em telas largas. */
    function irPara(el, modo) {
      el.style.scrollMarginTop = getComputedStyle(nav).position === 'sticky' ? nav.offsetHeight + 8 + 'px' : '';
      el.scrollIntoView({ behavior: modo || 'smooth', block: 'start' });
    }

    function secao(chave, tituloSec, construir, visivel) {
      const corpo = h('div.secao-corpo');
      const titulo = typeof tituloSec === 'function' ? tituloSec : function () { return tituloSec; };
      const h2 = h('h2', titulo());
      const el = h('section.card.secao#sec-' + chave, h2, corpo);
      secoes[chave] = { el: el, corpo: corpo, construir: construir, visivel: visivel, titulo: titulo, h2: h2 };
      colForm.appendChild(el);
      nav.appendChild(h('a', { href: 'javascript:void 0', 'data-sec': chave, onclick: function () { irPara(el); } }, titulo()));
    }

    function desenhar(chave) {
      const s = secoes[chave];
      const vis = !s.visivel || s.visivel();
      s.el.hidden = !vis;
      const link = nav.querySelector('[data-sec="' + chave + '"]');
      if (link) { link.hidden = !vis; link.textContent = s.titulo(); }
      s.h2.textContent = s.titulo();
      s.corpo.innerHTML = '';
      if (vis) s.construir(s.corpo);
    }

    function desenharTudo() { Object.keys(secoes).forEach(desenhar); }

    const atualizarDebounce = U.debounce(function () { atualizar(); }, 150);

    function mudou(k) {
      sujo = true;
      const reDesenho = {
        tipoSistema: ['sistema', 'telhado3d', 'hibrido', 'cenarios', 'materiais', 'ident', 'local', 'consumo', 'financeiro'], topologia: ['sistema', 'materiais'],
        ogDemanda: ['consumo'], ogCompararDiesel: ['financeiro'], ecrModo: ['financeiro'], detalheRegras: ['financeiro'], otimizacao: ['financeiro'], destinoCreditos: ['financeiro'], horaCerta: ['consumo'],
        localidadeId: ['local'], concessionariaId: ['local'], classe: ['local', 'consumo'],
        modalidade: ['local', 'consumo', 'cenarios'], bessComFV: ['sistema', 'telhado3d', 'cenarios', 'materiais'], sombraModo: ['telhado3d'],
        consumoModo: ['consumo'], clienteId: ['cliente'], precoModo: ['materiais'], kitManual: ['materiais'], data: ['ident'],
        precificacao: ['materiais'], instalacaoFaixa: ['materiais'], lucroModo: ['materiais'], infraModo: ['materiais'],
        'cenarios.ativo': ['cenarios']
      };
      if (k === 'localidadeId') {
        const loc = ctx.localidades.find(function (l) { return l.id === p.localidadeId; });
        if (loc && loc.concessionariaId) p.concessionariaId = loc.concessionariaId;
      }
      if (k === 'sombraModo' && p.telhado3d) p.telhado3d.semPagina = p.sombraModo === 'calculo';   // escolha de quem fez: o Telhado 3D respeita
      if (k === 'tipoSistema' || k === 'topologia') {
        p.inversorId = null;
        p.nInversores = '';
      }
      if (k === 'tipoSistema') {
        if (p.tipoSistema === 'hibrido' && !p.cargas.length) p.cargas = U.clone(D.cargasExemplo);
        // off-grid: horas de uso por dia (as cargas de exemplo do backup usam horas durante a falta de energia)
        if (p.tipoSistema === 'offgrid' && (!p.cargas.length || JSON.stringify(p.cargas) === JSON.stringify(D.cargasExemplo))) p.cargas = U.clone(D.cargasOffgridExemplo);
        if (p.cenarios) garantirCenarios();
      }
      if (k === 'modalidade') {
        if (grupoA()) {
          p.ligacao = 'tri';
          if (p.cenarios && p.cenarios.picos) p.cenarios.picos.ativo = true;
        }
      }
      if (/^cenarios\.\w+\.ativo$/.test(k)) k = 'cenarios.ativo';
      if (k === 'data' && !p.id) {
        const n = S.proximoNumero(p.data);
        p.numero = n.numero;
        p._seq = n;
      }
      if (k === 'clienteId') {
        const cli = ctx.clientes.find(function (c) { return c.id === p.clienteId; });
        if (cli && cli.cidade) {
          const loc = ctx.localidades.find(function (l) { return U.slug(l.cidade) === U.slug(cli.cidade) && (!cli.uf || l.uf === cli.uf); });
          if (loc && loc.id !== p.localidadeId) { p.localidadeId = loc.id; if (loc.concessionariaId) p.concessionariaId = loc.concessionariaId; desenhar('local'); }
        }
      }
      (reDesenho[k] || []).forEach(desenhar);
      if (reDesenho[k]) atualizar(); else atualizarDebounce();
    }

    /* ---------------- seção: identificação */
    secao('ident', 'Identificação', function (c) {
      const opcoesTipo = [['ongrid', 'On-Grid', 'Conectado à rede, sem baterias. Compensação de energia (Lei 14.300).'],
        ['hibrido', 'Híbrido', 'FV + inversor híbrido e baterias, ligado à rede: backup e uso estratégico da energia.'],
        ['offgrid', 'Off-Grid', 'Isolado da rede: módulos, inversor híbrido/off-grid e baterias atendem toda a demanda, com dias de autonomia.']];
      if (p.tipoSistema === 'bess') opcoesTipo.push(['bess', 'BESS (descontinuado)', 'Proposta antiga de armazenamento em gabinetes — novas propostas: Híbrido ou Off-Grid.']);
      const tipos = h('div.opcoes-cartao.tres',
        opcoesTipo.map(function (o) {
          return h('button.opcao' + (p.tipoSistema === o[0] ? '.ativa' : ''), {
            type: 'button', onclick: function () { if (p.tipoSistema !== o[0]) { p.tipoSistema = o[0]; mudou('tipoSistema'); } }
          }, h('strong', o[1]), h('small', o[2]));
        }));
      c.appendChild(h('div.campo', h('label', 'Tipo de sistema'), tipos));
      c.appendChild(UI.grade([
        { k: 'numero', label: 'Nº da proposta', readonly: true, help: p.id ? 'Gerado automaticamente.' : 'Automático — confirmado ao salvar.' },
        { k: 'data', label: 'Data de emissão', type: 'date' },
        { k: 'validadeDias', label: 'Validade', type: 'int', suffix: 'dias' },
        { k: 'status', label: 'Situação', type: 'select', options: D.STATUS.map(function (s) { return { v: s.id, t: s.label }; }),
          onChange: function (nv) { p.statusEm = ''; App.Crm.mudarStatus(p, nv); } } // data da aprovação/recusa para o dashboard
      ], p, mudou, 4));
      // vendedor responsável (comissões no financeiro): a equipe guardada neste aparelho e quem está usando
      const opVend = vendedores();
      if (opVend.length) {
        const est = { vendedor: p.vendedor ? p.vendedor.email : '' };
        c.appendChild(UI.grade([{
          k: 'vendedor', label: 'Vendedor (comissão)', type: 'select', cls: 'span2',
          options: [{ v: '', t: '— sem vendedor —' }].concat(opVend.map(function (v) { return { v: v.email, t: v.nome + (v.nome !== v.email ? ' — ' + v.email : '') }; })),
          onChange: function (nv) { const v = opVend.find(function (x) { return x.email === nv; }); p.vendedor = v ? { email: v.email, nome: v.nome } : null; }
        }], est, mudou, 4));
      }
    });

    /** Quem pode ser o vendedor da proposta: administradores e vendedores da equipe, quem está usando e o já escolhido. */
    function vendedores() {
      const lista = [];
      const add = function (email, nome) { if (email && !lista.some(function (x) { return x.email === email; })) lista.push({ email: email, nome: nome || email }); };
      const s = App.Acesso.sessao();
      if (s && s.perfil !== 'tecnico') add(s.email, s.nome);
      (App.Nuvem && App.Nuvem.equipeLocal ? App.Nuvem.equipeLocal() : []).forEach(function (m) { if (m.perfil !== 'tecnico' && m.ativo !== false) add(m.email, m.nome); });
      if (p.vendedor) add(p.vendedor.email, p.vendedor.nome);
      return lista;
    }

    /* ---------------- seção: cliente */
    secao('cliente', 'Cliente', function (c) {
      const clientes = ctx.clientes.slice().sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), 'pt-BR'); });
      const novo = h('button.btn.pequeno', {
        type: 'button', onclick: function () {
          const cli = { nome: '', documento: '', telefone: '', email: '', cep: '', endereco: '', numero: '', bairro: '', cidade: '', uf: '', observacoes: '' };
          const corpo = h('div');
          const red = function () { corpo.innerHTML = ''; corpo.appendChild(UI.grade(App.camposCliente(cli, red), cli, null, 2)); };
          red();
          UI.modal({
            titulo: 'Novo cliente', corpo: corpo, largo: true, acoes: [{ label: 'Cancelar' }, {
              label: 'Salvar cliente', primario: true, onClick: function () {
                if (!String(cli.nome || '').trim()) { UI.toast('Informe o nome do cliente.', 'erro'); return false; }
                S.save('clientes', cli);
                ctx = C.contexto();
                p.clienteId = cli.id;
                mudou('clienteId');
                UI.toast('Cliente cadastrado.', 'ok');
              }
            }]
          });
        }
      }, '+ Novo cliente');
      c.appendChild(h('div.linha-campo', UI.campo({
        k: 'clienteId', label: 'Cliente', type: 'select', required: true, cls: 'cresce',
        options: [{ v: '', t: '— selecione o cliente —' }].concat(clientes.map(function (x) { return { v: x.id, t: x.nome + (x.cidade ? ' — ' + x.cidade + (x.uf ? '/' + x.uf : '') : '') }; }))
      }, p, mudou), novo));
      const cli = ctx.clientes.find(function (x) { return x.id === p.clienteId; });
      if (cli) {
        const end = [cli.endereco, cli.numero, cli.bairro].filter(Boolean).join(', ');
        c.appendChild(h('div.ficha', [
          ['CPF/CNPJ', cli.documento], ['Telefone', cli.telefone], ['E-mail', cli.email],
          ['Endereço', end], ['Cidade/UF', [cli.cidade, cli.uf].filter(Boolean).join('/')]
        ].filter(function (x) { return x[1]; }).map(function (x) { return h('div', h('span', x[0]), h('strong', x[1])); })));
        c.appendChild(UI.grade([{ k: 'enderecoInstalacao', label: 'Endereço de instalação (se diferente do cadastro)', placeholder: end || 'Rua, número, bairro', cls: 'span2' }], p, mudou));
      }
    });

    /* ---------------- seção: local e tarifa */
    secao('local', function () { return ehOg() ? 'Local da instalação' : 'Local, concessionária e tarifa'; }, function (c) {
      const loc = ctx.localidades.find(function (l) { return l.id === p.localidadeId; });
      if (ehOg()) {
        // off-grid: sem a rede — só o local (irradiação e meses), a instalação elétrica e o telhado
        const phO = function (v) { return v != null && v !== '' ? String(v).replace('.', ',') : ''; };
        c.appendChild(UI.grade([
          { k: 'localidadeId', label: 'Cidade de instalação (irradiação)', type: 'select', required: true,
            options: [{ v: '', t: '— selecione —' }].concat(ctx.localidades.map(function (l) { return { v: l.id, t: l.cidade + '/' + l.uf + ' — HSP ' + U.fmtSmart(l.hsp, 2) }; })),
            help: 'O mês de menor sol (fatores mensais da localidade) define o gerador.' },
          { k: 'ligacao', label: 'Instalação elétrica (fases)', type: 'select', options: D.LIGACOES.map(function (x) { return { v: x.id, t: x.label }; }), help: 'Define as fases do inversor.' },
          { k: 'tensao', label: 'Tensão das cargas', type: 'select', options: D.TENSOES },
          { k: 'hsp', label: 'HSP', type: 'number', suffix: 'kWh/m²/dia', placeholder: loc ? phO(loc.hsp) : '' },
          { k: 'telhado', label: 'Tipo de telhado', type: 'select', options: D.TELHADOS },
          { k: 'telhadoDetalhe', label: 'Detalhe da fixação', placeholder: 'Ex.: parafuso estrutural' }
        ], p, mudou, 4));
        c.appendChild(h('p.ajuda-sec', 'Sistema isolado: sem concessionária, tarifa ou compensação de créditos. Toda a energia vem do gerador fotovoltaico e das baterias.'));
        return;
      }
      const conc = ctx.concessionarias.find(function (x) { return x.id === p.concessionariaId; });
      const classe = D.CLASSES.find(function (x) { return x.id === p.classe; }) || D.CLASSES[0];
      const mod = App.Energia.modalidade(p.modalidade);
      const ph = function (v) { return v != null && v !== '' ? String(v).replace('.', ',') : ''; };
      const cc = conc || {};
      const br = cc.branca || {}, vd = cc.verde || {}, az = cc.azul || {};
      const tarifaCampo = function (k, label, unid, padrao) {
        return { k: k, label: label, type: 'number', prefix: 'R$', suffix: unid || '/kWh', placeholder: ph(padrao) };
      };
      const tarifas = [];
      if (mod.id === 'conv') {
        tarifas.push(tarifaCampo('tarifa', 'Tarifa com impostos', '/kWh', cc.tarifas ? cc.tarifas[classe.tarifa] : ''));
      } else if (mod.id === 'branca') {
        tarifas.push(tarifaCampo('tarifaPonta', 'Tarifa ponta', '/kWh', br.ponta), tarifaCampo('tarifaIntermediario', 'Tarifa intermediária', '/kWh', br.intermediario),
          tarifaCampo('tarifaForaPonta', 'Tarifa fora de ponta', '/kWh', br.foraPonta));
      } else {
        const src = mod.id === 'verde' ? vd : az;
        tarifas.push(tarifaCampo('tarifaPonta', 'Energia na ponta', '/kWh', src.ponta), tarifaCampo('tarifaForaPonta', 'Energia fora de ponta', '/kWh', src.foraPonta));
        if (mod.id === 'verde') tarifas.push(tarifaCampo('tarifaDemanda', 'Demanda', '/kW', vd.demanda));
        else tarifas.push(tarifaCampo('tarifaDemandaPonta', 'Demanda na ponta', '/kW', az.demandaPonta), tarifaCampo('tarifaDemandaFP', 'Demanda fora de ponta', '/kW', az.demandaForaPonta));
      }
      c.appendChild(UI.grade([
        { k: 'localidadeId', label: 'Cidade de instalação (irradiação)', type: 'select', required: true,
          options: [{ v: '', t: '— selecione —' }].concat(ctx.localidades.map(function (l) { return { v: l.id, t: l.cidade + '/' + l.uf + ' — HSP ' + U.fmtSmart(l.hsp, 2) }; })),
          help: ctx.localidades.length ? null : 'Cadastre localidades em Cadastros › Localidades.' },
        { k: 'concessionariaId', label: 'Concessionária', type: 'select', options: [{ v: '', t: '—' }].concat(ctx.concessionarias.map(function (x) { return { v: x.id, t: x.nome }; })) },
        { k: 'modalidade', label: 'Grupo e modalidade tarifária', type: 'select', options: App.Energia.MODALIDADES.filter(function (m) { return !m.oculta; }).map(function (m) { return { v: m.id, t: 'Grupo ' + m.grupo + ' — ' + m.label }; }) },
        mod.grupo === 'A'
          ? { k: 'subgrupo', label: 'Subgrupo', type: 'select', options: D.SUBGRUPOS_A }
          : { k: 'classe', label: 'Classe de consumo', type: 'select', options: D.CLASSES.map(function (x) { return x.id; }) },
        mod.grupo === 'B' ? { k: 'ligacao', label: 'Tipo de ligação', type: 'select', options: D.LIGACOES.map(function (x) { return { v: x.id, t: x.label }; }) } : null,
        { k: 'tensao', label: 'Tensão de atendimento', type: 'select', options: mod.grupo === 'A' ? ['13,8 kV', '23 kV', '34,5 kV', '69 kV', '220/380 V'] : D.TENSOES },
        mod.grupo === 'B' ? { k: 'ligacaoConfirmar', label: 'Tipo de ligação a confirmar (premissa)', type: 'checkbox' } : null,
        { k: 'telhado', label: 'Tipo de telhado', type: 'select', options: D.TELHADOS },
        { k: 'telhadoDetalhe', label: 'Detalhe da fixação', placeholder: 'Ex.: parafuso estrutural' },
        { secao: 'Valores da fatura (deixe em branco para usar os cadastros)' }
      ].concat(tarifas, [
        { k: 'tusdFioB', label: 'TUSD Fio B', type: 'number', prefix: 'R$', suffix: '/kWh', placeholder: ph(cc.tusdFioB) },
        { k: 'cosip', label: 'COSIP', type: 'money', suffix: '/mês', placeholder: loc && loc.cosip != null ? ph(loc.cosip) : '' },
        { k: 'hsp', label: 'HSP', type: 'number', suffix: 'kWh/m²/dia', placeholder: loc ? ph(loc.hsp) : '' }
      ]), p, mudou, 4));
      if (mod.id !== 'conv' && cc.horarioPonta) c.appendChild(h('p.ajuda-sec', 'Horário de ponta da ' + (cc.nome || 'concessionária') + ': ' + cc.horarioPonta + ' (dias úteis).'));
    });

    /* ---------------- seção: consumo */
    secao('consumo', function () { return ehOg() ? 'Demanda de energia (cargas)' : 'Consumo de energia'; }, function (c) {
      if (ehOg()) {
        // off-grid: a demanda que o sistema precisa atender sozinho — pela lista de cargas ou pelo consumo mensal
        const porConsumo = p.ogDemanda === 'consumo';
        c.appendChild(UI.grade([
          { k: 'ogDemanda', label: 'Como informar a demanda', type: 'select', cls: 'span2',
            options: [{ v: 'cargas', t: 'Lista de cargas (potência × horas de uso por dia) — recomendado' }, { v: 'consumo', t: 'Consumo mensal (kWh) — média ou mês a mês' }] },
          { k: 'ogPotenciaSimultanea', label: 'Potência máxima simultânea', type: 'number', suffix: 'kW',
            help: porConsumo ? 'Obrigatória: a maior potência ligada ao mesmo tempo (define o inversor).' : 'Em branco = todas as cargas ligadas ao mesmo tempo.' },
          porConsumo ? { k: 'ogMaiorMotor', label: 'Maior motor (partida direta)', type: 'number', suffix: 'W', help: 'Bomba, geladeira, compressor: confere o pico de partida.' } : null
        ], p, mudou, 4));
        if (porConsumo) {
          c.appendChild(UI.grade([
            { k: 'consumoModo', label: 'Forma de informar', type: 'select', options: [{ v: 'media', t: 'Média mensal' }, { v: 'mensal', t: 'Mês a mês (12 meses)' }] },
            p.consumoModo === 'mensal' ? null : { k: 'consumoMedio', label: 'Consumo médio mensal', type: 'number', suffix: 'kWh/mês', required: true }
          ], p, mudou, 3));
          if (p.consumoModo === 'mensal') {
            const gO = h('div.meses');
            U.MESES.forEach(function (m, i) { gO.appendChild(UI.campo({ k: 'consumoMensal.' + i, label: m, type: 'number' }, p, mudou)); });
            c.appendChild(h('div.campo', h('label', 'Consumo por mês (kWh)'), gO));
          }
        } else {
          c.appendChild(h('p.ajuda-sec', 'Liste os equipamentos, a potência de cada um e por quantas horas ficam ligados por dia (a geladeira liga e desliga: cerca de 10 h de compressor em 24 h). ' +
            'Marque "Motor" em geladeira, freezer, bomba e ar-condicionado sem inverter (partida direta) para conferir o pico de partida do inversor.'));
          const edO = UI.editorLinhas(p.cargas, [
            { k: 'descricao', label: 'Carga', placeholder: 'Ex.: Geladeira' },
            { k: 'qtd', label: 'Qtd.', type: 'number', w: '80px' },
            { k: 'potencia', label: 'Potência (W)', type: 'number', w: '120px' },
            { k: 'horas', label: 'Uso por dia (h)', type: 'number', w: '130px' },
            { k: 'motor', label: 'Motor', type: 'checkbox', w: '70px' }
          ], function () { mudou('cargas'); }, '+ Adicionar carga', function () { return { descricao: '', qtd: 1, potencia: '', horas: '', motor: false }; });
          c.appendChild(edO);
          c.appendChild(h('button.btn.pequeno.link', {
            type: 'button', onclick: function () { p.cargas.splice(0, p.cargas.length); D.cargasOffgridExemplo.forEach(function (x) { p.cargas.push(U.clone(x)); }); edO.redesenhar(); mudou('cargas'); }
          }, 'Carregar cargas de exemplo'));
        }
        infos.consumo = h('div.info');
        c.appendChild(infos.consumo);
        return;
      }
      const mod = App.Energia.modalidade(p.modalidade);
      if (mod.id !== 'conv') {
        const kwh = function (k, label) { return { k: k, label: label, type: 'number', suffix: 'kWh/mês', required: true }; };
        const kw = function (k, label, help) { return { k: k, label: label, type: 'number', suffix: 'kW', help: help }; };
        const defs = [kwh('consumoPonta', 'Consumo na ponta (média)')];
        if (mod.id === 'branca') defs.push(kwh('consumoIntermediario', 'Consumo intermediário (média)'));
        defs.push(kwh('consumoForaPonta', 'Consumo fora de ponta (média)'));
        defs.push({ k: 'simultaneidade', label: 'Simultaneidade (autoconsumo direto)', type: 'pct', help: 'Parcela da geração consumida no momento; o restante é injetado na rede.' });
        if (mod.id === 'verde') {
          defs.push({ secao: 'Demanda (kW)' }, kw('demandaContratada', 'Demanda contratada'), kw('demandaMedida', 'Maior demanda medida', 'Em branco = igual à contratada.'));
        } else if (mod.id === 'azul') {
          defs.push({ secao: 'Demanda (kW)' }, kw('demandaContratadaPonta', 'Contratada na ponta'), kw('demandaMedidaPonta', 'Medida na ponta', 'Em branco = contratada.'),
            kw('demandaContratadaFP', 'Contratada fora de ponta'), kw('demandaMedidaFP', 'Medida fora de ponta', 'Em branco = contratada.'));
        }
        c.appendChild(UI.grade(defs, p, mudou, 4));
        infos.consumo = h('div.info');
        c.appendChild(infos.consumo);
        return;
      }
      c.appendChild(UI.grade([
        { k: 'consumoModo', label: 'Forma de informar', type: 'select', options: [{ v: 'media', t: 'Média mensal' }, { v: 'mensal', t: 'Histórico de 12 meses (fatura)' }] },
        p.consumoModo === 'mensal' ? null : { k: 'consumoMedio', label: 'Consumo médio mensal', type: 'number', suffix: 'kWh/mês', required: true },
        { k: 'simultaneidade', label: 'Simultaneidade (autoconsumo direto)', type: 'pct', help: 'Parcela da geração consumida no momento; o restante é injetado na rede.' }
      ], p, mudou, 3));
      if (p.consumoModo === 'mensal') {
        const g = h('div.meses');
        U.MESES.forEach(function (m, i) { g.appendChild(UI.campo({ k: 'consumoMensal.' + i, label: m, type: 'number' }, p, mudou)); });
        c.appendChild(h('div.campo', h('label', 'Consumo por mês (kWh)'), g));
      }
      // Tarifa Hora Certa (ANEEL): a partir de que ano a conta muda para a tarifa por horário e o consumo em cada posto
      if (!p.horaCerta) p.horaCerta = 'nao';
      const hcP = Object.assign({}, D.premissas.horaCerta, (S.config().premissas || {}).horaCerta || {});
      const clsHC = String(p.classe || '');
      const perfHC = /Rural/i.test(clsHC) ? [hcP.rurPonta, hcP.rurInter] : (/Residencial/i.test(clsHC) ? [hcP.resPonta, hcP.resInter] : [hcP.comPonta, hcP.comInter]);
      const comHC = p.horaCerta !== 'nao';
      c.appendChild(h('h4.secao-form', 'Tarifa Hora Certa (ANEEL)'));
      c.appendChild(h('p.ajuda-sec', 'REN ANEEL 1.192/2026: na baixa tensão, a energia fica mais cara na ponta (3 h no início da noite), intermediária na hora antes e na hora depois, ' +
        'e mais barata no resto do dia e nos fins de semana. Entrada automática por etapas — média a partir de ' + U.fmt(U.numOr(hcP.kwh1, 1800), 0) + ' kWh/mês em abril de ' + hcP.ano1 + ', ' +
        U.fmt(U.numOr(hcP.kwh2, 1000), 0) + ' em ' + hcP.ano2 + ' e ' + U.fmt(U.numOr(hcP.kwh3, 500), 0) + ' em ' + hcP.ano3 + '; com geração já ligada, conta a energia puxada da rede ou a injetada, ' +
        'e dá para ficar ' + U.fmt(U.numOr(hcP.planaAnos, 3), 0) + ' anos na tarifa plana temporária. A geração conectada a partir de ' + U.dataBR(hcP.corteNovasGD) +
        ' entra já, sem opção de saída. Os créditos do dia valem menos na ponta (relação da TE Energia) e o Fio B é cobrado por posto.'));
      c.appendChild(UI.grade([
        { k: 'horaCerta', label: 'Tarifa Hora Certa', type: 'select', cls: 'span2', options: [
          { v: 'auto', t: 'Automático (regras da ANEEL)' }, { v: 'sempre', t: 'Desde o início' }, { v: 'ano', t: 'A partir de um ano' }, { v: 'nao', t: 'Não considerar' }] },
        p.horaCerta === 'ano' ? { k: 'horaCertaAno', label: 'A partir de', type: 'int', suffix: '(ano)' } : null,
        p.horaCerta === 'auto' ? { k: 'horaCertaAmpliacao', label: 'Ampliação de usina já conectada', type: 'checkbox',
          help: 'A ampliação não conta como nova geração (REN ANEEL 1.192/2026): vale a regra da usina existente.' } : null,
        p.horaCerta === 'auto' ? { k: 'horaCertaConexao', label: 'Conexão prevista', type: 'date',
          help: 'Ligação do sistema pela distribuidora. Em branco = data da proposta + ' + U.fmt(U.numOr(hcP.diasConexao, 60), 0) + ' dias. A partir de ' + U.dataBR(hcP.corteNovasGD) + ', entra já na Hora Certa.' } : null,
        comHC ? { k: 'horaCertaPonta', label: 'Consumo na ponta', type: 'pct', suffix: '% do mês', placeholder: U.fmt(U.numOr(perfHC[0], 0.1) * 100, 1), help: 'Em branco = perfil médio da classe (ANEEL).' } : null,
        comHC ? { k: 'horaCertaInter', label: 'Consumo no intermediário', type: 'pct', suffix: '% do mês', placeholder: U.fmt(U.numOr(perfHC[1], 0.07) * 100, 1), help: 'Em branco = perfil médio da classe (ANEEL).' } : null
      ], p, mudou, 4));
      infos.consumo = h('div.info');
      c.appendChild(infos.consumo);
    });

    /* ---------------- seção: sistema FV */
    secao('sistema', 'Dimensionamento do sistema fotovoltaico', function (c) {
      if (p.tipoSistema === 'bess') {
        c.appendChild(UI.campo({ k: 'bessComFV', label: 'Incluir sistema fotovoltaico junto com o BESS', type: 'checkbox' }, p, mudou));
        if (p.bessComFV === false) {
          c.appendChild(h('p.ajuda-sec', 'Proposta somente de armazenamento: o BESS recarrega pela rede fora da ponta. Marque a opção acima para dimensionar também um gerador FV.'));
          infos.placeModulos = h('div'); infos.placeInv = h('div'); infos.sistema = h('div.info');
          return;
        }
      }
      infos.kit = h('div.kit-proposta');
      c.appendChild(infos.kit);
      pintarKit();
      const comBat = p.tipoSistema === 'hibrido' || p.tipoSistema === 'offgrid';
      const micro = !comBat && p.topologia === 'micro';
      const tipoInv = comBat ? 'hibrido' : (micro ? 'micro' : 'inversor');
      if (!comBat) {
        c.appendChild(h('div.campo', h('label', 'Tipo de inversor'), h('div.opcoes-cartao',
          [['string', 'Inversor string', 'Um ou mais inversores centrais; menor custo por kWp.'],
            ['micro', 'Microinversores', 'Um micro a cada 2–4 módulos: MPPT por módulo, sombreamento parcial e telhados com várias águas.']].map(function (o) {
            return h('button.opcao' + ((p.topologia || 'string') === o[0] ? '.ativa' : ''), {
              type: 'button', onclick: function () { if ((p.topologia || 'string') !== o[0]) { p.topologia = o[0]; mudou('topologia'); } }
            }, h('strong', o[1]), h('small', o[2]));
          }))));
      }
      infos.placeModulos = UI.campo({ k: 'nModulos', label: 'Quantidade de módulos', type: 'int', help: 'Em branco = quantidade sugerida.' }, p, mudou);
      infos.placeInv = UI.campo({ k: 'nInversores', label: micro ? 'Quantidade de microinversores' : 'Quantidade de inversores', type: 'int',
        help: micro ? 'Em branco = módulos ÷ entradas por micro.' : 'Em branco = automático.' }, p, mudou);
      c.appendChild(UI.grade([
        { k: 'moduloId', label: 'Módulo fotovoltaico', type: 'select', required: true, cls: 'span2',
          options: [{ v: '', t: '— selecione —' }].concat(opcoesEquip(ctx, 'modulo', p.moduloId)) },
        { el: infos.placeModulos },
        { k: 'inversorId', label: ehOg() ? 'Inversor híbrido / off-grid' : (tipoInv === 'hibrido' ? 'Inversor híbrido' : (micro ? 'Microinversor' : 'Inversor')), type: 'select', cls: 'span2',
          options: function () { return [{ v: '', t: ehOg() ? 'Automático (cargas e gerador)' : (micro ? 'Automático (compatível com o módulo)' : 'Automático (melhor FDG)') }].concat(opcoesEquip(ctx, tipoInv, p.inversorId)); } },
        { el: infos.placeInv },
        { k: 'premissas.pr', label: 'Performance Ratio (PR)', type: 'pct', suffix: '%', vazio: S.config().premissas.pr,
          help: 'Rendimento do sistema após as perdas (temperatura, sujeira, sombras, cabos e inversor). Usual 75–80%; em clima quente, 75–78%. ' +
            'Padrão das novas propostas: ' + U.fmtSmart(S.config().premissas.pr * 100, 1) + '% (Configurações › Premissas).' }
      ], p, mudou, 3));
      infos.sistema = h('div.info');
      c.appendChild(infos.sistema);
      // off-grid: gerador × demanda mês a mês
      infos.balanco = ehOg() ? h('div.og-balanco') : null;
      if (infos.balanco) c.appendChild(infos.balanco);
    });

    /* ---------------- seção: telhado em 3D e sombras (o estudo é feito na tela #/telhado/<proposta>) */
    secao('telhado3d', 'Telhado 3D e sombras', function (c) {
      const abrir3D = function () {
        atualizar();
        if ((sujo || !p.id) && !salvar(false)) return;
        UI.ir('#/telhado/' + p.id);
      };
      const est = p.telhado3d && p.telhado3d.res ? p.telhado3d : null, guardado = doTelhado ? null : App.Telhado.guardado(p.id);
      infos.telhado3d = est ? h('div.info') : null;
      if (guardado) c.appendChild(h('div.t3d-avisos', h('div.nota.aviso', h('p', 'O estudo que você fez neste aparelho em ' + guardado.quando + ' ainda não está na proposta.'),
        h('button.btn.pequeno' + (est ? '' : '.primario'), { type: 'button', onclick: abrir3D }, 'Abrir e usar na proposta'))));
      if (!est && guardado) return;
      if (!est) {
        c.appendChild(h('p.ajuda-sec', 'Monte o telhado com as árvores e os prédios em volta, veja as sombras do ano inteiro e ache o melhor lugar dos módulos. A perda por sombra entra na geração e na economia desta proposta.'));
        c.appendChild(h('div.acoes', h('button.btn.primario', { type: 'button', onclick: abrir3D }, '🏠 Abrir o Telhado 3D')));
        return;
      }
      infos.telhadoPR = h('p.ajuda-sec');
      infos.telhadoFora = h('p.nota.aviso', { hidden: true });
      c.appendChild(UI.grade([{ k: 'sombraModo', label: 'O estudo na proposta', type: 'select', cls: 'span2', help: 'A perda por sombra entra na geração e na economia com ou sem a página.',
        options: [{ v: 'pagina', t: 'Mostrar a página das sombras' }, { v: 'calculo', t: 'Só descontar a perda, sem a página' }, { v: 'nao', t: 'Não usar o estudo' }] }], p, mudou, 3));
      c.appendChild(infos.telhadoFora);
      c.appendChild(infos.telhado3d);
      c.appendChild(infos.telhadoPR);
      if (p.sombraModo !== 'nao') c.appendChild(UI.grade([{ k: 'premissas.sombraPR', label: 'Sombra já incluída no PR', type: 'pct', cls: 'span2',
        help: '0% quando o PR é de telhado sem sombra. O que estiver aqui sai do PR, para a sombra não ser descontada duas vezes.' }], p, mudou, 3));
      c.appendChild(h('div.acoes', h('button.btn.primario', { type: 'button', onclick: abrir3D }, '🏠 Abrir o Telhado 3D'),
        h('button.btn', { type: 'button', onclick: async function () {
          if (!await UI.confirmar('Retirar o estudo do telhado desta proposta? A geração volta a ser calculada sem ele.', 'Retirar', true)) return;
          p.telhado3d = null; p.sombraModo = 'nao';
          sujo = true; desenhar('telhado3d'); atualizar();
        } }, 'Retirar o estudo')));
    }, function () { return p.tipoSistema !== 'bess' || p.bessComFV !== false; });

    /** Resumo do estudo no formulário: a perda, a geração, a posição e o que mais faz sombra. */
    function resumoTelhado() {
      const est = p.telhado3d, T3 = App.Telhado, uso = r.telhado3d && !r.telhado3d.ignorado, t = uso ? r.telhado3d : C.calcular(Object.assign({}, p, { sombraModo: 'calculo' }), ctx).telhado3d;
      const quando = linhaInfo('Estudo', est.res.n + (est.res.n === 1 ? ' módulo' : ' módulos') + ', ' + U.dataBR(est.res.em));
      const fora = uso && p.sombraModo === 'pagina' && t.mudou.length;
      infos.telhadoPR.textContent = '';
      infos.telhadoFora.hidden = !fora;
      infos.telhadoFora.textContent = fora ? 'A página não sai por enquanto: o estudo ' + t.mudou.join('; ') + '. Abra o Telhado 3D e toque em "Usar na proposta".' : '';
      if (!t || t.ignorado) return [quando, linhaInfo('Situação', t ? 'Fora do cálculo: ' + t.ignorado : 'Fora do cálculo', 'alerta')];
      const ger = function (pr) { return U.fmt(r.kwp * r.hsp * 365 * pr / 12, 0); }, c = T3.culpados(est, r.micro).obst[0], pc = function (x) { return U.fmtSmart(x * 100, 1) + '%'; };
      infos.telhadoPR.textContent = 'PR de ' + pc(t.prBase) + ': ' + (t.sombraPR > 0 ? 'sem a sombra que ele já incluía, ' + pc(t.prSemSombra) + '; ' : '') + 'com o sol que os módulos aproveitam neste telhado (' + pc(t.fator) + '), ' + pc(t.pr) + '.';
      return [
        linhaInfo('Perda por sombra no ano', U.fmt(t.perda * 100, 1) + '%', uso ? 'destaque' : null),
        linhaInfo('Geração mensal', ger(t.pr) + ' kWh (sem o estudo: ' + ger(t.prBase) + ')'),
        linhaInfo('Rendimento (PR)', pc(t.prBase) + ' → ' + pc(t.pr)),
        linhaInfo('Lugar dos módulos', { melhor: 'O melhor do telhado', mao: 'Escolhido no desenho' }[est.arr] || 'No meio do telhado'),
        c && c.frac >= 0.0005 ? linhaInfo('O que mais faz sombra', T3.NOMES[c.tipo] + (c.hora ? ', ' + c.hora : '')) : null,
        quando, uso ? null : linhaInfo('Situação', 'Fora do cálculo', 'alerta')
      ].filter(Boolean);
    }

    /* ---------------- kit salvo (Cadastros › Kits) */
    const K = App.Kit;
    /** Bloco do kit no dimensionamento: o kit em uso com os avisos, ou os botões para usar um kit salvo e salvar esta proposta como kit. */
    function pintarKit() {
      const box = infos.kit;
      if (!box) return;
      box.replaceChildren();
      if (!App.Acesso.podeLer('kits')) return;
      const kits = S.list('kits');
      const k = p.kitId ? kits.find(function (x) { return x.id === p.kitId; }) : null;
      const acoes = [];
      if (k) {
        box.appendChild(h('div.kit-ativo', h('strong', '📦 ' + K.titulo(k.nome || p.kitNome)),
          h('small', [k.fornecedor, 'custo do kit ' + U.brl(K.custo(k)) + ' (kit fechado' + (U.num(k.frete) > 0 ? ' + frete' : '') + ')', K.textoValidade(k)].filter(Boolean).join(' · '))));
        if (kitNovo && sujo) box.appendChild(h('p.nota.ok', 'Kit atualizado: ' + U.brl(kitNovo.antes) + ' → ' + U.brl(kitNovo.depois) + ' (preço do kit salvo alterado). Salve para manter.'));
        const av = K.conferir(p, k, r, ctx.equipamentos);
        if (!p.kitManual) av.push({ tipo: 'aviso', texto: 'O preço está pela soma dos itens, não pelo valor do kit: use o kit de novo ou marque "Informar valor do kit manualmente".' });
        else if (Math.abs(U.numOr(p.kitValor, 0) - K.custo(k)) >= 0.005) av.push({ tipo: 'aviso', texto: 'Valor do kit na proposta (' + U.brl(U.numOr(p.kitValor, 0)) + ') diferente do kit salvo (' + U.brl(K.custo(k)) + ').' });
        if (av.length) box.appendChild(h('ul.alertas', av.map(function (a) { return h('li.' + (a.tipo === 'erro' ? 'erro' : 'aviso'), a.texto); })));
        acoes.push(h('button.btn.pequeno', { type: 'button', onclick: escolherKit }, '🔄 Trocar kit'));
        acoes.push(h('button.btn.pequeno', { type: 'button', onclick: function () { K.desvincular(p); sujo = true; pintarKit(); desenhar('materiais'); UI.toast('Kit desvinculado: a proposta mantém os equipamentos e o valor.', 'ok'); } }, 'Desvincular'));
        if (p.id && p.status === 'aprovada' && App.Acesso.podeLer('compras')) {
          const ped = S.list('compras').find(function (x) { return x.kitId && x.propostaId === p.id && x.situacao !== 'cancelado'; });
          acoes.push(ped ? h('a.btn.pequeno', { href: '#/compra/' + ped.id }, '🛒 Pedido do kit ' + (ped.numero || ''))
            : h('a.btn.pequeno.primario.btn-pedido-kit', { href: '#/compra/nova?kit=' + k.id + '&proposta=' + p.id }, '🛒 Gerar pedido de compra do kit'));
        }
      } else {
        if (p.kitId) box.appendChild(h('p.nota.aviso', 'O kit salvo desta proposta ("' + (p.kitNome || '') + '") foi excluído: o valor do kit continua o informado.'));
        const ativos = kits.filter(function (x) { return x.ativo !== false; }).length;
        acoes.push(h('button.btn.pequeno.primario.btn-usar-kit', { type: 'button', disabled: !ativos, title: ativos ? '' : 'Nenhum kit salvo: cadastre em Cadastros › Kits fotovoltaicos', onclick: escolherKit },
          '📦 Usar kit salvo' + (ativos ? ' (' + ativos + ')' : '')));
        if (p.kitId) acoes.push(h('button.btn.pequeno', { type: 'button', onclick: function () { K.desvincular(p); sujo = true; pintarKit(); } }, 'Desvincular'));
      }
      if (App.Acesso.podeGravar('kits')) acoes.push(h('button.btn.pequeno.btn-salvar-kit', { type: 'button', onclick: salvarComoKit }, '💾 Salvar como kit'));
      box.appendChild(h('div.kit-acoes', acoes));
    }

    /** Lista dos kits: do mesmo tipo primeiro e, dentro do tipo, os de potência mais próxima da necessária. */
    function escolherKit() {
      const lista = K.sugerir(S.list('kits'), p, r, ctx.equipamentos);
      if (!lista.length) { UI.toast('Nenhum kit salvo. Cadastre em Cadastros › Kits fotovoltaicos.', 'erro'); return; }
      const alvo = r && r.kwpNecessario > 0 ? r.kwpNecessario : 0;
      let fechar = null;
      const itens = lista.map(function (s) {
        const k = s.kit;
        return h('button.kit-opcao' + (s.mesmoTipo ? '' : '.outro-tipo') + (k.id === p.kitId ? '.atual' : ''), {
          type: 'button', onclick: function () { if (fechar) fechar(); usarKit(k); }
        },
        h('span.kit-opcao-topo', h('strong', k.nome || '(sem nome)'), s.proximo ? UI.badge('Potência próxima', 'ok') : null,
          !s.mesmoTipo ? UI.badge(K.rotulo(k.tipo), 'cinza') : null, App.Kits.badgeValidade(k), k.id === p.kitId ? UI.badge('Em uso', 'azul') : null),
        h('small', [k.fornecedor, s.kwp > 0 ? U.fmtSmart(s.kwp, 2) + ' kWp' + (s.dif != null ? ' (' + (s.dif > 0 ? '+' : '') + Math.round(s.dif * 100) + '% da necessária)' : '') : '',
          'custo ' + U.brl(K.custo(k))].filter(Boolean).join(' · ')),
        h('small.mini', K.composicao(k, ctx.equipamentos)));
      });
      fechar = UI.modal({
        titulo: 'Usar kit salvo', largo: true,
        corpo: h('div', h('p.ajuda-sec', alvo ? 'Necessário pelo dimensionamento: ' + U.fmtSmart(alvo, 2) + ' kWp. Os kits do mesmo tipo (' + K.rotulo(K.tipoProposta(p)).toLowerCase() + ') e de potência mais próxima aparecem primeiro.'
          : 'Informe o consumo para os kits de potência mais próxima aparecerem primeiro.'), h('div.lista-kits', itens)),
        acoes: [{ label: 'Cancelar' }]
      });
    }

    async function usarKit(k) {
      const v = K.validade(k);
      if (v.estado === 'vencida' && !(await UI.confirmar('A cotação do kit "' + k.nome + '" venceu em ' + U.dataBR(k.validade) + '. Usar mesmo assim? Confirme o preço com o fornecedor.', 'Usar o kit'))) return;
      const res = K.aplicar(p, k, ctx.equipamentos);
      sujo = true;
      desenhar('sistema');
      desenhar('materiais');
      atualizar();
      UI.toast('Kit "' + k.nome + '" na proposta: equipamentos, quantidades e valor do kit (' + U.brl(K.custo(k)) + ').' + (res.avisos.length ? ' ' + res.avisos.join(' ') : ''), res.avisos.length ? 'info' : 'ok');
    }

    function salvarComoKit() {
      if (!r || !r.modulo || !(r.nModulos > 0)) { UI.toast('Escolha o módulo e dimensione o sistema antes de salvar como kit.', 'erro'); return; }
      App.Kits.abrirForm(K.deProposta(p, r, ctx.equipamentos), function (salvo) {
        Object.assign(p, { kitId: salvo.id, kitNome: salvo.nome, kitManual: true, kitValor: K.custo(salvo), kitAplicadoEm: new Date().toISOString() });
        sujo = true;
        desenhar('materiais');
        atualizar();
        UI.toast('Kit "' + salvo.nome + '" salvo em Cadastros › Kits e ligado a esta proposta.', 'ok');
      }, { titulo: 'Salvar esta proposta como kit' });
    }

    /* ---------------- seção: armazenamento */
    secao('hibrido', function () { return ehOg() ? 'Baterias e autonomia' : 'Armazenamento — equipamento e cargas críticas'; }, function (c) {
      if (ehOg()) {
        const og = (p.premissas && p.premissas.offgrid) || D.premissas.offgrid;
        const phN = function (v) { return v != null && v !== '' ? String(v).replace('.', ',') : ''; };
        c.appendChild(UI.grade([
          { k: 'bateriaId', label: 'Bateria', type: 'select', cls: 'span2',
            options: [{ v: '', t: 'Primeira bateria ativa compatível' }].concat(opcoesEquip(ctx, 'bateria', p.bateriaId)) },
          { k: 'dod', label: 'DoD (profundidade de descarga)', type: 'number', suffix: '%', help: 'Em branco = DoD da bateria (lítio 80–95%; chumbo-ácido ~50%).' },
          { k: 'instalArmValor', label: 'Instalação das baterias', type: 'money',
            help: 'Em branco = ' + U.fmtSmart((p.premissas.armazenamento || D.premissas.armazenamento).instalPct * 100, 1) + '% do valor das baterias.' },
          { k: 'ogAutonomiaDias', label: 'Dias de autonomia', type: 'number', suffix: 'dias', placeholder: phN(og.autonomiaDias),
            help: 'Dias sem sol atendidos só pelas baterias (lítio e boa insolação: 2; carga crítica ou chumbo-ácido: 3–5).' },
          { k: 'ogBaterias', label: 'Quantidade de baterias', type: 'int', help: 'Em branco = pela autonomia e pela potência das cargas.' },
          { k: 'ogMargem', label: 'Margem do gerador (mês crítico)', type: 'number', placeholder: phN(og.margemGerador),
            help: 'Gerador ÷ demanda no pior mês: 1,1–1,2 (cargas comuns); 1,3–1,4 (cargas críticas).' },
          { k: 'ogFatorTemperatura', label: 'Fator de temperatura do banco', type: 'number', placeholder: phN(og.fatorTemperatura),
            help: 'Capacidade disponível no local (lítio em abrigo: 1,0; chumbo-ácido no frio: 0,8–0,9).' }
        ], p, mudou, 4));
        infos.hibrido = h('div.info');
        c.appendChild(infos.hibrido);
        return;
      }
      const bess = p.tipoSistema === 'bess';
      c.appendChild(UI.grade([
        bess
          ? { k: 'bessId', label: 'Equipamento BESS (gabinete)', type: 'select', cls: 'span2',
            options: [{ v: '', t: 'Primeiro BESS ativo do catálogo' }].concat(opcoesEquip(ctx, 'bess', p.bessId)) }
          : { k: 'bateriaId', label: 'Bateria', type: 'select', cls: 'span2',
            options: [{ v: '', t: 'Primeira bateria ativa do catálogo' }].concat(opcoesEquip(ctx, 'bateria', p.bateriaId)) },
        { k: 'dod', label: 'DoD (profundidade de descarga)', type: 'number', suffix: '%', help: 'Em branco = DoD do equipamento.' },
        { k: 'instalArmValor', label: 'Instalação e integração do armazenamento', type: 'money',
          help: 'Em branco = ' + U.fmtSmart((p.premissas.armazenamento || D.premissas.armazenamento).instalPct * 100, 1) + '% do valor do equipamento.' }
      ], p, mudou, 4));
      c.appendChild(h('h4.secao-form', 'Cargas críticas (usadas no cenário de backup)'));
      c.appendChild(h('p.ajuda-sec', 'Liste os equipamentos que devem funcionar durante a falta de energia e por quantas horas cada um será usado nesse período. ' +
        'Marque "Motor" em geladeira, freezer, bomba e ar-condicionado sem inverter (partida direta) para conferir o pico de partida.'));
      const ed = UI.editorLinhas(p.cargas, [
        { k: 'descricao', label: 'Carga crítica', placeholder: 'Ex.: Geladeira' },
        { k: 'qtd', label: 'Qtd.', type: 'number', w: '80px' },
        { k: 'potencia', label: 'Potência (W)', type: 'number', w: '120px' },
        { k: 'horas', label: 'Uso no backup (h)', type: 'number', w: '140px' },
        { k: 'motor', label: 'Motor', type: 'checkbox', w: '70px' }
      ], function () { mudou('cargas'); }, '+ Adicionar carga', function () { return { descricao: '', qtd: 1, potencia: '', horas: '', motor: false }; });
      c.appendChild(ed);
      c.appendChild(h('button.btn.pequeno.link', {
        type: 'button', onclick: function () { p.cargas.splice(0, p.cargas.length); D.cargasExemplo.forEach(function (x) { p.cargas.push(U.clone(x)); }); ed.redesenhar(); mudou('cargas'); }
      }, 'Carregar cargas de exemplo'));
      c.appendChild(UI.grade([{ k: 'autonomiaHoras', label: 'Autonomia desejada', type: 'number', suffix: 'h' }], p, mudou, 4));
      infos.hibrido = h('div.info');
      c.appendChild(infos.hibrido);
    }, ehArm);

    /* ---------------- seção: cenários */
    secao('cenarios', 'Cenários e recomendação', function (c) {
      const cfg = garantirCenarios();
      const mod = App.Energia.modalidade(p.modalidade);
      c.appendChild(h('p.ajuda-sec', 'Compare até 4 formas de usar o sistema na mesma proposta. A plataforma calcula investimento, economia, payback, VPL e TIR de cada uma e indica a alternativa que faz mais sentido para o cliente.'));
      c.appendChild(UI.grade([
        { k: 'objetivo', label: 'Objetivo principal do cliente', type: 'select', cls: 'span2', options: D.OBJETIVOS.map(function (o) { return { v: o.id, t: o.label }; }) },
        { k: 'cenarioEscolhido', label: 'Cenário detalhado na proposta', type: 'select', cls: 'span2',
          options: [{ v: 'auto', t: 'Automático — o recomendado' }].concat(App.Energia.CENARIOS.map(function (x) { return { v: x.id, t: App.Energia.rotuloCenario(x, mod.id).nome }; })) }
      ], p, mudou, 4));
      const grade = h('div.cenarios-grade');
      App.Energia.CENARIOS.forEach(function (def) {
        const cc = cfg[def.id];
        const rot = App.Energia.rotuloCenario(def, mod.id);
        const base = 'cenarios.' + def.id + '.';
        const campos = [{ k: base + 'ativo', label: 'Avaliar este cenário', type: 'checkbox' }];
        if (def.armazenamento) {
          if (p.tipoSistema !== 'bess' || p.bessComFV !== false) campos.push({ k: base + 'incluirFV', label: 'Incluir o sistema FV', type: 'checkbox' });
          campos.push({ k: base + 'n', label: p.tipoSistema === 'bess' ? 'Gabinetes BESS' : 'Baterias', type: 'int',
            help: def.id === 'ponta' && mod.id === 'conv' ? 'Em branco = o mesmo banco do backup.' : 'Em branco = dimensionamento automático.' });
        }
        if (def.id === 'backup') {
          campos.push({ k: base + 'horasFaltaAno', label: 'Horas sem energia por ano', type: 'number', suffix: 'h/ano', help: 'Opcional — para valorar o backup.' },
            { k: base + 'custoHoraFalta', label: 'Prejuízo por hora sem energia', type: 'money', suffix: '/h' });
        }
        if (def.id === 'picos') {
          campos.push({ k: base + 'reducaoKW', label: 'Redução de demanda', type: 'number', suffix: 'kW',
            help: 'Em branco = ' + U.fmtSmart((p.premissas.armazenamento || D.premissas.armazenamento).reducaoDemandaPct * 100, 1) + '% da demanda medida.' },
          { k: base + 'duracaoH', label: 'Duração do pico', type: 'number', suffix: 'h', placeholder: String((p.premissas.armazenamento || D.premissas.armazenamento).duracaoPonta) });
          if (mod.id === 'azul') campos.push({ k: base + 'posto', label: 'Posto do pico', type: 'select', options: [{ v: '', t: 'Ponta' }, { v: 'foraPonta', t: 'Fora de ponta' }] });
          if (mod.id === 'verde') campos.push({ k: base + 'posto', label: 'Horário do pico', type: 'select', options: [{ v: '', t: 'Fora de ponta (comercial)' }, { v: 'ponta', t: 'Na ponta' }] });
          campos.push({ k: base + 'readequar', label: 'Readequar a demanda contratada', type: 'checkbox' });
        }
        const card = h('div.cenario-card' + (cc.ativo ? '' : '.inativo'), { 'data-cenario': def.id },
          h('div.cenario-topo', h('strong', rot.nome), h('span.cenario-selo')),
          h('p.ajuda-sec', rot.descricao),
          UI.grade(campos, p, mudou, 1));
        grade.appendChild(card);
      });
      c.appendChild(grade);
      infos.cenarios = h('div.comparativo');
      c.appendChild(infos.cenarios);
    }, function () { return ehArm() && !ehOg(); });

    /* ---------------- seção: materiais e preço */
    let corpoItens = null;
    secao('materiais', 'Materiais e composição do preço', function (c) {
      c.appendChild(UI.campo({
        k: 'itensSync', label: 'Atualizar a lista automaticamente conforme o dimensionamento (mantém preços editados)', type: 'checkbox',
        onChange: function (v) { if (v) atualizar(true); }
      }, p, function () { sujo = true; }));
      corpoItens = h('div');
      c.appendChild(corpoItens);
      desenharItens();

      c.appendChild(h('h4.secao-form', 'Composição do preço'));
      if (p.tipoSistema === 'bess' && p.bessComFV === false) {
        c.appendChild(h('p.ajuda-sec', 'Sem sistema FV: o custo de cada cenário é o equipamento de armazenamento + a instalação (seção Armazenamento)' +
          (p.precificacao === 'margem' ? '; lucro e comissão incidem sobre o valor final.' : '.')));
        if (p.precificacao === 'margem') composicaoMargem(c, true);
        infos.preco = h('div.info');
        c.appendChild(infos.preco);
        return;
      }
      if (p.precificacao === 'margem') {
        composicaoMargem(c);
        infos.preco = h('div.info');
        c.appendChild(infos.preco);
        return;
      }
      // proposta antiga: preço informado (valor total ou itens separados), mantido até ser convertida
      c.appendChild(h('div.card.dica',
        h('p', 'Esta proposta usa o cálculo de preço anterior (valor total informado). As novas usam instalação por módulo + lucro + comissão sobre o valor final.'),
        h('button.btn.pequeno', {
          type: 'button', onclick: async function () {
            if (!(await UI.confirmar('Passar esta proposta para o novo cálculo de preço? O valor final passa a ser kit + instalação por módulo + infraestrutura + outros valores, com lucro e comissão em % do valor final — o total vai mudar.', 'Converter'))) return;
            const pp = (p.premissas && p.premissas.preco) || D.premissas.preco;
            Object.assign(p, { precificacao: 'margem', instalacaoFaixa: 1, lucroModo: 'pct', lucroPct: pp.lucroPct, lucroValor: '', comissaoPct: pp.comissaoPct });
            mudou('precificacao');
          }
        }, 'Usar o novo cálculo')));
      if (ehArm()) c.appendChild(h('p.ajuda-sec', 'Informe aqui o preço do sistema fotovoltaico. O armazenamento (equipamento + instalação) é somado automaticamente em cada cenário.'));
      const modos = h('div.opcoes-cartao.compacto', [
        ['composto', 'Valor total', 'Informe o preço final; a mão de obra é calculada (total − kit − infraestrutura − outros valores).'],
        ['separado', 'Itens separados', 'Informe a mão de obra; o total é a soma de kit + infraestrutura + mão de obra + outros valores.']
      ].map(function (o) {
        return h('button.opcao' + (p.precoModo === o[0] ? '.ativa' : ''), {
          type: 'button', onclick: function () { if (p.precoModo !== o[0]) { p.precoModo = o[0]; mudou('precoModo'); } }
        }, h('strong', o[1]), h('small', o[2]));
      }));
      c.appendChild(modos);
      c.appendChild(UI.grade([
        { k: 'kitManual', label: 'Informar valor do kit manualmente (cotação do distribuidor)', type: 'checkbox', cls: 'span2' },
        p.kitManual ? { k: 'kitValor', label: 'Valor do kit fotovoltaico', type: 'money', help: p.kitId ? '📦 Do kit salvo "' + (p.kitNome || '') + '" (kit fechado + frete).' : null } : null,
        p.precoModo === 'separado'
          ? { k: 'maoObraValor', label: 'Mão de obra + projeto + homologação', type: 'money', required: true, help: 'Inclui a comissão, se houver.' }
          : { k: 'valorTotal', label: ehArm() ? 'Valor do sistema FV (sem armazenamento)' : 'Valor total da proposta', type: 'money', required: true },
        { k: 'comissaoValor', label: 'Valor da comissão', type: 'money', help: 'Faz parte da mão de obra. Não aparece na proposta — uso gerencial.' },
        { k: 'outrosValor', label: 'Outros valores', type: 'money', help: 'Somado ao preço; na proposta entra no valor final.' },
        { k: 'outrosDescricao', label: 'Descrição dos outros valores', placeholder: 'Ex.: adequação do padrão de entrada, frete…' }
      ], p, mudou, 3));
      blocoInfra(c);
      infos.preco = h('div.info');
      c.appendChild(infos.preco);
    });

    /** Preço pela margem: custos (kit, instalação por módulo, infraestrutura, outros) + lucro + comissão em % do valor final. */
    function composicaoMargem(c, soArmazenamento) {
      const pp = Object.assign({}, D.premissas.preco, (p.premissas && p.premissas.preco) || {});
      if (!soArmazenamento) custosMargem(c, pp);
      lucroComissao(c, soArmazenamento);
    }

    function custosMargem(c, pp) {
      if (ehArm()) c.appendChild(h('p.ajuda-sec', 'O armazenamento (equipamento + instalação) entra no custo de cada cenário; lucro e comissão incidem sobre o valor final do cenário.'));
      c.appendChild(h('h5.sub-preco', '1. Custos'));
      c.appendChild(UI.grade([
        { k: 'kitManual', label: 'Informar valor do kit manualmente (cotação do distribuidor)', type: 'checkbox', cls: 'span2' },
        p.kitManual ? { k: 'kitValor', label: 'Valor do kit fotovoltaico', type: 'money', help: p.kitId ? '📦 Do kit salvo "' + (p.kitNome || '') + '" (kit fechado + frete).' : null } : null
      ], p, mudou, 3));
      const faixa = C.faixaInstalacao(p.instalacaoFaixa);
      const v1 = C.valorFaixaInstalacao(pp, 1);
      c.appendChild(h('p.rotulo-campo', 'Instalação por módulo'));
      // três cartões na ordem do valor; "R$" preso ao número para não quebrar a linha no cartão estreito
      const brl = function (v) { return U.brl(v).replace(/R\$\s/, 'R$\u00a0'); };
      c.appendChild(h('div.opcoes-cartao.compacto.tres', C.faixasInstalacao(pp).map(function (f) {
        const dif = f.valor - v1;
        return [f.faixa, 'Faixa ' + f.faixa + ' — ' + brl(f.valor), 'por módulo · ' + (f.faixa === 1 ? 'automática (padrão)'
          : dif > 0 ? '+ ' + brl(dif) + ' sobre a faixa 1' : 'escolha conforme a instalação')];
      }).map(function (o) {
        return h('button.opcao' + (faixa === o[0] ? '.ativa' : ''), {
          type: 'button', onclick: function () { if (faixa !== o[0]) { p.instalacaoFaixa = o[0]; mudou('instalacaoFaixa'); } }
        }, h('strong', o[1]), h('small', o[2]));
      })));
      blocoInfra(c);
      c.appendChild(UI.grade([
        { k: 'outrosValor', label: 'Outros valores', type: 'money', help: 'Somado ao preço; na proposta entra no valor final.' },
        { k: 'outrosDescricao', label: 'Descrição dos outros valores', placeholder: 'Ex.: adequação do padrão de entrada, frete…', cls: 'span2' }
      ], p, mudou, 3));
    }

    /**
     * Infraestrutura elétrica CA: lista de materiais CA da obra (custo do cadastro, vindo dos pedidos de compra, × quantidade),
     * que dá o valor do campo, ou o valor informado direto.
     */
    function blocoInfra(c) {
      const lista = p.infraModo === 'lista';
      if (!Array.isArray(p.materiaisCA)) p.materiaisCA = [];
      const box = h('div.bloco-infra');
      box.appendChild(h('p.rotulo-campo', 'Infraestrutura elétrica CA'));
      if (custosNovos && sujo) {
        box.appendChild(h('p.nota.ok', 'Custos atualizados pelos pedidos de compra ao abrir a proposta (' + custosNovos.n + (custosNovos.n === 1 ? ' material' : ' materiais') + ')' +
          (Math.abs(custosNovos.infraDepois - custosNovos.infraAntes) >= 0.01 ? ' — infraestrutura CA de ' + U.brl(custosNovos.infraAntes) + ' para ' + U.brl(custosNovos.infraDepois) : '') + '. Salve para manter.'));
      }
      box.appendChild(h('div.opcoes-cartao.compacto', [
        ['lista', 'Lista de materiais CA', 'Quadro, DPS, disjuntores, cabos e eletrodutos da obra — o valor é a soma da lista'],
        ['manual', 'Valor informado', 'Digite o valor direto, sem lista']
      ].map(function (o) {
        return h('button.opcao' + (p.infraModo === o[0] ? '.ativa' : ''), {
          type: 'button', onclick: async function () {
            if (p.infraModo === o[0]) return;
            const informado = U.numOr(p.infraValor, 0);
            if (o[0] === 'lista' && informado > 0 && Math.abs(informado - C.totalMateriaisCA(p.materiaisCA)) > 0.005 &&
              !(await UI.confirmar('O valor informado (' + U.brl(informado) + ') passa a ser a soma da lista de materiais CA (' + U.brl(C.totalMateriaisCA(p.materiaisCA)) + '). Continuar?', 'Usar a lista'))) return;
            p.infraModo = o[0];
            // o valor informado começa pelo total da lista (que acompanha cada alteração)
            if (o[0] === 'lista') p.infraValor = C.totalMateriaisCA(p.materiaisCA);
            mudou('infraModo');
          }
        }, h('strong', o[1]), h('small', o[2]));
      })));
      if (lista) {
        const fontes = App.Materiais.fontes(S.list('propostas'), S.list('instalacoes'), p.id);
        const aposMudar = function () { ed.redesenhar(); alterouLista(); };
        const botoes = [];
        if (App.Acesso.podeLer('compras')) {
          botoes.push(h('button.btn.pequeno', {
            type: 'button', title: 'Preenche a lista com os itens dos pedidos de compra ligados a esta proposta ou à obra dela, pelo custo final de cada item',
            onclick: function () {
              const pedidos = App.Materiais.pedidosDaProposta(p, S.list('compras'), S.list('instalacoes'));
              if (pedidos.length) listaDoPedido(pedidos, aposMudar);
              else UI.toast(p.id ? 'Nenhum pedido de compra ligado a esta proposta ou à obra dela. No pedido de compra, escolha a obra ou a proposta.' : 'Salve a proposta e ligue o pedido de compra a ela ou à obra.', 'aviso');
            }
          }, '🧾 Atualizar pelo pedido de compra da obra'));
        }
        if (fontes.length) botoes.push(h('button.btn.pequeno', { type: 'button', onclick: function () { copiarLista(fontes, aposMudar); } }, '📋 Copiar de outra obra ou proposta'));
        const ed = App.Materiais.editor(p.materiaisCA, {
          equipamentos: ctx.equipamentos, modo: 'proposta',
          vazio: 'Monte a lista com os materiais CA desta obra. O custo de cada material vem do cadastro (última compra lançada pelos pedidos de compra); dá para digitar o que não estiver cadastrado.',
          botoes: botoes.length ? botoes : null
        }, alterouLista);
        box.appendChild(ed);
      } else {
        box.appendChild(UI.grade([
          { k: 'infraValor', label: 'Valor da infraestrutura elétrica CA', type: 'money', help: 'Lance o valor desta obra (DPS, disjuntores, quadro, aterramento).' }
        ], p, mudou, 3));
      }
      box.appendChild(UI.grade([{ k: 'infraDescricao', label: 'Descrição da infraestrutura CA (contrato)', cls: 'span2' }], p, mudou, 3));
      c.appendChild(box);
    }

    function alterouLista() {
      p.infraValor = C.totalMateriaisCA(p.materiaisCA);
      mudou('materiaisCA');
    }

    /** Copia a lista de materiais CA do consumo real de uma obra ou de outra proposta (custos atuais do cadastro). */
    function copiarLista(fontes, aoCopiar) {
      const est = { fonte: fontes[0].id };
      const corpo = h('div',
        h('p.ajuda-sec', 'O consumo real das obras (materiais usados na instalação) é a melhor base para prever o custo da próxima. Os custos são atualizados pelo cadastro.'),
        UI.campo({ k: 'fonte', label: 'Copiar de', type: 'select', options: fontes.map(function (f) {
          return { v: f.id, t: (f.tipo === 'obra' ? '🏗 ' : '📄 ') + f.titulo + ' — ' + f.sub + ' · ' + U.brl(f.valor) };
        }) }, est));
      const aplicar = function (substituir) {
        const f = fontes.find(function (x) { return x.id === est.fonte; });
        if (!f) return;
        const n = App.Materiais.copiar(p.materiaisCA, f, ctx.equipamentos, substituir);
        aoCopiar();
        UI.toast(n + ' material(is) copiado(s) de ' + f.titulo + '.', 'ok');
      };
      const acoes = [{ label: 'Cancelar' }];
      if (p.materiaisCA.length) acoes.push({ label: 'Somar à lista atual', onClick: function () { aplicar(false); } });
      acoes.push({ label: p.materiaisCA.length ? 'Substituir a lista' : 'Copiar', primario: true, onClick: function () { aplicar(true); } });
      UI.modal({ titulo: 'Copiar lista de materiais CA', corpo: corpo, acoes: acoes });
    }

    /**
     * Lista de materiais CA pelos pedidos de compra da obra: escolhe os pedidos e os itens (módulos, inversores e materiais do kit
     * solar vêm desmarcados), com a quantidade e o custo final do pedido (desconto, frete e outras despesas rateados).
     */
    function listaDoPedido(pedidos, aoAplicar) {
      const Cp = App.Compra, M = App.Materiais;
      const usar = {}, marcas = {};
      pedidos.forEach(function (c) { usar[c.id] = true; });
      let itens = [];
      const corpo = h('div.lista-pedido');
      const descPedido = function (c) {
        return [c.numero ? 'Pedido ' + c.numero : 'Pedido', (c.fornecedor && c.fornecedor.nome) || 'fornecedor não informado'].join(' — ') +
          ' · ' + [c.data ? U.dataBR(c.data) : '', Cp.rotulo(c.situacao), U.brl(Cp.totais(c).total)].filter(Boolean).join(' · ');
      };
      const desenharModal = function () {
        corpo.innerHTML = '';
        corpo.appendChild(h('p.ajuda-sec', 'Itens dos pedidos de compra ligados a esta proposta ou à obra dela, com a quantidade pedida e o custo final de cada item ' +
          '(preço com a parte do desconto, do frete e das outras despesas). Módulos, inversores e materiais do kit solar vêm desmarcados: já entram nos itens da proposta.'));
        if (pedidos.length > 1) {
          corpo.appendChild(h('div.lista-pedido-compras', pedidos.map(function (c) {
            const cb = h('input', { type: 'checkbox', checked: usar[c.id] });
            cb.addEventListener('change', function () { usar[c.id] = cb.checked; desenharModal(); });
            return h('label.check', cb, ' ', descPedido(c));
          })));
        } else corpo.appendChild(h('p.lista-pedido-um', '🧾 ', h('strong', descPedido(pedidos[0]))));
        itens = M.itensDosPedidos(pedidos.filter(function (c) { return usar[c.id]; }), ctx.equipamentos);
        itens.forEach(function (x) { if (x.id in marcas) x.marcado = marcas[x.id]; });
        const totalEl = h('strong');
        const somar = function () {
          const m = itens.filter(function (x) { return x.marcado; });
          totalEl.textContent = U.brl(m.reduce(function (s, x) { return s + x.total; }, 0)) + ' · ' + m.length + (m.length === 1 ? ' item' : ' itens');
        };
        if (!itens.length) corpo.appendChild(h('p.ajuda-sec', 'Escolha ao menos um pedido.'));
        else {
          const tb = h('tbody');
          itens.forEach(function (x) {
            const cb = h('input', { type: 'checkbox', checked: x.marcado, 'aria-label': 'Levar para a lista' });
            cb.addEventListener('change', function () { x.marcado = marcas[x.id] = cb.checked; tr.classList.toggle('desmarcado', !cb.checked); somar(); });
            const tr = h('tr' + (x.marcado ? '' : '.desmarcado'),
              h('td.lista-pedido-cb', cb),
              h('td', h('strong', x.descricao), x.descricaoPedido !== x.descricao ? h('div.mini', 'No pedido: ' + x.descricaoPedido) : null, x.fora ? h('div.mini.aviso-txt', x.fora) : null),
              h('td.num', { 'data-rotulo': 'Qtd.' }, U.fmtSmart(x.qtd, 3) + ' ' + x.unidade),
              h('td.num', { 'data-rotulo': 'Custo final' }, U.brl(x.custo)),
              h('td.num', { 'data-rotulo': 'Total' }, U.brl(x.total)));
            tb.appendChild(tr);
          });
          corpo.appendChild(h('div.tabela-rolagem', h('table.tabela.compacta.lista-pedido-itens',
            h('thead', h('tr', h('th', ''), h('th', 'Item'), h('th.num', 'Qtd.'), h('th.num', 'Custo final'), h('th.num', 'Total'))), tb)));
          corpo.appendChild(h('p.lista-pedido-total', 'Vai para a lista: ', totalEl));
          somar();
        }
      };
      desenharModal();
      const aplicar = function (substituir) {
        if (!itens.some(function (x) { return x.marcado; })) { UI.toast('Marque ao menos um item.', 'erro'); return false; }
        const antes = C.totalMateriaisCA(p.materiaisCA);
        const r = M.aplicarPedidos(p.materiaisCA, itens, substituir);
        aoAplicar();
        const partes = [];
        if (r.novos) partes.push(r.novos + (r.novos === 1 ? ' material acrescentado' : ' materiais acrescentados'));
        if (r.atualizados) partes.push(r.atualizados + (r.atualizados === 1 ? ' atualizado' : ' atualizados'));
        const depois = C.totalMateriaisCA(p.materiaisCA);
        UI.toast((partes.join(' e ') || 'Lista atualizada') + ' pelo pedido de compra' + (Math.abs(depois - antes) >= 0.01 ? ' — infraestrutura CA de ' + U.brl(antes) + ' para ' + U.brl(depois) : '') + '.', 'ok');
      };
      const acoes = [{ label: 'Cancelar' }];
      if (p.materiaisCA.length) acoes.push({ label: 'Atualizar e acrescentar', onClick: function () { return aplicar(false); } });
      acoes.push({ label: p.materiaisCA.length ? 'Substituir a lista' : 'Preencher a lista', primario: true, onClick: function () { return aplicar(true); } });
      if (p.materiaisCA.length) corpo.appendChild(h('p.ajuda-sec.lista-pedido-modos', h('strong', 'Atualizar e acrescentar: '), 'os materiais que já estão na lista recebem a quantidade e o custo do pedido; os que faltam são acrescentados; o resto fica como está. ',
        h('strong', 'Substituir: '), 'a lista fica igual aos itens marcados.'));
      UI.modal({ titulo: 'Lista de materiais CA pelo pedido de compra', largo: true, corpo: corpo, acoes: acoes });
    }

    function lucroComissao(c, soArmazenamento) {
      c.appendChild(h('h5.sub-preco', (soArmazenamento ? '' : '2. ') + 'Lucro e comissão (sobre o valor final da proposta)'));
      const modoLucro = p.lucroModo === 'valor' ? 'valor' : 'pct';
      c.appendChild(h('div.opcoes-cartao.compacto', [
        ['pct', 'Lucro em percentual', '% do valor final da proposta'],
        ['valor', 'Lucro em valor (R$)', 'Valor fixo somado ao preço']
      ].map(function (o) {
        return h('button.opcao' + (modoLucro === o[0] ? '.ativa' : ''), {
          type: 'button', onclick: function () { if (modoLucro !== o[0]) { p.lucroModo = o[0]; mudou('lucroModo'); } }
        }, h('strong', o[1]), h('small', o[2]));
      })));
      c.appendChild(UI.grade([
        modoLucro === 'pct'
          ? { k: 'lucroPct', label: 'Lucro', type: 'pct', suffix: '% do valor final', help: 'Padrão em Configurações › Premissas.' }
          : { k: 'lucroValor', label: 'Lucro', type: 'money' },
        { k: 'comissaoPct', label: 'Comissão', type: 'pct', suffix: '% do valor final', help: 'Calculada automaticamente. Não aparece na proposta: entra no valor final.' }
      ], p, mudou, 3));
    }

    function desenharItens() {
      if (!corpoItens) return;
      corpoItens.innerHTML = '';
      const tb = h('tbody');
      const subtotais = [];
      p.itens.forEach(function (it, i) {
        const sub = h('td.num');
        subtotais.push({ el: sub, it: it });
        const editar = function (campo) {
          return function () {
            sujo = true;
            if (p.itensSync && !it.manual && campo !== 'precoUnit' && campo !== 'garantia') {
              p.itensSync = false;
              desenhar('materiais');
              UI.toast('Lista passou a ser manual (atualização automática desativada).');
            }
            sub.textContent = U.brl(U.numOr(it.qtd, 0) * U.numOr(it.precoUnit, 0));
            atualizarDebounce();
          };
        };
        tb.appendChild(h('tr',
          h('td.num', String(i + 1)),
          h('td', UI.campo({ k: 'descricao' }, it, editar('descricao'))),
          h('td', { style: { width: '70px' } }, UI.campo({ k: 'qtd', type: 'number' }, it, editar('qtd'))),
          h('td', { style: { width: '72px' } }, UI.campo({ k: 'unidade', type: 'select', options: ['un', 'm', 'pt', 'cj', 'kg'] }, it, editar('unidade'))),
          h('td', { style: { width: '120px' } }, UI.campo({ k: 'precoUnit', type: 'money' }, it, editar('precoUnit'))),
          sub,
          h('td', { style: { width: '140px' } }, UI.campo({ k: 'garantia' }, it, editar('garantia'))),
          h('td.acoes-col', h('button.btn-icone.perigo', {
            type: 'button', title: 'Remover', 'aria-label': 'Remover item', onclick: function () {
              p.itens.splice(i, 1);
              if (!it.manual) p.itensSync = false;
              sujo = true;
              desenhar('materiais');
              atualizar();
            }
          }, '×'))));
        sub.textContent = U.brl(U.numOr(it.qtd, 0) * U.numOr(it.precoUnit, 0));
      });
      corpoItens.appendChild(h('div.tabela-rolagem', h('table.tabela.editavel.itens',
        h('thead', h('tr', ['#', 'Descrição', 'Qtd.', 'Un.', 'Preço unit.', 'Subtotal', 'Garantia', ''].map(function (t) { return h('th', t); }))),
        tb)));

      const selAdd = h('select', h('option', { value: '' }, '+ Adicionar item do catálogo…'));
      D.TIPOS_EQUIP.forEach(function (t) {
        const og = h('optgroup', { label: t.label });
        ctx.equipamentos.filter(function (e) { return e.tipo === t.id && e.ativo !== false && C.usoMaterial(e, ctx) !== 'avulsa'; }).forEach(function (e) {
          og.appendChild(h('option', { value: e.id }, C.nomeEquip(e)));
        });
        if (og.children.length) selAdd.appendChild(og);
      });
      selAdd.addEventListener('change', function () {
        const e = ctx.equipamentos.find(function (x) { return x.id === selAdd.value; });
        if (!e) return;
        const cat = { modulo: 'modulo', inversor: 'inversor', hibrido: 'inversor', micro: 'inversor', bateria: 'bateria', bess: 'bess', estrutura: 'estrutura' }[e.tipo] || 'material';
        p.itens.push({ id: U.uid(), equipamentoId: e.id, categoria: cat, descricao: C.descEquip(e), qtd: 1, unidade: e.unidade || 'un', precoUnit: U.numOr(e.preco, 0), garantia: C.garantiaEquip(e), manual: true });
        sujo = true;
        desenharItens();
        atualizar();
      });
      corpoItens.appendChild(h('div.barra-itens',
        selAdd,
        h('button.btn.pequeno', {
          type: 'button', onclick: function () {
            p.itens.push({ id: U.uid(), equipamentoId: null, categoria: 'material', descricao: 'Novo item', qtd: 1, unidade: 'un', precoUnit: 0, garantia: '', manual: true });
            sujo = true; desenharItens(); atualizar();
          }
        }, '+ Item avulso'),
        h('button.btn.pequeno', {
          type: 'button', onclick: async function () {
            if (await UI.confirmar('Regerar a lista de materiais a partir do dimensionamento atual? Itens editados manualmente serão substituídos.')) {
              p.itens = [];
              p.itensSync = true;
              sujo = true;
              desenhar('materiais');
              atualizar(true);
            }
          }
        }, '↻ Regerar lista'),
        h('span.total-itens', { 'data-total-itens': '' })));
    }

    /* ---------------- seção: financeiro e pagamento */
    secao('financeiro', 'Premissas financeiras e pagamento', function (c) {
      if (ehOg()) {
        if (p.ogCompararDiesel === undefined) p.ogCompararDiesel = true;
        if (p.premissas && !p.premissas.offgrid) p.premissas.offgrid = U.clone(D.premissas.offgrid);
        const og = (p.premissas && p.premissas.offgrid) || D.premissas.offgrid;
        const phD = function (v) { return v != null && v !== '' ? String(v).replace('.', ',') : ''; };
        c.appendChild(h('h4.secao-form', 'Comparação com gerador a diesel (custo evitado)'));
        c.appendChild(h('p.ajuda-sec', 'Sem conta de luz para comparar, o retorno do off-grid é calculado contra o gerador a diesel que atenderia a mesma demanda: litros por kWh × preço do diesel + manutenção, com reajuste anual.'));
        c.appendChild(UI.grade([
          { k: 'ogCompararDiesel', label: 'Comparar com gerador a diesel na proposta', type: 'checkbox', cls: 'span2' },
          p.ogCompararDiesel !== false ? { k: 'ogDieselPreco', label: 'Preço do diesel', type: 'money', suffix: '/L', placeholder: phD(og.dieselPreco) } : null,
          p.ogCompararDiesel !== false ? { k: 'ogDieselLkWh', label: 'Consumo do gerador', type: 'number', suffix: 'L/kWh', placeholder: phD(og.dieselLkWh), help: 'Grupos pequenos em carga parcial: 0,35–0,6.' } : null,
          p.ogCompararDiesel !== false ? { k: 'ogDieselManutKwh', label: 'Manutenção do gerador', type: 'number', prefix: 'R$', suffix: '/kWh', placeholder: phD(og.dieselManutKwh) } : null,
          p.ogCompararDiesel !== false ? { k: 'premissas.offgrid.reajusteDiesel', label: 'Reajuste do diesel', type: 'pct', suffix: '% a.a.' } : null
        ], p, mudou, 4));
        c.appendChild(h('h4.secao-form', 'Premissas'));
      }
      c.appendChild(UI.grade([
        { k: 'premissas.tma', label: 'Taxa de desconto (TMA)', type: 'pct', suffix: '% a.a.' },
        { k: 'premissas.tmaNome', label: 'Nome da taxa', placeholder: 'SELIC' },
        ehOg() ? null : { k: 'premissas.inflacaoTarifa', label: 'Inflação tarifária', type: 'pct', suffix: '% a.a.' },
        ehOg() ? null : { k: 'premissas.reajusteCosip', label: 'Reajuste da COSIP', type: 'pct', suffix: '% a.a.' },
        { k: 'premissas.degradacao', label: 'Degradação dos módulos', type: 'pct', suffix: '% a.a.' },
        { k: 'premissas.horizonte', label: 'Horizonte', type: 'int', suffix: 'anos' },
        ehArm() ? { k: 'premissas.armazenamento.degradacao', label: 'Degradação do armazenamento', type: 'pct', suffix: '% a.a.' } : null,
        ehArm() && !ehOg() ? { k: 'premissas.armazenamento.diasUteis', label: 'Dias úteis (ponta) por ano', type: 'int', suffix: 'dias' } : null,
        ehArm() && !ehOg() ? { k: 'premissas.armazenamento.duracaoPonta', label: 'Duração do horário de ponta', type: 'number', suffix: 'h' } : null,
        ehArm() ? { k: 'premissas.armazenamento.vidaCalendario', label: 'Vida útil do armazenamento', type: 'int', suffix: 'anos' } : null,
        { el: h('div.campo', h('label', ' '), h('button.btn.pequeno', {
          type: 'button', onclick: function () {
            p.premissas = U.clone(S.config().premissas);
            sujo = true; desenhar('financeiro'); atualizar();
            UI.toast('Premissas padrão aplicadas a esta proposta.');
          }
        }, 'Aplicar premissas padrão')) }
      ], p, mudou, 4));
      if (!ehOg()) {
        // ECR (Lei 15.269/2025): escolha de cada proposta; as propostas antigas ficam sem o encargo
        if (!p.ecrModo) p.ecrModo = 'nao';
        if (p.detalheRegras !== 'completo') p.detalheRegras = 'resumo';
        p.premissas.ecr = Object.assign({}, D.premissas.ecr, (S.config().premissas || {}).ecr || {}, p.premissas.ecr || {});
        const concE = ctx.concessionarias.find(function (x) { return x.id === p.concessionariaId; }) || {};
        const comEcr = p.ecrModo !== 'nao';
        // a tarifa SCEE do cadastro é a da B1 (grupo B)
        const sceeConc = grupoA() ? 0 : U.numOr(concE.tarifaSCEE, 0);
        c.appendChild(h('h4.secao-form', 'ECR — Encargo Complementar de Recursos'));
        c.appendChild(h('p.ajuda-sec', 'Lei 15.269/2025 e REN ANEEL 1.176/2026: a partir de 2027, parte do desconto da energia compensada (GD II e GD III) passa a ser cobrada de quem gera. ' +
          'Incide só sobre a energia compensada, que vai até a conta chegar ao custo de disponibilidade; os créditos não o abatem. Clientes GD I (pedido até 07/01/2023) não pagam, salvo em distribuidoras com mercado abaixo de 700 GWh/ano.'));
        c.appendChild(UI.grade([
          { k: 'ecrModo', label: 'ECR nesta proposta', type: 'select', cls: 'span2', options: [
            { v: 'nao', t: 'Não incluir' },
            { v: 'incluso', t: 'Incluir nos cálculos' },
            { v: 'comparativo', t: 'Só mostrar o comparativo' }],
            help: p.ecrModo === 'incluso' ? 'Conta, economia, payback e TIR já com o ECR.'
              : (p.ecrModo === 'comparativo' ? 'Valores sem o ECR, e a proposta mostra o efeito estimado do encargo.' : 'A proposta não menciona o ECR.') },
          comEcr ? { k: 'premissas.ecr.fator', label: 'Fator ECR', type: 'pct', help: 'Parcela do benefício cobrada. Aprovado pela ANEEL para 2027: 52,9%; pode ser revisto no ano.' } : null,
          comEcr ? { k: 'premissas.ecr.inicio', label: 'Cobrança a partir de', type: 'int', suffix: '(ano)' } : null,
          comEcr ? { k: 'tarifaSCEE', label: 'Tarifa SCEE (TUSD + TE sem energia)', type: 'number', prefix: 'R$', suffix: '/kWh',
            placeholder: sceeConc > 0 ? String(sceeConc).replace('.', ',') : '',
            help: sceeConc > 0 ? 'Em branco = a do cadastro da concessionária.' : 'Em branco = ' + U.fmtSmart(U.numOr(p.premissas.ecr.parcelaSCEE, 0) * 100, 1) + '% da tarifa (estimativa' + (grupoA() ? '; no grupo A, informe a da resolução' : '') + ').' } : null,
          comEcr || (!grupoA() && p.horaCerta !== 'nao') ? { k: 'detalheRegras', label: 'ECR e Hora Certa na proposta', type: 'select', cls: 'span2', options: [
            { v: 'resumo', t: 'Resumido (quadros curtos)' },
            { v: 'completo', t: 'Detalhado (com tabelas)' }],
            help: 'Os números são os mesmos; muda só o quanto a proposta explica ao cliente.' } : null
        ], p, mudou, 4));
        // créditos que sobram: acumulam nesta unidade (60 meses) ou vão para outra unidade do mesmo titular, na tarifa convencional dela
        if (!grupoA()) {
          if (!p.destinoCreditos) p.destinoCreditos = 'acumular';
          const outra = p.destinoCreditos === 'outra';
          const tarB1 = concE.tarifas && U.numOr(concE.tarifas.B1, 0);
          c.appendChild(h('h4.secao-form', 'Créditos que sobram'));
          c.appendChild(h('p.ajuda-sec', 'O crédito abate primeiro o consumo desta unidade — na Hora Certa, fora de ponta, ponta (1 kWh vale ≈ 0,58) e intermediário, ' +
            'e o total usado no mês não passa do consumo da rede. O que sobra acumula por até 60 meses ou vai para outra unidade do mesmo titular na mesma distribuidora ' +
            '(REN 1.000/2021, art. 655-G): na tarifa convencional dela, 1 kWh de crédito abate 1 kWh, com o Fio B' + (comEcr ? ' e o ECR' : '') + ' da compensação. ' +
            'Se a geração for nova (conexão a partir de 05/04/2027) ou o consumo dela alcançar uma etapa, ela também entra na Hora Certa e o cálculo passa a ser por posto.'));
          c.appendChild(UI.grade([
            { k: 'destinoCreditos', label: 'Destino da sobra', type: 'select', cls: 'span2', options: [
              { v: 'acumular', t: 'Acumular nesta unidade' }, { v: 'outra', t: 'Outra unidade do mesmo titular' }],
              help: outra ? 'A economia na outra unidade entra no retorno do investimento.' : 'Sobra que se repete todo mês tende a expirar.' },
            outra ? { k: 'outraConsumo', label: 'Consumo da outra unidade', type: 'number', suffix: 'kWh/mês' } : null,
            outra ? { k: 'outraLigacao', label: 'Ligação dela', type: 'select', options: [{ v: 'mono', t: 'Monofásica' }, { v: 'bi', t: 'Bifásica' }, { v: 'tri', t: 'Trifásica' }],
              help: 'O mínimo (disponibilidade) dela não é abatido.' } : null,
            outra ? { k: 'outraTarifa', label: 'Tarifa dela (convencional)', type: 'number', prefix: 'R$', suffix: '/kWh', placeholder: tarB1 > 0 ? String(tarB1).replace('.', ',') : '',
              help: 'Com impostos. Em branco = a B1 da concessionária.' } : null
          ], p, mudou, 4));
        }
        // controle de injeção (página opcional): a menor injeção na rede para a menor fatura — gestão de cargas, bateria e a melhor solução
        if (!p.otimizacao) p.otimizacao = 'nao';
        p.premissas.otimizacao = Object.assign({}, D.premissas.otimizacao, (S.config().premissas || {}).otimizacao || {}, p.premissas.otimizacao || {});
        const comOt = p.otimizacao === 'sim', batOt = comOt && !ehArm();
        c.appendChild(h('h4.secao-form', 'Controle de injeção (página opcional)'));
        c.appendChild(h('p.ajuda-sec', 'Página "Menor injeção, menor conta de luz": quanto o sistema injeta e quanto isso custa (Fio B e ECR), quanto vale cada kWh, os melhores horários, ' +
          'a gestão de cargas, a bateria e a melhor solução para o cliente — sem sair da compensação.'));
        c.appendChild(UI.grade([
          { k: 'otimizacao', label: 'Controle de injeção', type: 'select', cls: 'span2', options: [{ v: 'nao', t: 'Não incluir' }, { v: 'sim', t: 'Incluir a página na proposta' }] },
          comOt ? { k: 'cargasComandaveis', label: 'Cargas comandáveis no horário de sol', type: 'number', suffix: 'kWh/dia', placeholder: 'automático',
            help: 'Boiler, bombas, ar-condicionado, máquinas e recargas que a gestão pode ligar com o sol. Em branco = ' + U.fmt(U.numOr(p.premissas.otimizacao.gestaoPontos, 0.25) * 100, 0) + '% da geração.' } : null,
          comOt ? { k: 'premissas.otimizacao.kitGestao', label: 'Kit de gestão de cargas', type: 'money', help: 'Medidor inteligente + relés, instalado, ao cliente.' } : null,
          batOt ? { k: 'otimBateriaKwh', label: 'Bateria a simular', type: 'number', suffix: 'kWh', placeholder: 'automática',
            help: 'Em branco = o tamanho de melhor retorno (módulos de ' + U.fmtSmart(U.numOr(p.premissas.otimizacao.bateriaKwh, 5.12), 2) + ' kWh).' } : null,
          batOt ? { k: 'premissas.otimizacao.bateriaPreco', label: 'Preço do módulo de bateria', type: 'money', help: 'Instalado, ao cliente.' } : null,
          batOt ? { k: 'premissas.otimizacao.hibridoPorKw', label: 'Acréscimo do inversor híbrido', type: 'money', suffix: '/kW', help: 'Sobre o inversor on-grid, ao cliente.' } : null
        ], p, mudou, 4));
      }
      c.appendChild(h('h4.secao-form', 'Opções de pagamento exibidas na proposta'));
      infos.pagamentos = h('div.lista-pagamentos');
      c.appendChild(infos.pagamentos);
    });

    /* ---------------- seção: textos */
    secao('textos', 'Textos e observações', function (c) {
      c.appendChild(UI.grade([
        { k: 'tecnologiaTexto', label: 'Tecnologia (capa)', placeholder: 'Automático' },
        { k: 'monitoramento', label: 'Monitoramento', placeholder: 'Automático (cadastro do inversor)' },
        { k: 'estruturaTexto', label: 'Estrutura de fixação (tabela de dimensionamento)', placeholder: 'Automático (a partir da lista de materiais)', cls: 'span2' },
        { k: 'condicoesObs', label: 'Observações nas condições comerciais (aparece na proposta)', type: 'textarea', cls: 'span2' },
        { k: 'incluirProjetos', label: 'Incluir a seção Projetos realizados (Cadastros › Projetos realizados)', type: 'checkbox', cls: 'span2' },
        { k: 'observacoes', label: 'Anotações internas (não aparecem na proposta)', type: 'textarea', cls: 'span2' }
      ], p, mudou, 2));
    });

    /* ---------------- atualização */

    function linhaInfo(rotulo, valor, tipo) {
      return h('div.info-item' + (tipo ? '.' + tipo : ''), h('span', rotulo), h('strong', valor));
    }

    function atualizar(forcarSync) {
      if (p.itensSync || forcarSync) {
        const r0 = C.calcular(Object.assign({}, p, { itens: [] }), ctx);
        const antigos = p.itens || [];
        const novos = r0.itens.map(function (n) {
          const a = antigos.find(function (o) { return !o.manual && o.equipamentoId && o.equipamentoId === n.equipamentoId; });
          if (a) { n.id = a.id; n.precoUnit = a.precoUnit; n.garantia = a.garantia; n.descricao = a.descricao; }
          return n;
        }).concat(antigos.filter(function (o) { return o.manual; }));
        const mud = assinaturaItens(novos) !== assinaturaItens(antigos);
        p.itens = novos;
        if (mud) desenharItens();
      }
      r = C.calcular(p, ctx);
      pintarKit();
      const cli = ctx.clientes.find(function (x) { return x.id === p.clienteId; });
      const nomeTipo = { ongrid: 'Sistema On-Grid', hibrido: 'Sistema Híbrido', offgrid: 'Sistema Off-Grid', bess: 'BESS' }[p.tipoSistema] || 'Sistema On-Grid';
      subtitulo.textContent = [cli ? cli.nome : 'Cliente não selecionado', nomeTipo, r.offgridAtivo ? 'isolado da rede' : 'Grupo ' + r.grupo + ' ' + r.modalidade.curto, p.numero].join(' · ');
      titulo.textContent = p.id ? 'Proposta ' + p.numero : 'Nova proposta';
      const t = r.tarifas;

      const og = r.offgridAtivo && r.offgrid ? r.offgrid : null;
      if (infos.consumo && og) {
        const hbC = r.hibrido || {};
        infos.consumo.replaceChildren.apply(infos.consumo, [
          linhaInfo('Energia das cargas', U.fmtSmart(og.cargasDia, 2) + ' kWh/dia ≈ ' + U.fmt(r.consumoMedio, 0) + ' kWh/mês'),
          og.proprioDia ? linhaInfo('Consumo próprio do inversor (24 h)', U.fmtSmart(og.proprioDia, 2) + ' kWh/dia') : null,
          linhaInfo('Demanda do dia mais exigente', U.fmtSmart(og.demandaDiaMax, 2) + ' kWh/dia', 'destaque'),
          linhaInfo('Potência simultânea', hbC.potCargas ? U.fmtSmart(hbC.potCargas / 1000, 2) + ' kW' + (p.ogPotenciaSimultanea ? ' (informada)' : ' (todas as cargas)') : '—', hbC.potCargas ? null : 'alerta'),
          hbC.picoPartida > hbC.potCargas ? linhaInfo('Pico de partida (motores)', U.fmtSmart(hbC.picoPartida / 1000, 2) + ' kW') : null,
          linhaInfo('Mês crítico', C.MESES_CURTOS[og.mesCritico] + ' — HSP ' + U.fmtSmart(og.hspMes[og.mesCritico], 2) + ' kWh/m²/dia')
        ].filter(Boolean));
      } else if (infos.consumo) {
        const linhas = [
          linhaInfo('Consumo médio', U.fmt(r.consumoMedio, 0) + ' kWh/mês'),
          linhaInfo('Consumo anual', U.fmt(r.consumoMedio * 12, 0) + ' kWh')
        ];
        if (r.grupo === 'B') linhas.push(linhaInfo('Disponibilidade (' + C.LIG_ADJ[r.ligacao] + ')', U.fmt(r.disponibilidade, 0) + ' kWh/mês'));
        if (r.modalidade.id === 'conv') linhas.push(linhaInfo('Tarifa considerada', r.tarifa ? 'R$ ' + U.fmt(r.tarifa, 4) + '/kWh' : '—'));
        else {
          linhas.push(linhaInfo('Ponta / fora de ponta', (t.ponta ? 'R$ ' + U.fmt(t.ponta, 4) : '—') + ' / ' + (t.fp ? 'R$ ' + U.fmt(t.fp, 4) : '—') + ' por kWh'));
          if (t.ponta && t.fp) linhas.push(linhaInfo('Diferença ponta × fora de ponta', U.fmtSmart(t.ponta / t.fp, 2) + '×', 'destaque'));
        }
        if (r.grupo === 'A') {
          const sem = App.Energia.conta(t, r.consumoPostos, r.demanda, { cosip: r.cosip }, r.premissas);
          linhas.push(linhaInfo('Demanda na fatura (mês)', U.brl(sem.demanda + sem.ultrapassagem), sem.ultrapassagem > 0 ? 'alerta' : null));
          if (sem.ultrapassagem > 0) linhas.push(linhaInfo('Multa de ultrapassagem', U.brl(sem.ultrapassagem), 'alerta'));
          linhas.push(linhaInfo('Fatura estimada sem sistema', U.brl(sem.total) + '/mês'));
        }
        infos.consumo.replaceChildren.apply(infos.consumo, linhas);
      }
      if (infos.sistema && infos.placeModulos.querySelector) {
        const placeM = infos.placeModulos.querySelector('input');
        if (placeM) placeM.placeholder = r.nModulosSugerido ? 'Sugerido: ' + r.nModulosSugerido : '';
        const placeI = infos.placeInv.querySelector('input');
        if (placeI) placeI.placeholder = r.inversor ? 'Auto: ' + r.nInversores : '';
        const sug = r.inversorSugerido;
        const itensInfo = [
          linhaInfo('Potência necessária', U.fmt(r.kwpNecessario, 2) + ' kWp (PR ' + U.fmtSmart(r.premissas.pr * 100, 1) + '%' + (r.telhado3d && !r.telhado3d.ignorado ? ', com o estudo do telhado' : '') + ')'),
          r.dimensionamento && (r.dimensionamento.proprio || r.dimensionamento.perdas)
            ? linhaInfo('Consumo do dimensionamento', U.fmt(r.dimensionamento.consumo, 0) + ' + ' + U.fmt(r.dimensionamento.proprio, 0) + ' inversor' +
              (r.dimensionamento.perdas ? ' + ' + U.fmt(r.dimensionamento.perdas, 0) + ' perdas da bateria' : '') + ' = ' + U.fmt(r.consumoDimensionamento, 0) + ' kWh/mês') : null,
          linhaInfo('Potência do sistema', U.kwp(r.kwp) + ' kWp', 'destaque'),
          linhaInfo(r.micro ? 'Microinversores' : 'Inversor', r.inversor ? r.nInversores + ' × ' + C.nomeEquip(r.inversor) : '—'),
          linhaInfo('FDG (Pcc ÷ Pca)', r.kwp && r.fdg ? U.fmt(r.fdg, 3) + (r.fdgOk ? ' ✅' : ' ⚠️') : '—', r.kwp && r.fdg && !r.fdgOk ? 'alerta' : null),
          linhaInfo('Geração mensal', U.fmt(r.geracaoMensal, 0) + ' kWh/mês'),
          linhaInfo('Geração anual (ano 1)', U.fmt(r.geracaoAnual, 0) + ' kWh'),
          linhaInfo('Cobertura do consumo', U.fmt(r.cobertura * 100, 1) + '%'),
          r.modulosMesmaConta ? linhaInfo('Mesma conta no 1º ano com', r.modulosMesmaConta + ' módulos (custo de disponibilidade)') : null,
          linhaInfo('Área aproximada', '~' + U.fmt(r.area, 0) + ' m²')
        ];
        if (r.strings) {
          const st = r.strings;
          itensInfo.push(linhaInfo('Arranjo sugerido', st.nStrings + ' string(s) de até ' + st.porString + ' módulos (máx. ' + st.maxSerie + '/string) — ' + st.porMppt + ' por MPPT' +
            (st.iscMppt ? ' (Isc ' + U.fmtSmart(st.iscMppt, 1) + (r.inversor && U.num(r.inversor.iscMaxMppt) > 0 ? '/' + U.fmtSmart(r.inversor.iscMaxMppt, 1) : '') + ' A)' : '') +
            ' · Voc no frio ' + U.fmt(st.vocFrioString, 0) + '/' + U.fmt(st.vLimite, 0) + ' V'));
        }
        if (r.ramaisMicro) itensInfo.push(linhaInfo('Circuitos CA (ramais)', r.ramaisMicro + ' (máx. ' + r.inversor.maxPorRamal + ' microinversores por ramal)'));
        if (!p.inversorId && sug) itensInfo.push(linhaInfo('Sugestão automática', sug.n + ' × ' + C.nomeEquip(sug.inv)));
        if (og && og.meses) {
          // off-grid: o gerador pelo mês crítico e a sobra do ano (energia que não tem para onde ir)
          const mc = og.meses[og.mesCritico];
          const cobOk = mc.cobertura + 0.005 >= og.margem;
          itensInfo.splice(0, itensInfo.length,
            linhaInfo('Potência necessária', U.fmt(r.kwpNecessario, 2) + ' kWp (mês crítico ' + C.MESES_CURTOS[og.mesCritico] + ', PR ' + U.fmtSmart(r.premissas.pr * 100, 1) + '%, margem ' + U.fmtSmart(og.margem, 2) + ', ciclo ' + U.fmtSmart(og.eta * 100, 1) + '%)'),
            linhaInfo('Potência do sistema', U.kwp(r.kwp) + ' kWp', 'destaque'),
            linhaInfo('Inversor', r.inversor ? r.nInversores + ' × ' + C.nomeEquip(r.inversor) : '—'),
            linhaInfo('No mês crítico (' + C.MESES_CURTOS[og.mesCritico] + ')', U.fmtSmart(mc.geracaoDia, 2) + ' kWh/dia para ' + U.fmtSmart(mc.demandaDia, 2) + ' kWh/dia — ' + U.fmt(mc.cobertura * 100, 0) + '%' + (cobOk ? ' ✅' : ' ⚠️'), cobOk ? null : 'alerta'),
            linhaInfo('Excedente no ano (sem uso)', U.fmt(og.excedenteAno, 0) + ' kWh'),
            linhaInfo('Área aproximada', '~' + U.fmt(r.area, 0) + ' m²'),
            r.strings ? itensInfo.find(function (x) { return x && /Arranjo/.test(x.textContent); }) : null,
            !p.inversorId && sug ? linhaInfo('Sugestão automática', sug.n + ' × ' + C.nomeEquip(sug.inv)) : null);
        }
        infos.sistema.replaceChildren.apply(infos.sistema, itensInfo.filter(Boolean));
      }
      if (infos.telhado3d) infos.telhado3d.replaceChildren.apply(infos.telhado3d, resumoTelhado());
      if (infos.balanco && og && og.meses) {
        // balanço mês a mês: geração entregue às cargas × demanda (kWh/dia)
        const tb = h('tbody');
        og.meses.forEach(function (m) {
          const ok = m.cobertura + 1e-9 >= 1;
          tb.appendChild(h('tr' + (m.mes === og.mesCritico ? '.critico' : ''), h('td', C.MESES_CURTOS[m.mes] + (m.mes === og.mesCritico ? ' ⚠ crítico' : '')), h('td.num', U.fmtSmart(m.hsp, 2)),
            h('td.num', U.fmtSmart(m.geracaoDia, 2)), h('td.num', U.fmtSmart(m.demandaDia, 2)), h('td.num' + (ok ? '' : '.falta'), U.fmt(m.cobertura * 100, 0) + '%')));
        });
        infos.balanco.replaceChildren(h('h4.secao-form', 'Balanço mês a mês (por dia)'),
          h('div.tabela-rolagem', h('table.tabela.compacta.og-tabela', h('thead', h('tr', h('th', 'Mês'), h('th.num', 'HSP'), h('th.num', 'Geração (kWh)'), h('th.num', 'Demanda (kWh)'), h('th.num', 'Cobertura'))), tb)),
          h('p.ajuda-sec', 'Geração entregue às cargas: potência × HSP do mês × perdas (PR ' + U.fmtSmart(r.premissas.pr, 2) + ') × ciclo das baterias (' + U.fmtSmart(og.eta * 100, 1) + '%). ' +
            'Toda a energia é contada como passando pelas baterias (critério conservador).'));
      }
      if (infos.hibrido && r.hibrido && og) {
        const hb = r.hibrido, u = r.unidadeArm;
        const surto = r.inversor && U.num(r.inversor.surtoKW) > 0 ? r.inversor.surtoKW * Math.max(1, r.nInversores) : null;
        const potOk = hb.potenciaArm * 1000 + 1e-6 >= hb.potCargas * r.premissas.hibrido.fatorSegurancaInversor;
        infos.hibrido.replaceChildren.apply(infos.hibrido, [
          linhaInfo('Bateria', hb.bateria ? C.nomeEquip(hb.bateria) : '—'),
          linhaInfo('Por bateria', u ? U.fmtSmart(u.energia, 2) + ' kWh' + (u.potencia ? ' / ' + U.fmtSmart(u.potencia, 2) + ' kW' : '') + (u.preco ? ' — ' + U.brl(u.preco) : '') : '—'),
          linhaInfo('Energia a guardar', U.fmtSmart(og.demandaDiaMax, 2) + ' kWh/dia × ' + U.fmtSmart(og.autonomiaDesejada, 1) + ' dia(s)' + (og.fatorTemperatura !== 1 ? ' ÷ ' + U.fmtSmart(og.fatorTemperatura, 2) + ' (temperatura)' : '')),
          linhaInfo('Capacidade necessária', U.fmtSmart(hb.capNecessaria, 2) + ' kWh (DoD ' + U.fmt(hb.dod * 100, 0) + '%, ciclo ' + U.fmtSmart(hb.eficiencia * 100, 1) + '%)'),
          linhaInfo('Banco', hb.nBaterias ? hb.nBaterias + ' × ' + U.fmtSmart(u ? u.energia : 0, 2) + ' = ' + U.fmtSmart(hb.capInstalada, 2) + ' kWh (' + hb.configuracao + ')' : '—', 'destaque'),
          linhaInfo('Autonomia', og.autonomiaDias ? '≈ ' + U.fmtSmart(og.autonomiaDias, 1) + ' dia(s) sem sol' + (og.autonomiaDias + 0.01 >= og.autonomiaDesejada ? ' ✅' : ' ⚠️') : '—', og.autonomiaDias + 0.01 >= og.autonomiaDesejada ? null : 'alerta'),
          og.diasRecarga != null ? linhaInfo('Recarga no mês crítico', '≈ ' + U.fmt(og.diasRecarga, 0) + ' dias para repor a autonomia', og.diasRecarga > r.premissas.offgrid.diasRecargaMax ? 'alerta' : null) : null,
          og.profundidadeDiaria != null ? linhaInfo('Descarga diária', '≈ ' + U.fmt(og.profundidadeDiaria * 100, 0) + '% do banco por dia' + (r.cen && r.cen.vidaArmAnos ? ' · vida ≈ ' + U.fmt(r.cen.vidaArmAnos, 0) + ' anos' : '')) : null,
          linhaInfo('Inversor em modo isolado', U.fmtSmart(hb.potBackup || 0, 2) + ' kW para ' + U.fmtSmart(hb.potCargas / 1000, 2) + ' kW de cargas' + (hb.potCargas ? (hb.backupOk ? ' ✅' : ' ⚠️') : ''), hb.potCargas && !hb.backupOk ? 'alerta' : null),
          hb.nBaterias && hb.potCargas ? linhaInfo('Potência contínua do banco', U.fmtSmart(hb.potenciaArm, 2) + ' kW' + (potOk ? ' ✅' : ' ⚠️') + (u && !u.potenciaInformada ? ' (0,5C)' : ''), potOk ? null : 'alerta') : null,
          hb.picoPartida > hb.potCargas ? linhaInfo('Pico de partida (motores)', U.fmtSmart(hb.picoPartida / 1000, 2) + ' kW' + (surto ? ' / surto ' + U.fmtSmart(surto, 2) + ' kW' + (surto * 1000 >= hb.picoPartida ? ' ✅' : ' ⚠️') : ' — confira o surto do inversor'),
            surto && surto * 1000 < hb.picoPartida ? 'alerta' : null) : null,
          og.cargaKW ? linhaInfo('Carga das baterias (mês crítico)', '≈ ' + U.fmtSmart(og.cargaKW, 2) + ' kW' + (hb.pCargaInv ? ' (inversor ' + U.fmtSmart(hb.pCargaInv * Math.max(1, r.nInversores), 2) + ' kW)' : '')) : null,
          hb.tensaoBanco && r.inversor && (U.num(r.inversor.vBatMin) > 0 || U.num(r.inversor.vBatMax) > 0) ? linhaInfo('Tensão do banco', U.fmtSmart(hb.tensaoBanco, 1) + ' V (inversor ' + (r.inversor.vBatMin || '…') + '–' + (r.inversor.vBatMax || '…') + ' V)') : null
        ].filter(Boolean));
      } else if (infos.hibrido && r.hibrido) {
        const hb = r.hibrido;
        const u = r.unidadeArm;
        const nomeU = r.bessAtivo ? 'gabinete' : 'bateria';
        infos.hibrido.replaceChildren(
          linhaInfo('Equipamento', hb.bateria ? C.nomeEquip(hb.bateria) : '—'),
          linhaInfo('Por ' + nomeU, u ? U.fmtSmart(u.energia, 2) + ' kWh' + (u.potencia ? ' / ' + U.fmtSmart(u.potencia, 2) + ' kW' : '') + (u.preco ? ' — ' + U.brl(u.preco) : '') : '—'),
          linhaInfo('Potência das cargas críticas', U.fmtSmart(hb.potCargas / 1000, 2) + ' kW'),
          linhaInfo('Energia no backup', U.fmtSmart(hb.energiaBackup / 1000, 2) + ' kWh'),
          linhaInfo('Capacidade necessária (backup)', U.fmtSmart(hb.capNecessaria, 2) + ' kWh'),
          linhaInfo('Cenário detalhado', r.cen ? r.cen.nome + (r.cen.n ? ' — ' + r.cen.n + ' × ' + U.fmtSmart(u ? u.energia : 0, 2) + ' = ' + U.fmtSmart(hb.capInstalada, 2) + ' kWh' : '') : '—', 'destaque'),
          linhaInfo('Configuração', r.cen && r.cen.n ? hb.configuracao : '—'),
          linhaInfo('Autonomia estimada', hb.autonomiaEstimada != null ? '≈ ' + U.fmtSmart(hb.autonomiaEstimada, 1) + ' h' : '—', hb.autonomiaEstimada != null && hb.autonomiaEstimada < hb.autonomiaHoras ? 'alerta' : null),
          linhaInfo('Potência de backup', U.fmtSmart(hb.potBackup || 0, 2) + ' kW' + (hb.potCargas ? (hb.backupOk ? ' ✅' : ' ⚠️') : ''), hb.potCargas && !hb.backupOk ? 'alerta' : null));
        const fsH = r.premissas.hibrido.fatorSegurancaInversor;
        const extrasH = [];
        if (r.cen && r.cen.n && hb.potCargas > 0) {
          const potOk = hb.potenciaArm * 1000 + 1e-6 >= hb.potCargas * fsH;
          extrasH.push(linhaInfo('Potência contínua do banco', U.fmtSmart(hb.potenciaArm, 2) + ' kW' + (potOk ? ' ✅' : ' ⚠️') + (u && !u.potenciaInformada ? ' (0,5C)' : ''), potOk ? null : 'alerta'));
        }
        if (hb.picoPartida > hb.potCargas) {
          const surto = r.inversor && U.num(r.inversor.surtoKW) > 0 ? r.inversor.surtoKW * Math.max(1, r.nInversores) : null;
          extrasH.push(linhaInfo('Pico de partida (motores)', U.fmtSmart(hb.picoPartida / 1000, 2) + ' kW' + (surto ? ' / surto ' + U.fmtSmart(surto, 2) + ' kW' + (surto * 1000 >= hb.picoPartida ? ' ✅' : ' ⚠️') : ' — confira o surto do inversor'),
            surto && surto * 1000 < hb.picoPartida ? 'alerta' : null));
        }
        if (r.hibridoAtivo && r.consumoProprio) extrasH.push(linhaInfo('Consumo próprio do inversor', U.fmtSmart(r.consumoProprioW, 0) + ' W ≈ ' + U.fmt(r.consumoProprio, 0) + ' kWh/mês'));
        extrasH.push(linhaInfo('DoD / eficiência de ciclo', U.fmt(hb.dod * 100, 0) + '% / ' + U.fmtSmart(hb.eficiencia * 100, 1) + '%' +
          (r.hibridoAtivo && r.inversor && U.num(r.inversor.efBateria) > 0 || hb.bateria && U.num(hb.bateria.eficiencia) > 0 ? ' (datasheets)' : ' (premissa)')));
        if (r.hibridoAtivo && hb.tensaoBanco && r.inversor && (U.num(r.inversor.vBatMin) > 0 || U.num(r.inversor.vBatMax) > 0)) {
          extrasH.push(linhaInfo('Tensão do banco', U.fmtSmart(hb.tensaoBanco, 1) + ' V (inversor ' + (r.inversor.vBatMin || '…') + '–' + (r.inversor.vBatMax || '…') + ' V)'));
        }
        const bl = r.balanco;
        if (bl) {
          const baixo = bl.utilizacao + 1e-9 < r.premissas.hibrido.utilizacaoMin;
          if (bl.mes != null) {
            extrasH.push(linhaInfo('Balanço diário (' + C.MESES_CURTOS[bl.mes] + ', menor geração)', 'excedente solar ' + U.fmtSmart(bl.excedenteDia, 1) + ' | carga do banco ' +
              U.fmtSmart(bl.capCiclo / hb.eficiencia, 1) + ' | consumo noturno ' + U.fmtSmart(bl.noturnoDia, 1) + ' kWh'));
          }
          extrasH.push(linhaInfo('Utilização do banco na ciclagem', U.fmt(bl.utilizacao * 100, 0) + '%' + (baixo ? ' ⚠️' : ' ✅') + ' (reserva de backup ' + U.fmtSmart(bl.reservaUtil, 2) + ' kWh)', baixo ? 'alerta' : null));
        }
        extrasH.forEach(function (l) { infos.hibrido.appendChild(l); });
      }
      if (infos.cenarios) desenharComparativo();
      if (infos.preco) {
        const wp = r.kwp * 1000;
        const linhas = [];
        if (r.precoMargem) {
          if (r.incluiFV || !ehArm()) {
            linhas.push(linhaInfo('Kit fotovoltaico' + (p.kitManual ? ' (manual)' : ' (soma dos itens)'), U.brl(r.kit)),
              linhaInfo('Instalação (' + r.nModulos + ' módulos × ' + U.brl(r.instalacaoModulo) + ')', U.brl(r.instalacao)),
              linhaInfo('Infraestrutura CA', U.brl(r.infra)));
            if (r.outros) linhas.push(linhaInfo(r.outrosDescricao, U.brl(r.outros)));
          }
          if (r.kitArm || r.instalArm) linhas.push(linhaInfo('Armazenamento (equipamento)', U.brl(r.kitArm)), linhaInfo('Instalação do armazenamento', U.brl(r.instalArm - (r.incluiFV ? 0 : r.lucro + r.comissao))));
          const custo = r.total - r.lucro - r.comissao;
          linhas.push(linhaInfo('Custo direto', U.brl(custo)),
            linhaInfo('Lucro' + (r.lucroModo === 'pct' ? ' (' + U.fmtSmart(r.lucroPct * 100, 2) + '% do valor final)' : ' (valor fixo)'), U.brl(r.lucro)),
            linhaInfo('Comissão (' + U.fmtSmart(r.comissaoPct * 100, 2) + '% do valor final — não sai na proposta)', U.brl(r.comissao)),
            linhaInfo(ehArm() && r.cen ? 'Valor final — ' + r.cen.nome : 'Valor final da proposta', U.brl(r.total), 'destaque'));
          linhas.push(linhaInfo('Na proposta', 'somente o valor final (sem detalhamento)'));
          if (wp > 0) linhas.push(linhaInfo('Preço por Wp', 'R$ ' + U.fmt(r.total / wp, 2) + '/Wp'));
          if (r.contasMes && r.contasMes.max - r.contasMes.min > 0.5) {
            linhas.push(linhaInfo('Conta c/ sistema no ano 1', U.brl(r.contasMes.min) + ' (' + C.MESES_CURTOS[r.contasMes.mesMin] + ') a ' + U.brl(r.contasMes.max) + ' (' + C.MESES_CURTOS[r.contasMes.mesMax] + ')'));
          }
          infos.preco.replaceChildren.apply(infos.preco, linhas);
        } else {
        if (r.incluiFV || !ehArm()) {
          linhas.push(linhaInfo('Kit fotovoltaico' + (p.kitManual ? ' (manual)' : ' (soma dos itens)'), U.brl(r.kit)),
            linhaInfo('Infraestrutura CA', U.brl(r.infra)),
            linhaInfo('Mão de obra + projeto + homologação', U.brl(r.maoObra), r.maoObra < 0 ? 'alerta' : null));
          if (r.comissao) {
            linhas.push(linhaInfo('↳ Comissão (gerencial — não sai na proposta)', U.brl(r.comissao) + (r.total > 0 ? ' (' + U.fmt(r.comissao / r.total * 100, 1) + '% do total)' : '')),
              linhaInfo('↳ Mão de obra líquida', U.brl(r.maoObraLiquida), r.maoObraLiquida < 0 ? 'alerta' : null));
          }
          if (r.outros) linhas.push(linhaInfo(r.outrosDescricao, U.brl(r.outros)));
        }
        if (r.kitArm || r.instalArm) linhas.push(linhaInfo('Armazenamento (equipamento)', U.brl(r.kitArm)), linhaInfo('Instalação do armazenamento', U.brl(r.instalArm)));
        linhas.push(linhaInfo(ehArm() && r.cen ? 'Investimento — ' + r.cen.nome : 'Valor total', U.brl(r.total), 'destaque'));
        linhas.push(linhaInfo('Na proposta', 'somente o valor final (sem detalhamento)'));
        if (wp > 0) linhas.push(linhaInfo('Preço por Wp', 'R$ ' + U.fmt(r.total / wp, 2) + '/Wp'));
        if (r.contasMes && r.contasMes.max - r.contasMes.min > 0.5) {
          linhas.push(linhaInfo('Conta c/ sistema no ano 1', U.brl(r.contasMes.min) + ' (' + C.MESES_CURTOS[r.contasMes.mesMin] + ') a ' + U.brl(r.contasMes.max) + ' (' + C.MESES_CURTOS[r.contasMes.mesMax] + ')'));
        }
        infos.preco.replaceChildren.apply(infos.preco, linhas);
        }
      }
      const totItens = corpoItens && corpoItens.querySelector('[data-total-itens]');
      if (totItens) totItens.textContent = 'Soma dos itens: ' + U.brl(r.kitSoma);
      if (infos.pagamentos) desenharPagamentos();
      desenharResumo();
    }

    function desenharPagamentos() {
      const box = infos.pagamentos;
      box.innerHTML = '';
      if (!ctx.pagamentos.length) { box.appendChild(h('p.ajuda-sec', 'Nenhuma modalidade cadastrada (Cadastros › Pagamentos).')); return; }
      ctx.pagamentos.forEach(function (pg) {
        const marcado = p.pagamentosIds.indexOf(pg.id) >= 0;
        const sim = C.pagamentos(r.total, [Object.assign({}, pg, { ativo: true })])[0];
        const chk = h('input', {
          type: 'checkbox', checked: marcado, onchange: function () {
            const i = p.pagamentosIds.indexOf(pg.id);
            if (chk.checked && i < 0) p.pagamentosIds.push(pg.id);
            if (!chk.checked && i >= 0) p.pagamentosIds.splice(i, 1);
            sujo = true;
            desenharResumo();
          }
        });
        box.appendChild(h('label.pagamento', chk, h('span', sim.label), h('strong', sim.prazo + ' de ' + U.brl(sim.parcela))));
      });
    }

    const mini = h('canvas.mini-grafico', { width: 1800, height: 1100, title: 'Clique para ampliar' });
    let dadosMini = null;
    mini.addEventListener('click', function () {
      if (!dadosMini) return;
      const grande = h('canvas.mini-grafico', { width: 1800, height: 772 });
      App.Chart.desenharProducao(grande, dadosMini);
      UI.modal({ titulo: 'Estimativa de produção mensal', corpo: grande, largo: true, acoes: [{ label: 'Fechar' }] });
    });

    function valorTir(f) {
      return f.tir != null ? U.fmt(f.tir * 100, 1) + '% a.a.' : (f.tirAcima ? '> 1.000%' : '—');
    }

    function desenharComparativo() {
      const box = infos.cenarios;
      box.innerHTML = '';
      const todos = r.cenarios || [];
      document.querySelectorAll('[data-cenario]').forEach(function (card) {
        const c = todos.find(function (x) { return x.id === card.getAttribute('data-cenario'); });
        const selo = card.querySelector('.cenario-selo');
        card.classList.toggle('inativo', !(c && c.ativo));
        card.classList.toggle('recomendado', !!(r.recomendacao && c && r.recomendacao.id === c.id));
        if (!selo || !c) return;
        selo.textContent = !c.aplicavel ? 'Não se aplica' : (r.recomendacao && r.recomendacao.id === c.id ? '✅ Recomendado' : (r.cen && r.cen.id === c.id ? 'Na proposta' : ''));
        const nInput = card.querySelector('[data-k="cenarios.' + c.id + '.n"]');
        if (nInput) nInput.placeholder = c.aplicavel && c.n ? 'Auto: ' + c.n : '';
        const kwInput = card.querySelector('[data-k="cenarios.picos.reducaoKW"]');
        if (kwInput && c.id === 'picos') kwInput.placeholder = c.aplicavel ? 'Auto: ' + U.fmtSmart(C.reducaoAlvo(r, r.cenariosConfig.picos, r.premissas), 1) : '';
      });
      const av = r.cenariosAvaliados || [];
      if (!av.length) {
        box.appendChild(h('p.ajuda-sec', 'Nenhum cenário pôde ser avaliado. ' + (r.tarifas.faltando.length ? 'Informe as tarifas.' : 'Verifique consumo, equipamento e preços.')));
        return;
      }
      const linha = function (rot, fn, cls) {
        return h('tr' + (cls ? '.' + cls : ''), h('th', rot), av.map(function (c) { return h('td' + (r.recomendacao && r.recomendacao.id === c.id ? '.rec' : ''), fn(c)); }));
      };
      const u = r.unidadeArm;
      box.appendChild(h('div.tabela-rolagem', h('table.tabela.comparativo-tab',
        h('thead', h('tr', h('th', 'Indicador'), av.map(function (c) {
          return h('th' + (r.recomendacao && r.recomendacao.id === c.id ? '.rec' : ''), c.nome, r.recomendacao && r.recomendacao.id === c.id ? h('div.mini', '✅ recomendado') : null);
        }))),
        h('tbody',
          linha('Sistema FV', function (c) { return c.incluirFV && r.kwp ? U.kwp(r.kwp) + ' kWp' : '—'; }),
          linha('Armazenamento', function (c) { return c.n ? c.n + ' × ' + U.fmtSmart(u ? u.energia : 0, 2) + ' = ' + U.fmtSmart(c.capInstalada, 2) + ' kWh' : '—'; }),
          linha('Investimento', function (c) { return U.brl(c.investimento); }, 'forte'),
          linha('Benefício ano 1', function (c) { return U.brl(c.fin.beneficioAno1); }),
          linha('Payback simples', function (c) { return U.anosMeses(c.fin.paybackSimples); }),
          linha('VPL ' + (av[0].fin.horizonte) + ' anos', function (c) { return U.brl(c.fin.vpl); }, 'forte'),
          linha('TIR', function (c) { return valorTir(c.fin); }),
          linha('Autonomia (falta de energia)', function (c) { return c.metricas && c.metricas.autonomiaH ? '≈ ' + U.fmtSmart(c.metricas.autonomiaH, 1) + ' h' : '—'; }),
          linha('Redução de demanda', function (c) { return c.fin.reducaoKW1 ? U.fmtSmart(c.fin.reducaoKW1, 1) + ' kW' : '—'; }),
          linha('Energia deslocada (ano 1)', function (c) { return c.fin.kwhDeslocadosAno1 ? U.fmt(c.fin.kwhDeslocadosAno1, 0) + ' kWh' : '—'; })))));
      const naoAplic = todos.filter(function (c) { return c.ativo && !c.aplicavel; });
      if (naoAplic.length) box.appendChild(h('p.ajuda-sec', naoAplic.map(function (c) { return c.nome + ': ' + c.motivoNA; }).join(' · ')));
      if (r.recomendacao) {
        box.appendChild(h('div.recomendacao', h('strong', '✅ Recomendação: ' + r.recomendacao.nome),
          h('ul', r.recomendacao.motivos.map(function (m) { return h('li', m); }))));
      }
    }

    function desenharResumo() {
      const f = r.fin;
      resumo.innerHTML = '';
      const kpi = function (rot, val, cls) { return h('div.kpi' + (cls ? '.' + cls : ''), h('span', rot), h('strong', val)); };
      const selo = { ongrid: ['On-Grid', 'azul'], hibrido: ['Híbrido', 'roxo'], offgrid: ['Off-Grid', 'ok'], bess: ['BESS', 'roxo'] }[p.tipoSistema] || ['On-Grid', 'azul'];
      const temFV = r.incluiFV && r.kwp > 0;
      const ogR = r.offgridAtivo && r.offgrid && r.offgrid.meses ? r.offgrid : null;
      const mcR = ogR ? ogR.meses[ogR.mesCritico] : null;
      const blocos = ogR ? [
        h('div.resumo-topo', UI.badge(selo[0], selo[1]), UI.badge('Isolado da rede', 'cinza'),
          UI.badge((D.STATUS.find(function (s) { return s.id === p.status; }) || D.STATUS[0]).label, 'cinza'), sujo ? UI.badge('Não salvo', 'ambar') : null),
        h('div.kpis',
          kpi('Potência', U.kwp(r.kwp) + ' kWp', 'grande'),
          kpi('Módulos', r.modulo ? r.nModulos + ' × ' + r.modulo.potencia + ' Wp' : '—'),
          kpi('Inversor', r.inversor ? r.nInversores + ' × ' + U.fmtSmart(r.inversor.potencia, 2) + ' kW' : '—'),
          kpi('Demanda', U.fmtSmart(ogR.demandaDiaMax, 2) + ' kWh/dia'),
          kpi('Mês crítico', C.MESES_CURTOS[ogR.mesCritico] + ' · ' + U.fmt(mcR.cobertura * 100, 0) + '%', mcR.cobertura + 1e-9 < 1 ? 'alerta' : null),
          kpi('Baterias', r.hibrido && r.hibrido.nBaterias ? U.fmtSmart(r.hibrido.capInstalada, 2) + ' kWh' : '—'),
          kpi('Autonomia', ogR.autonomiaDias ? '≈ ' + U.fmtSmart(ogR.autonomiaDias, 1) + ' dia(s)' : '—', ogR.autonomiaDias + 0.01 < ogR.autonomiaDesejada ? 'alerta' : null)),
        h('div.kpis',
          kpi('Investimento', U.brl(r.total), 'grande'),
          f && !f.semComparacao ? kpi('Diesel evitado mês 1', U.brl(f.economiaMes1), 'verde') : null,
          f && !f.semComparacao ? kpi('Payback × diesel', r.total > 0 ? U.anosMeses(f.paybackSimples) : '—') : null,
          f && !f.semComparacao ? kpi('TIR', valorTir(f)) : null,
          f && !f.semComparacao ? kpi('VPL ' + f.horizonte + ' anos', U.brl(f.vpl)) : null,
          f && !f.semComparacao ? kpi('Diesel evitado', U.fmt(f.litrosAno, 0) + ' L/ano') : null),
        temFV ? mini : null
      ] : [
        h('div.resumo-topo', UI.badge(selo[0], selo[1]), UI.badge('Grupo ' + r.grupo + ' · ' + r.modalidade.curto, 'cinza'),
          UI.badge((D.STATUS.find(function (s) { return s.id === p.status; }) || D.STATUS[0]).label, 'cinza'), sujo ? UI.badge('Não salvo', 'ambar') : null),
        r.cen && r.comparar ? h('div.cenario-escolhido', h('span', 'Cenário na proposta'), h('strong', r.cen.nome),
          r.recomendacao && r.recomendacao.id === r.cen.id ? UI.badge('Recomendado', 'ok') : (r.recomendacao ? UI.badge('Recomendado: ' + r.recomendacao.nome, 'ambar') : null)) : null,
        temFV ? h('div.kpis',
          kpi('Potência', U.kwp(r.kwp) + ' kWp', 'grande'),
          kpi('Módulos', r.modulo ? r.nModulos + ' × ' + r.modulo.potencia + ' Wp' : '—'),
          kpi(r.micro ? 'Microinversores' : 'Inversor', r.inversor ? r.nInversores + ' × ' + U.fmtSmart(r.inversor.potencia, 2) + ' kW' : '—'),
          kpi('FDG (Pcc/Pca)', r.kwp && r.fdg ? U.fmt(r.fdg, 3) : '—', r.kwp && r.fdg && !r.fdgOk ? 'alerta' : null),
          kpi('Geração', U.fmt(r.geracaoMensal, 0) + ' kWh/mês'),
          kpi('Cobertura', U.fmt(r.cobertura * 100, 0) + '%')) : null,
        r.hibrido && r.cen && r.cen.n ? h('div.kpis',
          kpi(r.bessAtivo ? 'BESS' : 'Baterias', U.fmtSmart(r.hibrido.capInstalada || 0, 2) + ' kWh', temFV ? null : 'grande'),
          kpi('Potência armaz.', U.fmtSmart(r.hibrido.potenciaArm || 0, 2) + ' kW'),
          kpi('Autonomia', r.hibrido.autonomiaEstimada != null ? '≈ ' + U.fmtSmart(r.hibrido.autonomiaEstimada, 1) + ' h' : '—'),
          r.fin.reducaoKW1 ? kpi('Redução demanda', U.fmtSmart(r.fin.reducaoKW1, 1) + ' kW') : null) : null,
        h('div.kpis',
          kpi('Investimento', U.brl(r.total), 'grande'),
          kpi('Economia mês 1', U.brl(f.economiaMes1), 'verde'),
          kpi('Payback', r.total > 0 ? U.anosMeses(f.paybackSimples) : '—'),
          kpi('Payback desc.', r.total > 0 ? U.anosMeses(f.paybackDescontado) : '—'),
          kpi('TIR', valorTir(f)),
          kpi('VPL ' + f.horizonte + ' anos', U.brl(f.vpl))),
        f.ecr ? h('div.ecr-resumo', h('strong', f.ecr.modo === 'incluso' ? 'ECR incluído nos valores' : 'ECR só no comparativo'),
          h('span', U.brl(f.ecr.primeiro.ecrMes) + '/mês em ' + f.ecr.primeiro.ano + ' · fator ' + U.fmtSmart(f.ecr.fator * 100, 1) + '%'),
          h('span', 'Conta ' + U.fmt(C.reducaoConta(f.ecr.com.anos[f.ecr.primeiro.n - 1]) * 100, 0) + '% menor em ' + f.ecr.primeiro.ano + ' com o ECR (sem o ECR: ' +
            U.fmt(C.reducaoConta(f.ecr.sem.anos[f.ecr.primeiro.n - 1]) * 100, 0) + '%)'),
          h('span', 'Payback ' + (r.total > 0 ? U.anosMeses(f.ecr.sem.paybackSimples) + ' sem → ' + U.anosMeses(f.ecr.com.paybackSimples) + ' com o ECR' : '—'))) : null,
        r.horaCerta ? (function (hc) {
          const cp = hc.comparativo;
          const pl = hc.plana;
          return h('div.hc-resumo', h('strong', hc.desde != null ? 'Tarifa Hora Certa a partir de ' + hc.desde : 'Tarifa Hora Certa só sem o sistema (' + hc.desdeSem + ')'),
            h('span', hc.motivo.charAt(0).toUpperCase() + hc.motivo.slice(1)),
            hc.desde != null && hc.desdeSem != null && hc.desdeSem !== hc.desde ? h('span', 'Sem o sistema, a conta entraria em ' + hc.desdeSem) : null,
            pl ? h('span', 'Tarifa plana temporária (+' + U.fmtSmart(pl.fator * 100, 1) + '%)' + (pl.ate != null ? ' até ' + pl.ate : '') +
              (pl.ateSem != null ? (pl.ate != null ? '; sem o sistema, até ' : ' sem o sistema até ') + pl.ateSem : '') + ': o cálculo usa a conta mais barata') : null,
            cp ? h('span', 'Conta com o sistema em ' + cp.ano + ': ' + U.brl(cp.hc.contaCom) + ' (convencional: ' + U.brl(cp.conv.contaCom) + ')') : null,
            (function () {
              const a = cp && r.fin && r.fin.anos ? r.fin.anos.find(function (x) { return x.ano === cp.ano; }) : null;
              if (!a || !a.creditoPostos) return null;
              const k = function (v) { return U.fmt(v || 0, 0); };
              return h('span', 'Créditos em ' + cp.ano + ': ' + k(a.creditoPostos.fp) + ' kWh no fora de ponta, ' + k(a.creditoPostos.p) + ' na ponta (abatem ' + k(a.compPostos.p) + '), ' +
                k(a.creditoPostos.i) + ' no intermediário; sobram ' + k(a.creditoSobraMes) + ' kWh/mês' + (a.creditoOutraMes > 0.5 ? ' (' + k(a.creditoOutraMes) + ' vão para a outra unidade)' : ''));
            })(),
            cp ? h('span', 'Payback ' + U.anosMeses(cp.fin.conv.payback) + ' na convencional → ' + U.anosMeses(cp.fin.hc.payback) + ' com a Hora Certa') : null);
        })(r.horaCerta) : null,
        r.otimizacao ? (function (ot) {
          const base = ot.solucoes[0], mi = ot.ideal, mn = ot.menor;
          const kw = function (v) { return U.fmt(v, 0) + ' kWh/mês'; };
          return h('div.otim-resumo', h('strong', 'Controle de injeção (' + ot.ano + '): ' + mi.nome),
            h('span', 'Injeção hoje: ' + kw(base.injetadaMes) + ' · custo ' + U.brl(ot.custoRedeMes) + '/mês'),
            mi.id !== 'base' ? h('span', 'Melhor: ' + kw(mi.injetadaMes) + ', conta ' + U.brl(mi.contaCom) + (mi.extra > 0 ? ' (+' + U.brl(mi.extra) + ')' : '')) : null,
            mn.id !== mi.id ? h('span', 'Menor injeção: ' + kw(mn.injetadaMes) + ', conta ' + U.brl(mn.contaCom) + ' (+' + U.brl(mn.extra) + ')') : null);
        })(r.otimizacao) : null,
        temFV ? mini : null
      ];
      blocos.forEach(function (b) { if (b) resumo.appendChild(b); });
      if (temFV) {
        dadosMini = App.Documento.dadosGrafico(r, ctx);
        App.Chart.desenharProducao(mini, Object.assign({}, dadosMini, { compacto: true, titulo: 'Produção mensal — ' + U.kwp(r.kwp) + ' kWp' }));
      }
      if (r.alertas.length) {
        resumo.appendChild(h('ul.alertas', r.alertas.map(function (a) { return h('li.' + a.nivel, a.msg); })));
      } else {
        resumo.appendChild(h('p.tudo-ok', '✅ Dimensionamento sem alertas.'));
      }
      resumo.appendChild(h('div.resumo-acoes',
        h('button.btn', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar'),
        h('button.btn', { type: 'button', onclick: function () { gerar('docx'); } }, '⬇ Word'),
        h('button.btn.primario', { type: 'button', onclick: function () { gerar('pdf'); } }, '⬇ PDF')));
      // proposta aprovada: atalho para a gestão da instalação
      if (p.id && p.status === 'aprovada' && App.abrirInstalacao) {
        const inst = App.instalacaoDaProposta(p.id);
        resumo.appendChild(h('button.btn.instalacao-atalho', { type: 'button', onclick: function () { App.abrirInstalacao(p); } },
          inst ? '🏗 Abrir a instalação (' + Math.round(App.Instalacao.progresso(inst).pct * 100) + '% concluída)' : '🏗 Iniciar a instalação'));
      }
      // proposta aprovada: pedidos de compra com os itens dela (o seletor marca o que falta pedir)
      if (p.id && p.status === 'aprovada' && App.Acesso.podeGravar('compras')) {
        const instC = App.instalacaoDaProposta ? App.instalacaoDaProposta(p.id) : null;
        const peds = S.list('compras').filter(function (x) { return x.situacao !== 'cancelado' && (x.propostaId === p.id || (instC && x.instalacaoId === instC.id)); })
          .sort(function (a, b) { return String(a.numero).localeCompare(String(b.numero)); });
        resumo.appendChild(h('a.btn.instalacao-atalho.btn-gerar-pedido', { href: '#/compra/nova?proposta=' + p.id }, peds.length ? '🛒 Gerar outro pedido de compra' : '🛒 Gerar pedido de compra'));
        if (peds.length) {
          resumo.appendChild(h('p.pedidos-da-proposta', 'Pedidos desta proposta: ', peds.map(function (x, i) {
            const sit = App.Compra.SITUACOES.find(function (y) { return y.id === x.situacao; }) || {};
            return h('span', i ? ' · ' : '', h('a', { href: '#/compra/' + x.id }, x.numero || 'sem número'), ' (' + [x.fornecedor && x.fornecedor.nome, (sit.label || '').toLowerCase()].filter(Boolean).join(', ') + ')');
          })));
        }
      }
      // proposta aprovada: recibos de pagamento (financeiro)
      if (p.id && p.status === 'aprovada' && App.recibosDoDocumento) {
        const rcs = App.recibosDoDocumento('proposta', p);
        if (rcs) resumo.appendChild(rcs);
      }
    }

    /* ---------------- salvar / gerar */

    function salvar(avisar) {
      if (!p.clienteId) { UI.toast('Selecione o cliente antes de salvar.', 'erro'); secoes.cliente.el.scrollIntoView({ behavior: 'smooth' }); return false; }
      const cli = ctx.clientes.find(function (x) { return x.id === p.clienteId; });
      const novo = !p.id;
      if (novo) {
        // número definitivo atribuído no primeiro salvamento: sempre o próximo livre da data de emissão
        const n = S.proximoNumero(p.data);
        p.numero = n.numero;
        p._seq = n;
      }
      const seq = p._seq;
      delete p._seq;
      p.clienteNome = cli ? cli.nome : '';
      p.resumo = {
        kwp: r.incluiFV ? r.kwp : 0, total: r.total, kwh: r.hibrido && r.cen && r.cen.n ? r.hibrido.capInstalada : 0,
        payback: r.fin.paybackSimples, geracao: r.geracaoMensal, cidade: r.cidade,
        cenario: r.comparar && r.cen ? r.cen.nome : '', grupo: r.grupo + ' ' + r.modalidade.curto
      };
      try { S.save('propostas', p); } catch (e) { UI.toast(e.message, 'erro'); return false; }
      if (seq) S.reservarNumero(seq.dia, seq.seq, seq.chave);
      // lead de onde a proposta saiu: fica ligado a ela (e passa para a etapa "Proposta")
      if (p.leadId && App.Leads) {
        const ld = S.get('leads', p.leadId);
        if (ld && ld.propostaId !== p.id) { const sess = App.Acesso.sessao(); App.Leads.ligarProposta(ld, p, sess && sess.nome); S.save('leads', ld); }
      }
      sujo = false;
      if (doTelhado) App.Telhado.esquecer(p.id);
      if (novo) UI.substituirHash('#/proposta/' + p.id);
      desenhar('ident');
      atualizar();
      if (avisar) UI.toast('Proposta ' + p.numero + ' salva.', 'ok');
      return true;
    }

    async function gerar(formato) {
      atualizar();
      const erros = r.alertas.filter(function (a) { return a.nivel === 'erro'; });
      if (!p.clienteId) { UI.toast('Selecione o cliente.', 'erro'); return; }
      if (erros.length) {
        const continuar = await UI.confirmar('Há pendências no dimensionamento: ' + erros.map(function (e) { return e.msg; }).join(' ') + ' Gerar mesmo assim?', 'Gerar mesmo assim');
        if (!continuar) return;
      }
      if (sujo && !salvar(false)) return;
      const botao = formato === 'pdf' ? btnPdf : btnDocx;
      const rotulo = botao.textContent;
      botao.disabled = true;
      botao.textContent = 'Gerando…';
      try {
        const g = formato === 'pdf' ? await App.Pdf.gerar(p, ctx) : await App.Docx.gerar(p, ctx);
        U.download(g.blob, g.nome);
        UI.toast('Proposta gerada: ' + g.nome, 'ok');
      } catch (e) {
        console.error(e);
        UI.toast('Falha ao gerar o documento: ' + e.message, 'erro');
      } finally {
        botao.disabled = false;
        botao.textContent = rotulo;
      }
    }

    desenharTudo();
    atualizar();
    // proposta nova ainda não alterada pelo usuário: sair sem pedir confirmação
    if (!id) inicial = JSON.stringify(p);
    if (kitNovo) {
      sujo = true;
      UI.toast('Kit atualizado: ' + U.brl(kitNovo.antes) + ' → ' + U.brl(kitNovo.depois) + ' ("' + (kitNovo.kit.nome || '') + '").' +
        (r && resumoSalvo && Math.abs(r.total - resumoSalvo) >= 0.01 ? ' Valor da proposta ' + U.brl(resumoSalvo) + ' → ' + U.brl(r.total) + '.' : '') + ' Salve para manter.', 'ok');
      desenhar('materiais');
      pintarKit();
    }
    if (custosNovos) {
      sujo = true;
      UI.toast('Custos atualizados pelos pedidos de compra (' + custosNovos.n + (custosNovos.n === 1 ? ' material' : ' materiais') + ')' +
        (r && resumoSalvo && Math.abs(r.total - resumoSalvo) >= 0.01 ? ': valor da proposta ' + U.brl(resumoSalvo) + ' → ' + U.brl(r.total) : '') + '. Salve para manter.', 'ok');
      desenhar('materiais');
    }
    // volta do Telhado 3D ("Usar na proposta"): o estudo entra no cálculo e a proposta é gravada
    const t3 = App.Telhado && App.Telhado.pendente;
    if (App.Telhado) App.Telhado.pendente = null;
    if (t3 && id && t3.id === id) {
      const total = r.total;
      p.telhado3d = t3.telhado3d; p.sombraModo = t3.sombraModo; doTelhado = true;
      if (C.calcular(p, ctx).nModulos !== t3.nModulos) { p.nModulos = t3.nModulos; desenhar('sistema'); }
      sujo = true;
      desenhar('telhado3d'); atualizar();
      const gravada = !kitNovo && !custosNovos && p.status !== 'aprovada' && salvar(false);   // proposta aprovada só muda com o Salvar
      UI.toast('Estudo do telhado na proposta: ' + U.fmt(r.geracaoMensal, 0) + ' kWh por mês, com ' + U.fmt(r.telhado3d ? r.telhado3d.perda * 100 : 0, 1) + '% de perda por sombra.' +
        (r.telhado3d && r.telhado3d.pagina ? ' A página das sombras sai na proposta.' : ' Sem a página das sombras.') +
        (Math.abs(r.total - total) >= 0.01 ? ' Valor da proposta ' + U.brl(total) + ' → ' + U.brl(r.total) + '.' : '') + (gravada ? '' : ' Salve para manter.'), 'ok', 6000);
      setTimeout(function () { if (document.body.contains(secoes.telhado3d.el)) irPara(secoes.telhado3d.el, 'auto'); }, 80);
    }
  }
})(window.App);
