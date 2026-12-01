/*
 * Execução › Quadros elétricos: quadro de cargas e diagramas unifilar e multifilar dos quadros de distribuição, no padrão do
 * AltoQi. Cada registro é o projeto de uma obra com um ou mais quadros (QDG, QD-1, QD-2…), cada um alimentado pelo padrão de
 * entrada ou por outro quadro — o quadro alimentado entra como circuito no de origem. Os circuitos são dimensionados ao digitar
 * (NBR 5410, App.QuadroCalc); a prancha A1 de cada quadro aparece na tela e o projeto sai em PDF (uma página por quadro e, com
 * quadros subordinados, antes delas o unifilar geral) e em DXF para o AutoCAD (App.QuadroDesenho).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, UI = App.UI, S = App.Store;
  const h = U.h;
  const COL = 'quadros';
  // NBR 5410: neutro azul-claro e PE verde-amarelo (ou verde); as fases com outras cores (o padrão do AltoQi é branco, preto e vermelho)
  const CORES_FASE = ['Preto', 'Vermelho', 'Marrom', 'Branco', 'Cinza'];

  function QC() { return App.QuadroCalc; }
  function QD() { return App.QuadroDesenho; }

  function cliente(p) { return (p && p.clienteId && S.get('clientes', p.clienteId)) || null; }
  function contexto(p) { return { empresa: S.config().empresa || {}, cliente: cliente(p) || {} }; }
  function rotulo(p) { const c = cliente(p); return (c && c.nome) || p.obra || '—'; }
  function nomeArquivo(p, ext) {
    const c = cliente(p);
    return ['Quadros', U.slug((c && c.nome) || p.obra || 'Obra')].join('-') + '.' + ext;
  }

  async function baixarPdf(p, botao) {
    const rot = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = 'Gerando…'; }
    try {
      const lista = QD().montarProjeto(p, contexto(p));
      let logo = null;
      try { logo = (await App.Documento.prepararLogo((S.config().empresa || {}).logo)).dataURL; } catch (e) { logo = null; }
      const bytes = await QD().pdf(lista, { logo: logo, titulo: 'Quadros de cargas e diagramas - ' + rotulo(p) });
      U.download(new Blob([bytes], { type: 'application/pdf' }), nomeArquivo(p, 'pdf'));
      UI.toast('Pranchas geradas (' + lista.length + (lista.length > 1 ? ' folhas' : ' folha') + '): ' + nomeArquivo(p, 'pdf'), 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar o PDF: ' + e.message, 'erro');
    } finally {
      if (botao) { botao.disabled = false; botao.textContent = rot; }
    }
  }

  function baixarDxf(p) {
    try {
      const lista = QD().montarProjeto(p, contexto(p));
      U.download(new Blob([QD().dxf(lista)], { type: 'application/dxf' }), nomeArquivo(p, 'dxf'));
      UI.toast('DXF gerado: ' + nomeArquivo(p, 'dxf') + ' (abre no AutoCAD; folhas A1 em mm' + (lista.length > 1 ? ', lado a lado' : '') + ').', 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar o DXF: ' + e.message, 'erro');
    }
  }

  /* ------------------------------------------------------------ lista */

  UI.rota('/quadros', function (cont) {
    const filtro = { q: '' };
    const box = h('div.card.sem-pad');
    function desenhar() {
      let lista = S.list(COL).map(function (x) { return QC().normalizar(U.clone(x)); });
      const t = filtro.q.trim().toLowerCase();
      if (t) lista = lista.filter(function (p) { return [p.obra, rotulo(p), p.quadros.map(function (q) { return q.nome + ' ' + q.descricao; }).join(' ')].join(' ').toLowerCase().indexOf(t) >= 0; });
      lista.sort(function (a, b) { return String(b.atualizadoEm || '').localeCompare(String(a.atualizadoEm || '')); });
      box.innerHTML = '';
      if (!lista.length) {
        box.appendChild(h('div.vazio', h('p', S.list(COL).length ? 'Nenhum projeto encontrado.' : 'Nenhum quadro elétrico ainda.'),
          h('a.btn.primario', { href: '#/quadro/novo' }, '+ Novo projeto de quadros')));
        return;
      }
      const tb = h('tbody');
      lista.forEach(function (p) {
        let r = null;
        try { r = QC().dimensionarProjeto(p); } catch (e) { r = null; }
        const raizes = r ? r.ordem.filter(function (id) { return !r.pai[id]; }) : [];
        const inst = raizes.reduce(function (a, id) { return a + r.porQuadro[id].inst; }, 0);
        tb.appendChild(h('tr', { onclick: function (e) { if (!e.target.closest('button')) UI.ir('#/quadro/' + p.id); } },
          h('td', h('strong', rotulo(p)), h('div.mini', p.obra && cliente(p) ? p.obra : '')),
          h('td', p.quadros.map(function (q) { return q.nome; }).join(', ')),
          h('td.num', String(p.quadros.reduce(function (a, q) { return a + q.circuitos.filter(function (c) { return c.tipo !== 'quadro'; }).length; }, 0))),
          h('td.num', r ? U.fmt(inst / 1000, 2) + ' kW' : '—'),
          h('td', r ? raizes.map(function (id) { return r.quadros[id].nome + ' ' + r.porQuadro[id].dg.polos + 'P ' + r.porQuadro[id].dg.corrente + ' A'; }).join(', ') : '—'),
          h('td', U.dataBR(String(p.atualizadoEm || '').slice(0, 10))),
          h('td.acoes-col',
            h('button.btn-icone', { type: 'button', title: 'PDF das pranchas', 'aria-label': 'PDF das pranchas', onclick: function (ev) { baixarPdf(p, ev.currentTarget); } }, '⬇'),
            h('button.btn-icone.perigo', {
              type: 'button', title: 'Excluir', 'aria-label': 'Excluir', onclick: async function () {
                if (await UI.confirmar('Excluir o projeto de quadros de ' + rotulo(p) + ' (' + p.quadros.length + (p.quadros.length > 1 ? ' quadros' : ' quadro') + ')? Esta ação não pode ser desfeita.', 'Excluir', true)) {
                  S.remove(COL, p.id); UI.toast('Projeto excluído.'); desenhar();
                }
              }
            }, '🗑'))));
      });
      box.appendChild(h('div.tabela-rolagem', h('table.tabela',
        h('thead', h('tr', h('th', 'Cliente / obra'), h('th', 'Quadros'), h('th.num', 'Circuitos'), h('th.num', 'Instalada'), h('th', 'Disjuntor geral'), h('th', 'Atualizado'), h('th.acoes-col', ''))),
        tb)));
    }
    const busca = h('input.busca', { type: 'search', placeholder: 'Cliente, obra ou quadro…', oninput: function () { filtro.q = busca.value; desenhar(); } });
    cont.appendChild(UI.cabecalho('Quadros elétricos', 'Quadro de cargas e diagramas unifilar e multifilar dos quadros de distribuição (NBR 5410, padrão AltoQi) — um ou mais quadros por obra, em PDF e DXF.', [
      busca, h('a.btn.primario', { href: '#/quadro/novo' }, '+ Novo projeto de quadros')
    ]));
    cont.appendChild(box);
    desenhar();
  });

  /* ------------------------------------------------------------ editor */

  UI.rota('/quadro/novo', function (cont, params, qs) { editor(cont, null, qs); });
  UI.rota('/quadro/:id', function (cont, params) { editor(cont, params.id); });

  function editor(cont, id, qs) {
    let p;
    if (id) {
      const salvo = S.get(COL, id);
      if (!salvo) { UI.toast('Projeto não encontrado.', 'erro'); UI.ir('#/quadros'); return; }
      p = QC().normalizar(U.clone(salvo));
    } else {
      p = QC().novoProjeto();
      p.data = U.todayISO();
      if (qs && qs.get('cliente')) p.clienteId = qs.get('cliente');
      QC().balancearQuadro(p, p.quadros[0].id);
    }
    let sujo = !id;
    let sel = p.quadros[0].id;
    UI.guarda = function () { return !sujo || confirm('O projeto tem alterações não salvas. Deseja sair mesmo assim?'); };

    const quadro = function () { return p.quadros.find(function (q) { return q.id === sel; }) || p.quadros[0]; };
    const titulo = h('h1', id ? 'Quadros — ' + rotulo(p) : 'Novo projeto de quadros');
    const btnPdf = h('button.btn.primario', { type: 'button', onclick: function () { if (salvar(false)) baixarPdf(p, btnPdf); } }, '⬇ PDF (A1)');
    const btnDxf = h('button.btn', { type: 'button', onclick: function () { if (salvar(false)) baixarDxf(p); } }, '⬇ DXF (AutoCAD)');
    cont.appendChild(h('div.pagina-topo',
      h('div', titulo, h('p.sub', 'Um ou mais quadros por obra (QDG, QD-1…), cada um alimentado pelo padrão de entrada ou por outro quadro. Os circuitos são dimensionados pela NBR 5410 enquanto você digita; o PDF sai com uma prancha A1 por quadro.')),
      h('div.acoes', h('a.btn', { href: '#/quadros' }, '← Quadros'), h('button.btn', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar'), btnDxf, btnPdf)));

    function mudou() { sujo = true; agendar(); }

    // ---- dados da obra (comuns a todos os quadros)
    const clientes = S.list('clientes').slice().sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), 'pt-BR'); });
    const defsObra = [
      { k: 'clienteId', label: 'Cliente (carimbo)', type: 'select', options: [{ v: '', t: '— sem cliente —' }].concat(clientes.map(function (c) { return { v: c.id, t: c.nome }; })) },
      { k: 'obra', label: 'Obra (carimbo)', placeholder: 'Ex.: Restaurante — reforma elétrica e aumento de carga', cls: 'span2' },
      { k: 'data', label: 'Data', type: 'date' },
      { k: 'endereco', label: 'Endereço da obra', placeholder: 'Vazio = endereço do cliente', cls: 'span2' },
      { k: 'tensao', label: 'Tensão (F-N / F-F)', type: 'select', options: [{ v: '127/220', t: '127/220 V' }, { v: '220/380', t: '220/380 V' }] },
      { k: 'aterramento', label: 'Esquema de aterramento', type: 'select', options: ['TN-S', 'TN-C-S', 'TT'] },
      { k: 'temperatura', label: 'Temperatura ambiente', type: 'number', suffix: '°C' },
      { k: 'metodo', label: 'Método de instalação dos circuitos', type: 'select', options: [{ v: 'B1', t: 'B1 — eletroduto embutido/aparente' }, { v: 'D', t: 'D — eletroduto enterrado' }] },
      { k: 'dvCircuito', label: 'Queda máx. no circuito', type: 'number', suffix: '%' },
      { k: 'dvTotal', label: 'Queda máx. total (desde a entrada)', type: 'number', suffix: '%' },
      { k: 'iccCircuitos', label: 'Icc dos disjuntores dos circuitos', type: 'number', suffix: 'kA' },
      { k: 'disjuntorMin', label: 'Menor disjuntor adotado', type: 'select', options: [{ v: 6, t: '6 A' }, { v: 10, t: '10 A' }, { v: 16, t: '16 A' }] },
      { k: 'condutoMin', label: 'Menor eletroduto adotado', type: 'select', options: ['1/2"', '3/4"', '1"'] },
      { secao: 'Cores dos condutores (multifilar e notas)' },
      { k: 'cores.R', label: 'Fase R', type: 'select', options: CORES_FASE }, { k: 'cores.S', label: 'Fase S', type: 'select', options: CORES_FASE },
      { k: 'cores.T', label: 'Fase T', type: 'select', options: CORES_FASE }, { k: 'cores.N', label: 'Neutro', type: 'select', options: ['Azul-claro', 'Azul'] },
      { k: 'cores.PE', label: 'Proteção (PE)', type: 'select', options: ['Verde-amarelo', 'Verde'] }
    ];
    cont.appendChild(h('div.card', h('h3', 'Dados da obra (todos os quadros)'), UI.grade(defsObra, p, function (k) {
      if (k === 'clienteId' || k === 'obra') titulo.textContent = 'Quadros — ' + rotulo(p);
      mudou();
    }, 4)));

    // ---- quadros: abas
    const abas = h('div.quadro-abas');
    const painel = h('div');
    cont.appendChild(h('div.card.quadro-card-abas',
      h('div.quadro-circ-topo', h('h3', 'Quadros da obra'),
        h('div.acoes', h('button.btn', {
          type: 'button', title: 'Novo quadro alimentado pelo quadro aberto', onclick: function () {
            const n = p.quadros.length;
            const novo = QC().novoQuadro('QD-' + n, 'Quadro de distribuição');
            novo.origem = sel;
            novo.circuitos = [];
            p.quadros.push(novo);
            QC().sincronizar(p);
            sel = novo.id; sujo = true; redesenharTudo();
            UI.toast(novo.nome + ' incluído, alimentado pelo ' + (p.quadros.find(function (q) { return q.id === novo.origem; }) || {}).nome + '. Ajuste em "Alimentado por".', 'ok');
          }
        }, '+ Quadro'))),
      h('p.ajuda-sec', 'Cada quadro tem a sua prancha. O quadro alimentado por outro entra como circuito no de origem (em verde), com a potência instalada, as fases e o cabo e o disjuntor do seu alimentador; a queda de tensão total conta desde o padrão de entrada.'),
      abas));
    cont.appendChild(painel);

    function desenharAbas() {
      abas.innerHTML = '';
      p.quadros.forEach(function (q) {
        const orig = q.origem ? (p.quadros.find(function (x) { return x.id === q.origem; }) || {}).nome : 'entrada';
        abas.appendChild(h('button.quadro-aba' + (q.id === sel ? '.ativa' : ''), {
          type: 'button', title: 'Abrir o ' + (q.nome || 'quadro'),
          onclick: function () { sel = q.id; redesenharTudo(); }
        }, h('strong', q.nome || 'QD'), h('small', ' ← ' + orig)));
      });
    }

    // ---- painel do quadro aberto
    let celulas = [], resumoBox, avisosBox, tabelaBox, previa, aplicarZoom;
    let verGeral = false; // prévia do unifilar geral (com os quadros subordinados) em vez da prancha do quadro
    function desenharPainel() {
      painel.innerHTML = '';
      const q = quadro();
      const desc = QC().descendentes(p, q.id);
      const origens = [{ v: '', t: 'Padrão de entrada (medição)' }].concat(p.quadros.filter(function (x) { return x.id !== q.id && desc.indexOf(x.id) < 0; }).map(function (x) { return { v: x.id, t: x.nome }; }));
      const defsQuadro = [
        { k: 'nome', label: 'Nome do quadro', placeholder: 'QDG' },
        { k: 'descricao', label: 'Descrição', placeholder: 'Quadro de distribuição geral', cls: 'span2' },
        { k: 'origem', label: 'Alimentado por', type: 'select', options: origens },
        { k: 'ligacao', label: 'Ligação do quadro', type: 'select', options: [{ v: 'tri', t: 'Trifásica (3F+N)' }, { v: 'bi', t: 'Bifásica (2F+N)' }, { v: 'mono', t: 'Monofásica (F+N)' }] },
        { k: 'fd', label: 'Fator de demanda', type: 'number', help: 'Demandada = instalada × FD (alimentador e disjuntor geral deste quadro).' },
        { k: 'montagem', label: 'Quadro', type: 'select', options: [{ v: 'sobrepor', t: 'De sobrepor' }, { v: 'embutir', t: 'De embutir' }] },
        { k: 'reservaModulos', label: 'Reserva de módulos', type: 'number', suffix: '%' }
      ];
      const cardQ = h('div.card', h('div.quadro-circ-topo', h('h3', 'Quadro ' + (q.nome || '')),
        h('div.acoes',
          h('button.btn', {
            type: 'button', onclick: function () {
              const c = U.clone(q); c.id = ''; c.nome = (q.nome || 'QD') + ' (cópia)';
              c.circuitos = c.circuitos.filter(function (x) { return x.tipo !== 'quadro'; });
              const nq = Object.assign(QC().novoQuadro(c.nome), c); nq.id = QC().novoQuadro().id;
              p.quadros.push(nq); QC().sincronizar(p); sel = nq.id; sujo = true; redesenharTudo();
            }
          }, '⧉ Duplicar quadro'),
          h('button.btn.perigo', {
            type: 'button', onclick: async function () {
              if (p.quadros.length < 2) { UI.toast('O projeto precisa de pelo menos um quadro.', 'erro'); return; }
              if (!(await UI.confirmar('Excluir o quadro ' + q.nome + '? Os quadros alimentados por ele passam para a origem dele.', 'Excluir', true))) return;
              p.quadros.forEach(function (x) { if (x.origem === q.id) x.origem = q.origem || ''; });
              p.quadros = p.quadros.filter(function (x) { return x.id !== q.id; });
              QC().sincronizar(p); sel = p.quadros[0].id; sujo = true; redesenharTudo();
            }
          }, '🗑 Excluir quadro'))),
      UI.grade(defsQuadro, q, function (k) {
        if (k === 'ligacao') { q.circuitos.forEach(function (c) { if (c.tipo !== 'quadro') c.fases = QC().fasesCircuito(c, q); }); }
        if (k === 'origem' || k === 'ligacao' || k === 'nome') { QC().sincronizar(p); sujo = true; desenharAbas(); if (k !== 'nome') { desenharPainel(); return; } }
        mudou();
      }, 4));
      painel.appendChild(cardQ);

      const defsAlim = [
        { k: 'alimentador.comprimento', label: q.origem ? 'Comprimento do alimentador (desde o quadro de origem)' : 'Comprimento do alimentador', type: 'number', suffix: 'm' },
        { k: 'alimentador.isolacao', label: 'Cabo do alimentador', type: 'select', options: [{ v: 'EPR', t: 'EPR/XLPE 90 °C 0,6/1 kV' }, { v: 'PVC', t: 'PVC 70 °C 450/750 V' }] },
        { k: 'alimentador.metodo', label: 'Instalação do alimentador', type: 'select', options: [{ v: 'B1', t: 'B1 — eletroduto aparente/embutido' }, { v: 'D', t: 'D — eletroduto enterrado' }] },
        { k: 'alimentador.agrupamento', label: 'Circuitos no mesmo eletroduto', type: 'int', help: 'FCA do alimentador (1 = sozinho).' },
        { k: 'alimentador.secao', label: 'Seção do alimentador', type: 'select', options: [{ v: '', t: 'Automática' }].concat(QC().SECOES.map(function (s) { return { v: s, t: QC().fmtSec(s) + ' mm²' }; })) },
        { k: 'alimentador.conduto', label: 'Eletroduto do alimentador', type: 'select', options: [{ v: '', t: 'Automático' }].concat(QC().ELETRODUTOS.map(function (e) { return e[0]; })) },
        { k: 'dg.tipo', label: 'Tipo do disjuntor geral', type: 'select', options: [{ v: 'auto', t: 'Automático (mini até 125 A; acima, caixa moldada)' }, { v: 'mini', t: 'Minidisjuntor DIN (NBR NM 60898)' }, { v: 'cm', t: 'Caixa moldada (NBR IEC 60947-2)' }] },
        { k: 'dg.corrente', label: 'Corrente nominal In', type: 'select', options: [{ v: '', t: 'Automática' }].concat(QC().DISJUNTORES.filter(function (d) { return d >= 16; }).map(function (d) { return { v: d, t: d + ' A' + (d > 125 ? ' (caixa moldada)' : '') }; })) },
        { k: 'dg.icc', label: 'Capacidade de interrupção (Icn / Icu)', type: 'number', suffix: 'kA' },
        { k: 'dg.curva', label: 'Curva (minidisjuntor)', type: 'select', options: [{ v: 'B', t: 'B — 3 a 5 In' }, { v: 'C', t: 'C — 5 a 10 In' }, { v: 'D', t: 'D — 10 a 20 In' }] },
        { k: 'dg.disparador', label: 'Disparador (caixa moldada)', type: 'select', options: Object.keys(QC().DISPARADORES).map(function (k) { return { v: k, t: QC().DISPARADORES[k].t }; }) },
        { k: 'dg.ir', label: 'Ajuste térmico Ir (× In)', type: 'select', options: [{ v: '', t: 'Automático (menor ≥ corrente)' }].concat([0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1].map(function (f) { return { v: f, t: String(f).replace('.', ',') + ' × In' }; })),
          help: 'Caixa moldada TMD/TMA: 0,7 a 1 In; eletrônico: 0,4 a 1 In; TMF: fixo em 1 In.' },
        { k: 'dg.im', label: 'Ajuste magnético Im', type: 'select', options: [{ v: '', t: 'Automático (maior que dispara na falta mínima)' }].concat([1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (f) { return { v: f, t: String(f).replace('.', ',') + ' ×' }; })),
          help: 'TMF/TMD: fixo em 10 In; TMA: 5 a 10 In; eletrônico: Isd 1,5 a 10 × Ir.' },
        { k: 'dps.ativo', label: 'DPS no quadro (cada fase e o neutro para o PE)', type: 'checkbox' },
        { k: 'dps.classe', label: 'Classe do DPS', type: 'select', options: ['I', 'II', 'I+II'] },
        { k: 'dps.uc', label: 'Uc do DPS', type: 'number', suffix: 'V' },
        { k: 'dps.imax', label: 'Imáx do DPS', type: 'number', suffix: 'kA' },
        { k: 'drModo', label: 'DR dos circuitos (esquema do IDR, como no AltoQi)', type: 'select', options: QC().MODOS_DR.map(function (m) { return { v: m.id, t: m.t }; }),
          help: 'Por grupo: um IDR para vários circuitos — corrente ≥ a maior soma das correntes de projeto por fase e ≥ o maior disjuntor do grupo. Automático: circuitos com DR nas mesmas fases; manual: escolha o grupo na coluna DR.' },
        { k: 'drGeral.ativo', label: 'DR geral a montante (no barramento principal, depois do DPS)', type: 'checkbox' },
        { k: 'drGeral.sens', label: 'Sensibilidade do DR geral (IΔn)', type: 'select', options: [{ v: '', t: 'Automática (300 mA com DR nos circuitos; senão 30 mA)' }].concat(QC().SENS_DR.map(function (v) { return { v: v, t: v + ' mA' }; })) },
        { k: 'drGeral.tipo', label: 'Tipo do DR geral', type: 'select', options: [{ v: '', t: 'Automático (seletivo S com DR nos circuitos)' }, { v: 'G', t: 'Instantâneo (uso geral)' }, { v: 'S', t: 'Seletivo — tipo S, com retardo (NBR NM 61008)' }] },
        { k: 'drGeral.corrente', label: 'Corrente do DR geral', type: 'select', options: [{ v: '', t: 'Automática (≥ quadro e disjuntor geral)' }].concat(QC().IDR.map(function (v) { return { v: v, t: v + ' A' }; })) },
        { k: 'modulosExtras', label: 'Outros módulos DIN no quadro', type: 'int', help: 'Programador horário, contatores, relés… (entram na contagem de módulos).' },
        { k: 'itensExtras', label: 'Itens extras na lista de materiais (um por linha, "2 x Contator 25 A")', type: 'textarea', cls: 'span2' }
      ];
      painel.appendChild(h('div.card', h('h3', q.origem ? 'Alimentador (circuito no quadro de origem) e proteção geral' : 'Alimentador e proteção geral'),
        UI.grade(defsAlim, q, function (k) { if (k === 'drModo') desenharCircuitos(); mudou(); }, 4)));

      // circuitos
      resumoBox = h('div.quadro-resumo');
      avisosBox = h('div.quadro-avisos');
      tabelaBox = h('div.tabela-rolagem');
      painel.appendChild(h('div.card',
        h('div.quadro-circ-topo', h('h3', 'Circuitos do ' + (q.nome || 'quadro')),
          h('div.acoes',
            h('button.btn', { type: 'button', title: 'Redistribui as fases dos circuitos mono e bifásicos para equilibrar a carga', onclick: function () { QC().balancearQuadro(p, q.id); desenharCircuitos(); mudou(); UI.toast('Fases balanceadas.', 'ok'); } }, '⚖ Balancear fases'),
            h('button.btn', {
              type: 'button', title: 'Inclui os circuitos reserva exigidos pela NBR 5410 (tabela 59)', onclick: function () {
                const n = QC().completarReservas(q);
                if (!n) { UI.toast('As reservas já atendem a NBR 5410 (tab. 59).', 'ok'); return; }
                desenharCircuitos(); mudou(); UI.toast(n + (n > 1 ? ' reservas incluídas' : ' reserva incluída') + ' (NBR 5410, tab. 59).', 'ok');
              }
            }, '＋ Completar reservas'),
            h('button.btn.primario', { type: 'button', onclick: function () { q.circuitos.push(novoCircuito()); desenharCircuitos(); mudou(); } }, '+ Circuito'))),
        h('p.ajuda-sec', 'Cargas no formato "quantidade x potência" (ex.: 12x36 + 2x18) ou a potência em W; nas reservas, a potência prevista (entra no alimentador). Comprimento até o ponto mais distante; agrupamento = nº de circuitos no mesmo eletroduto (FCA). Seção e disjuntor mostram em azul o valor calculado; digite só para fixar outro. Os quadros alimentados (em verde) vêm do "Alimentado por" de cada quadro. Reservas: NBR 5410, tab. 59 (até 6 circuitos, 2; 7 a 12, 3; 13 a 30, 4; acima de 30, 0,15 N).'),
        tabelaBox, resumoBox, avisosBox));

      // prévia
      previa = h('div.quadro-previa');
      const zoom = { v: 100 };
      const zoomIn = h('input', { type: 'range', min: '60', max: '400', step: '20', value: '100', 'aria-label': 'Zoom da prancha', oninput: function () { zoom.v = Number(zoomIn.value); aplicarZoom(); } });
      aplicarZoom = function () { const s = previa.querySelector('svg'); if (s) s.style.width = zoom.v + '%'; };
      // com quadros alimentados por outros, o projeto ganha a folha do unifilar geral (como o "com quadros subordinados" do AltoQi)
      const hier = p.quadros.some(function (x) { return !!x.origem; });
      if (!hier) verGeral = false;
      const tituloPrevia = h('h3');
      const rotularPrevia = function () { tituloPrevia.textContent = verGeral ? 'Unifilar geral com os quadros subordinados (prévia)' : 'Prancha A1 do ' + (q.nome || 'quadro') + ' (prévia)'; };
      rotularPrevia();
      const selFolha = h('select.quadro-folha', {
        'aria-label': 'Folha da prévia', onchange: function () { verGeral = selFolha.value === 'geral'; rotularPrevia(); calcular(); }
      }, h('option', { value: 'quadro' }, 'Prancha do ' + (q.nome || 'quadro')), h('option', { value: 'geral' }, 'Unifilar geral (todos os quadros)'));
      selFolha.value = verGeral ? 'geral' : 'quadro';
      painel.appendChild(h('div.card', h('div.quadro-circ-topo', tituloPrevia,
        h('div.acoes', hier ? h('label.quadro-zoom', 'Folha ', selFolha) : null, h('label.quadro-zoom', 'Zoom ', zoomIn))), previa));
      desenharCircuitos();
    }

    /**
     * Coluna DR: no esquema por circuito ou por grupo automático, a caixa "precisa de DR 30 mA"; no grupo manual (AltoQi), a escolha
     * do grupo: sem DR, IDR do próprio circuito ou G1…G8 (circuitos de fases diferentes podem dividir o mesmo IDR).
     */
    function celulaDr(c, q) {
      if (c.tipo === 'reserva') return h('span.mini', '—');
      if ((q.drModo || 'circuito') !== 'manual') {
        return h('input', { type: 'checkbox', checked: !!c.dr, 'aria-label': 'DR 30 mA', title: q.drModo === 'auto' ? 'DR 30 mA (os circuitos nas mesmas fases dividem um IDR)' : 'DR 30 mA no circuito', onchange: function (ev) { c.dr = ev.target.checked; mudou(); } });
      }
      const opts = [{ v: '', t: '—' }, { v: 'ind', t: 'Próprio' }];
      for (let k = 1; k <= 8; k++) opts.push({ v: 'G' + k, t: 'G' + k });
      const s = h('select.drg', {
        'aria-label': 'DR do circuito (grupo)', title: 'DR 30 mA: do próprio circuito ou do grupo (G1, G2…)',
        onchange: function () { c.dr = !!s.value; c.grupoDr = /^G/.test(s.value) ? s.value : ''; mudou(); }
      }, opts.map(function (o) { return h('option', { value: o.v }, o.t); }));
      const g = String(c.grupoDr || '').toUpperCase().replace(/^G?(\d)/, 'G$1');
      s.value = !c.dr ? '' : /^G\d$/.test(g) ? g : 'ind';
      return s;
    }

    function novoCircuito() {
      return { desc: '', tipo: 'tug', esquema: 'F+N+T', fases: '', cargas: '', fp: 1, comprimento: 15, agrupamento: 1, dr: true, secao: '', disjuntor: '' };
    }

    function opcoesFases(c, q) {
      const nf = QC().esquema(c.esquema).nf, disp = QC().fasesDisponiveis(q);
      if (nf === 1) return disp;
      if (nf === 2) return disp.length === 3 ? ['RS', 'ST', 'TR'] : [disp.join('')];
      return [disp.join('')];
    }

    function desenharCircuitos() {
      const q = quadro();
      tabelaBox.innerHTML = '';
      celulas = [];
      const tb = h('tbody');
      const tiposVisiveis = QC().TIPOS.filter(function (t) { return !t.interno; });
      q.circuitos.forEach(function (c, i) {
        const sel2 = function (opts, k, aria, depois, cls) {
          const s = h('select' + (cls ? '.' + cls : ''), { 'aria-label': aria, onchange: function () { c[k] = s.value; if (depois) depois(); mudou(); } },
            opts.map(function (o) { const v = typeof o === 'object' ? o.v : o, t = typeof o === 'object' ? o.t : o; return h('option', { value: v }, t); }));
          s.value = c[k] == null ? '' : String(c[k]);
          return s;
        };
        const inp = function (k, aria, cls, ph) {
          return h('input' + (cls ? '.' + cls : ''), { type: 'text', value: c[k] == null ? '' : String(c[k]), placeholder: ph || '', 'aria-label': aria, oninput: function (ev) { c[k] = ev.target.value; mudou(); } });
        };
        const subir = h('button.btn-icone', { type: 'button', title: 'Subir', 'aria-label': 'Subir', disabled: i === 0, onclick: function () { q.circuitos.splice(i - 1, 0, q.circuitos.splice(i, 1)[0]); desenharCircuitos(); mudou(); } }, '↑');
        if (c.tipo === 'quadro') {
          // quadro alimentado: só as fases e a posição se editam aqui
          const fq = p.quadros.find(function (x) { return x.id === c.quadroId; }) || {};
          c.fases = QC().fasesCircuito(c, q);
          const out = { p: h('td.num'), ip: h('td.num'), dv: h('td.num'), ik: h('td.num'), sec: h('span.calc'), dj: h('span.calc') };
          celulas[i] = out;
          tb.appendChild(h('tr.quadro-alimentado',
            h('td.num', String(i + 1)),
            h('td', h('button.link-quadro', { type: 'button', title: 'Abrir o ' + (fq.nome || 'quadro'), onclick: function () { sel = c.quadroId; redesenharTudo(); } }, (fq.nome || 'Quadro') + (fq.descricao ? ' - ' + fq.descricao : ''))),
            h('td', 'Quadro'), h('td', c.esquema || ''),
            h('td', sel2(opcoesFases(c, q), 'fases', 'Fases', null, 'fs')),
            h('td.mini', 'alimenta o ' + (fq.nome || 'quadro')), h('td', '—'), h('td', U.fmt(QC().num(fq.alimentador && fq.alimentador.comprimento, 15), 1)), h('td', String((fq.alimentador && fq.alimentador.agrupamento) || 1)), h('td.centro', '—'),
            h('td.mini', 'geral do ' + (fq.nome || 'quadro')),
            out.p, out.ip, h('td', out.sec), h('td', out.dj), out.dv, out.ik,
            h('td.acoes-col', subir)));
          return;
        }
        const tp = QC().tipo(c.tipo);
        c.fases = QC().fasesCircuito(c, q);
        const out = { p: h('td.num'), ip: h('td.num'), dv: h('td.num'), ik: h('td.num'), sec: inp('secao', 'Seção (vazio = automática)', 'curto.auto'), dj: inp('disjuntor', 'Disjuntor (vazio = automático)', 'curto.auto') };
        out.sec.title = 'Vazio = seção calculada (mostrada em azul). Digite para fixar a seção (mm²).';
        out.dj.title = 'Vazio = disjuntor calculado (mostrado em azul). Digite para fixar a corrente (A).';
        celulas[i] = out;
        tb.appendChild(h('tr' + (c.tipo === 'reserva' ? '.reserva' : ''),
          h('td.num', String(i + 1)),
          h('td', inp('desc', 'Descrição do circuito ' + (i + 1), 'desc', tp.t)),
          h('td', sel2(tiposVisiveis.map(function (t) { return { v: t.id, t: t.curto }; }), 'tipo', 'Tipo', function () {
            const t2 = QC().tipo(c.tipo); c.fp = t2.fp; c.dr = t2.dr; if (c.tipo === 'reserva') c.cargas = ''; desenharCircuitos();
          }, 'tipo')),
          h('td', sel2(QC().ESQUEMAS.filter(function (e) { return e.nf <= QC().fasesDisponiveis(q).length; }).map(function (e) { return { v: e.id, t: e.id }; }), 'esquema', 'Esquema', function () { c.fases = ''; c.fases = QC().fasesCircuito(c, q); desenharCircuitos(); }, 'esq')),
          h('td', sel2(opcoesFases(c, q), 'fases', 'Fases', null, 'fs')),
          h('td', inp('cargas', c.tipo === 'reserva' ? 'Potência prevista da reserva (W), considerada no alimentador' : 'Cargas do circuito ' + (i + 1), 'cargas', c.tipo === 'reserva' ? 'prevista (W)' : '12x36 + 2x18')),
          h('td', inp('fp', 'Fator de potência', 'curto')),
          h('td', inp('comprimento', 'Comprimento (m)', 'curto')),
          h('td', inp('agrupamento', 'Circuitos no mesmo eletroduto', 'curto')),
          h('td.centro', celulaDr(c, q)),
          h('td', out.cv = sel2([{ v: '', t: 'auto' }, { v: 'B', t: 'B' }, { v: 'C', t: 'C' }, { v: 'D', t: 'D' }, { v: 'CM', t: 'Cx. moldada' }], 'curva', 'Curva do disjuntor (B, C, D) ou caixa moldada', null, 'curva')),
          out.p, out.ip, h('td', out.sec), h('td', out.dj), out.dv, out.ik,
          h('td.acoes-col', subir,
            h('button.btn-icone', { type: 'button', title: 'Duplicar', 'aria-label': 'Duplicar', onclick: function () { q.circuitos.splice(i + 1, 0, U.clone(c)); desenharCircuitos(); mudou(); } }, '⧉'),
            h('button.btn-icone.perigo', { type: 'button', title: 'Remover', 'aria-label': 'Remover', onclick: function () { q.circuitos.splice(i, 1); desenharCircuitos(); mudou(); } }, '×'))));
      });
      tabelaBox.appendChild(h('table.tabela.quadro-circ',
        h('thead', h('tr', h('th.num', 'Nº'), h('th', 'Descrição'), h('th', 'Tipo'), h('th', 'Esquema'), h('th', 'Fases'), h('th', 'Cargas (qtd x W)'),
          h('th', 'FP'), h('th', 'Comp. (m)'), h('th', 'Agrup.'), h('th', 'DR'), h('th', { title: 'Curva do minidisjuntor (B, C, D) ou caixa moldada' }, 'Curva'),
          h('th.num', 'P (W)'), h('th.num', 'Ip (A)'), h('th', 'Seção (mm²)'), h('th', 'Disj. (A)'), h('th.num', 'ΔV (%)'),
          h('th.num', { title: 'Corrente de falta fase-PE mínima no fim do circuito (método convencional); deve alcançar o disparo magnético do disjuntor, ou o circuito precisa de DR' }, 'Ik mín (A)'), h('th.acoes-col', ''))),
        tb));
      calcular();
    }

    function calcular() {
      let r;
      try { r = QC().dimensionarProjeto(p); } catch (e) { console.error(e); return; }
      const q = quadro(), d = r.porQuadro[q.id];
      if (!d) return;
      d.linhas.forEach(function (l, i) {
        const o = celulas[i]; if (!o) return;
        o.p.textContent = l.reserva ? '—' : U.fmt(l.p, 0);
        o.ip.textContent = l.reserva ? '—' : U.fmt(l.ip, 1);
        if (l.tipo === 'quadro') { o.sec.textContent = l.sec; o.dj.textContent = l.polos + 'P ' + l.dj + (l.disj && l.disj.tipo === 'cm' ? ' (Ir ' + U.fmt(l.disj.ir, 0) + ')' : ''); } else {
          o.sec.placeholder = l.sec;
          o.dj.placeholder = String(l.dj) + (l.disj && l.disj.tipo === 'cm' ? ' Ir' + U.fmt(l.disj.ir, 0) : '');
          o.dj.parentNode.title = QC().textoDisj(l.disj, l.polos, l.icc, true) + (l.dr ? ' + IDR ' + l.idr + ' A 30 mA' + (l.drGrupo ? ' (grupo ' + l.drGrupo + ')' : '') : '');
        }
        if (o.cv && o.cv.options[0] && l.disj) o.cv.options[0].textContent = 'auto (' + (l.disj.tipo === 'cm' ? l.disj.disparador : l.disj.curva) + ')';
        o.ik.textContent = l.reserva || !isFinite(l.ikMin) ? '—' : U.fmt(l.ikMin, 0);
        o.ik.title = l.reserva || !l.disj ? '' : 'Disparo magnético garantido: ' + U.fmt(l.disj.ia, 0) + ' A' + (l.lmax ? ' · comprimento máximo ' + U.fmt(l.lmax, 0) + ' m' : '') + (l.okIk ? '' : l.protDr ? ' · protegido pelo DR' : ' · NÃO ALCANÇA');
        o.ik.classList.toggle('erro-txt', !l.reserva && !l.okIk && !l.protDr);
        o.dv.textContent = l.reserva ? '—' : U.fmt(l.dv, 2);
        o.dv.classList.toggle('erro-txt', l.dv > (U.num(p.dvCircuito) || 2) + 1e-9);
      });
      resumoBox.innerHTML = '';
      const fs = d.fases.map(function (f) { return f + ' ' + U.fmt(d.tot[f], 0) + ' W'; }).join(' · ');
      resumoBox.appendChild(h('div.quadro-totais',
        h('span', h('strong', 'Instalada: '), U.fmt(d.inst, 0) + ' W'),
        h('span', h('strong', 'Demandada: '), U.fmt(d.dem, 0) + ' W (FD ' + U.fmt(d.fd, 2) + ')'),
        h('span', h('strong', 'Fases: '), fs + ' (desequilíbrio ' + U.fmt(d.deseq, 1) + '%)'),
        h('span', h('strong', 'Alimentador: '), d.alim.texto + ' · ' + d.alim.isolacaoTxt + ' · ø' + d.alim.conduto + ' · ΔV ' + U.fmt(d.alim.dv, 2) + '%' +
          (d.origem ? ' (do ' + d.origem.nome + '; ΔV acima: ' + U.fmt(d.dvAcima, 2) + '%)' : '')),
        h('span', h('strong', 'Disjuntor geral: '), QC().textoDisj(d.dg, d.dg.polos, d.dg.icc, true)),
        d.drGeral || d.gruposDr.length ? h('span', h('strong', 'DR: '), [d.drGeral ? 'geral ' + d.drGeral.texto : ''].concat(d.gruposDr.map(function (gr) {
          return gr.nome + ' ' + gr.polos + 'P ' + gr.In + ' A (circ. ' + gr.membros.join(', ') + '; maior fase ' + U.fmt(gr.maxFase, 1) + ' A)';
        })).filter(Boolean).join(' · ')) : null,
        h('span', h('strong', 'Quadro: '), d.caixa + ' módulos DIN (' + d.modulos + ' ocupados)'),
        h('span' + (d.reservas.previstas < d.reservas.exigidas ? '.aviso-txt' : ''), h('strong', 'Reservas (NBR 5410, tab. 59): '),
          d.reservas.previstas + ' de ' + d.reservas.exigidas + ' exigidas para ' + d.reservas.efetivos + ' circuitos' + (d.reservas.potencia > 0 ? ' · ' + U.fmt(d.reservas.potencia, 0) + ' W previstos no alimentador' : ''))));
      avisosBox.innerHTML = '';
      const av = d.avisos.filter(function (a) { return a.nivel !== 'info'; });
      if (av.length) avisosBox.appendChild(h('ul.quadro-avisos-lista', av.map(function (a) { return h('li.' + a.nivel, (a.nivel === 'erro' ? '⛔ ' : '⚠ ') + a.txt); })));
      try {
        const des = verGeral && QD().temGeral(r) ? QD().montarGeral(r, contexto(p), { folha: QD().numeroFolha(r) })
          : QD().montar(r.quadros[q.id], contexto(p), { d: d, folha: QD().numeroFolha(r, q.id) });
        previa.innerHTML = QD().svg(des);
        aplicarZoom();
      } catch (e) { console.error(e); previa.textContent = 'Não foi possível desenhar a prancha: ' + e.message; }
    }

    const agendar = U.debounce(calcular, 250);

    function redesenharTudo() { desenharAbas(); desenharPainel(); }

    function salvar(avisar) {
      QC().sincronizar(p);
      const semNome = p.quadros.find(function (q) { return !String(q.nome || '').trim(); });
      if (semNome) { UI.toast('Informe o nome de todos os quadros.', 'erro'); sel = semNome.id; redesenharTudo(); return false; }
      const nomes = {};
      const rep = p.quadros.find(function (q) { const k = q.nome.trim().toUpperCase(); if (nomes[k]) return true; nomes[k] = 1; return false; });
      if (rep) { UI.toast('Há dois quadros chamados ' + rep.nome + ': use nomes diferentes.', 'erro'); return false; }
      p.quadros.forEach(function (q) { q.circuitos.forEach(function (c) { c.fases = QC().fasesCircuito(c, q); }); });
      const novo = !p.id;
      try { S.save(COL, p); } catch (e) { UI.toast(e.message, 'erro'); return false; }
      sujo = false;
      if (novo) UI.substituirHash('#/quadro/' + p.id);
      titulo.textContent = 'Quadros — ' + rotulo(p);
      if (avisar) UI.toast('Projeto salvo (' + p.quadros.length + (p.quadros.length > 1 ? ' quadros' : ' quadro') + ').', 'ok');
      return true;
    }

    redesenharTudo();
  }

  App.Quadros = { baixarPdf: baixarPdf, baixarDxf: baixarDxf };
})(window.App);
