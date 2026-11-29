/*
 * Seção "Pranchas do projeto elétrico" da instalação: as pranchas A1 nos estilos A e B do projetista, com os dados do CRM, os
 * cálculos (strings, correntes, quedas de tensão), os campos do projetista (proteções, cabos, fiação…), as conferências e o PDF.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const h = U.h;
  const UI = App.UI;
  const S = App.Store;
  const P = App.Pranchas;

  function padroes() { const c = S.configBruta().pranchas; return (c && c.padroes) || {}; }
  const MATERIAIS = ['PVC', 'XLPE', 'EPR', 'HEPR'];
  // classe de tensão / temperatura dos condutores (o valor já gravado que não está na lista continua disponível)
  const CLASSES = ['450/750V - 70°C', '450/750V - 90°C', '0,6/1KV - 70°C', '0,6/1KV - 90°C'];
  function opClasses(k, vazio) {
    return function (st) {
      const v = String(U.get(st, k) || '').trim();
      const ops = (vazio ? [{ v: '', t: vazio }] : []).concat(CLASSES);
      return v && CLASSES.indexOf(v) < 0 ? [v].concat(ops) : ops;
    };
  }
  const ROT_NIVEL = { erro: '⛔', aviso: '⚠', info: 'ℹ' };

  /** Monta a seção. o: {inst, ctx, mudou, registrar(texto)} */
  function secao(c, o) {
    c.appendChild(h('p.ajuda-sec', 'Pranchas A1 do projeto elétrico nos seus dois estilos (A: tabelas de strings e do inversor, unifilar e croqui; ',
      'B: plantas, fachadas, multifilar e unifilar), desenhadas sobre as suas pranchas do AutoCAD. Cliente, equipamentos e arranjo vêm do CRM; ',
      'correntes, quedas e textos são calculados; proteções, cabos e fiação são seus (o último projeto vira o padrão do próximo). ',
      'Disjuntores, DPS CA, bitolas, ligação e UTM são os mesmos da Homologação.'));
    const box = h('div.homolog.prancha');
    c.appendChild(box);
    desenhar(box, o);
  }

  function desenhar(box, o) {
    const inst = o.inst, ctx = o.ctx;
    box.replaceChildren();
    if (!inst.pranchas) {
      box.appendChild(h('div.homolog-inicio',
        h('p', 'Prepare as pranchas com os dados do cliente, da proposta aprovada e da obra. Depois confira os campos do projetista.'),
        h('button.btn.primario.btn-prancha-preparar', {
          type: 'button', onclick: function () {
            inst.pranchas = P.sugerir(inst, ctx, padroes());
            o.mudou(); desenhar(box, o);
            UI.toast('Pranchas preparadas com os dados do CRM. Confira os campos do projetista.', 'ok');
          }
        }, '📐 Preparar as pranchas')));
      return;
    }
    const pr = inst.pranchas;
    // campos que entraram depois (pranchas preparadas antes): o padrão do projetista
    if (pr.condCA == null) pr.condCA = ''; // em branco: pela saída do inversor
    if (pr.terraMod == null) pr.terraMod = padroes().terraMod || P.PADROES.terraMod;
    if (pr.porMppt == null) pr.porMppt = '';
    if (!Array.isArray(pr.invs)) pr.invs = [];
    // ampliação (aumento de geração): módulo do acréscimo (pode ser de outro fabricante) e o estilo do destaque do que é novo
    if (!pr.ampl || typeof pr.ampl !== 'object') pr.ampl = { ativa: false, mod: {}, destaque: '' };
    if (!pr.ampl.mod || typeof pr.ampl.mod !== 'object') pr.ampl.mod = {};
    const amp = !!pr.ampl.ativa, misto = amp && pr.ampl.tipo === 'misto'; // misto: obra com dois modelos de módulo (sem destaque)
    // quantidade > 1 no inversor (obras antigas): cada unidade vira um inversor da prancha (INV1, INV2…)
    if (!pr.invs.length && U.numOr(pr.inv.qtd, 1) > 1) {
      for (let i = 1; i < U.numOr(pr.inv.qtd, 1); i++) pr.invs.push(P.novoInversor(pr, Object.assign({}, pr.inv, { qtd: '1', qtdMod: '', nStrings: '', porString: '', porMppt: '', caBit: '', caDist: '', disjCa: '' })));
      pr.inv.qtd = '1';
    }
    const multi = pr.invs.length > 0;
    let elTrecho = null; // bloco do trecho comum (com mais de um inversor), atualizado a cada mudança
    const mudou = function (redesenho) { pr.atualizadoEm = new Date().toISOString(); o.mudou(); pintarResumo(); pintarCalc(); atualizarTrecho(); if (redesenho) desenhar(box, o); };
    // campo compartilhado com a Homologação: grava lá também
    const comp = function () { if (inst.homologacao) P.gravarCompartilhados(pr, inst.homologacao); };

    // ---------- resumo: totais, pendências, conferências e botões
    const resumo = h('div.homolog-resumo');
    box.appendChild(resumo);
    function pintarResumo() {
      const c = P.calcular(pr), pend = P.pendencias(pr, ctx), conf = P.conferir(pr);
      const f2 = function (v) { return U.fmtSmart(v, 2); };
      const nErro = conf.filter(function (x) { return x.nivel === 'erro'; }).length;
      const lista = P.inversores(pr), cs = lista.map(function (x) { return P.calcular(x.p); });
      const strTxt = function (k, mod) { return k.nStr ? k.tam.join(' + ') + (mod ? ' módulos' : '') + (k.grupos.some(function (g) { return g > 1; }) ? ' (' + k.grupos.join(' + ') + ' por MPPT)' : '') : '—'; };
      resumo.replaceChildren(
        h('div.homolog-totais', h('span', 'Sistema: ', h('strong', f2(c.kwp) + ' kWp')),
          lista.length > 1 ? h('span', 'Strings: ', h('strong', cs.map(function (k, j) { return 'INV' + (j + 1) + ': ' + strTxt(k); }).join(' · ')))
            : h('span', 'Strings: ', h('strong', strTxt(c, true))),
          lista.length > 1 ? h('span', 'Inversores: ', h('strong', cs.map(function (k) { return f2(k.kw); }).join(' + ') + ' kW · ' + cs.map(function (k) { return f2(k.iInv); }).join(' + ') + ' A'))
            : h('span', 'Inversor: ', h('strong', c.kw ? f2(c.kw) + ' kW · ' + f2(c.iInv) + ' A' : '—')), h('span', 'Páginas: ', h('strong', paginasTxt()))),
        pend.length ? h('details.homolog-pendencias', h('summary', '⚠ ' + pend.length + (pend.length === 1 ? ' campo pendente' : ' campos pendentes')), h('ul', pend.map(function (p) { return h('li', p); })))
          : h('p.nota.ok', '✓ Campos da prancha preenchidos.'),
        conf.length ? h('details.prancha-conferencias' + (nErro ? '.tem-erro' : ''), { open: nErro > 0 }, h('summary', (nErro ? '⛔ ' : '🔎 ') + conf.length + (conf.length === 1 ? ' conferência' : ' conferências') + ' do projeto'),
          h('ul', conf.map(function (x) { return h('li.' + x.nivel, ROT_NIVEL[x.nivel] + ' ' + x.texto); }))) : null,
        h('div.barra-itens',
          h('button.btn.pequeno', { type: 'button', onclick: function () { P.puxarCrm(pr, inst, ctx); mudou(true); UI.toast('Dados do cliente, dos equipamentos e da Homologação atualizados.', 'ok'); } }, '↻ Puxar dados do CRM'),
          h('button.btn.pequeno.btn-prancha-ver', { type: 'button', onclick: async function () { if (!(await escolherFolhas())) return; App.Visualizar.abrir(function () { return App.PranchasPdf.gerar(pr, { ctx: ctx }); }, { titulo: 'Prancha — ' + ((pr.cliente && pr.cliente.nome) || '') }); } }, '👁 Visualizar'),
          h('button.btn.pequeno.primario.btn-prancha-pdf', { type: 'button', onclick: baixar }, '⬇ Prancha em PDF'),
          h('button.btn.pequeno.primario.btn-prancha-energisa', { type: 'button', onclick: arquivosEnergisa }, '⬇ Arquivos para a Energisa')));
    }
    // páginas do PDF: com o estilo A sem a escolha das folhas, as duas contas
    function paginasTxt() {
      const es = P.estilosDe(pr), outras = es.filter(function (e) { return e !== 'A'; }).length;
      if (es.indexOf('A') < 0) return String(outras);
      return P.folhasEscolhidas(pr) ? String(outras + P.folhasA(pr)) : (outras + 1) + ' ou ' + (outras + 2) + ' (escolha ao gerar)';
    }
    // estilo A: pergunta uma folha só ou duas folhas (a escolha fica na prancha e aparece no campo "Folhas do estilo A")
    function escolherFolhas() {
      if (P.estilosDe(pr).indexOf('A') < 0 || P.folhasEscolhidas(pr)) return Promise.resolve(true);
      const multiInv = P.inversores(pr).length > 1;
      return new Promise(function (res) {
        const escolher = function (v) {
          return function () {
            pr.folhasA = v;
            const sel = box.querySelector('select[id^="f_folhasA_"]');
            if (sel) sel.value = v;
            mudou();
            res(true);
          };
        };
        UI.modal({
          titulo: 'Folhas da prancha (estilo A)',
          corpo: h('div',
            h('p', h('strong', 'Uma folha só'), ' (projetos menores): tudo na mesma A1, com o diagrama de blocos e o detalhe do aterramento compactos.'),
            h('p', h('strong', 'Duas folhas A1'), ': a 1ª com as tabelas, os diagramas e o croqui; a 2ª com o layout das strings ampliado, o diagrama de blocos e os detalhes do aterramento e da instalação.'),
            h('p.nota', multiInv ? 'Sugestão para esta obra (mais de um inversor): duas folhas.' : 'Sugestão para esta obra (um inversor): uma folha só, ou duas se quiser o layout ampliado.'),
            h('p.nota', 'A escolha fica guardada nesta prancha; dá para trocar em "Folhas do estilo A".')),
          acoes: [
            { label: 'Cancelar', onClick: function () { res(false); } },
            { label: 'Uma folha só', primario: !multiInv, onClick: escolher('1') },
            { label: 'Duas folhas', primario: multiInv, onClick: escolher('2') }
          ],
          aoFechar: function () { res(false); }
        });
      });
    }
    async function baixar(ev) {
      if (!(await escolherFolhas())) return;
      const pend = P.pendencias(pr, ctx);
      if (pend.length && !(await UI.confirmar('Faltam ' + pend.length + ' campo(s) (' + pend.slice(0, 4).join('; ') + (pend.length > 4 ? '…' : '') + '). Gerar a prancha mesmo assim?', 'Gerar mesmo assim'))) return;
      const b = ev && ev.target;
      if (b) { b.disabled = true; b.textContent = 'Gerando…'; }
      try {
        const g = await App.PranchasPdf.gerar(pr, { ctx: ctx });
        U.download(g.blob, g.nome);
        (g.avisos || []).forEach(function (a) { UI.toast(a, 'aviso', 9000); });
        S.salvarConfig('pranchas', Object.assign({}, S.configBruta().pranchas || {}, { padroes: P.padroesDe(pr) }));
        pr.geradoEm = new Date().toISOString();
        if (g.croquiMapa && g.croquiMapa !== pr.croquiMapa) pr.croquiMapa = g.croquiMapa;
        if (o.registrar) o.registrar('📐 Prancha do projeto elétrico gerada (' + g.estilos.map(function (e) { return P.ESTILOS[e].nome; }).join(' e ') + ')' + (g.assinado ? ', com a assinatura do responsável técnico' : '') + '.');
        o.mudou();
        // portal da Energisa: até 4,4 MB por arquivo — com folga para a assinatura digital (gov.br/ICP), que aumenta o PDF
        const mb = g.blob.size / 1048576, lim = P.LIMITE_ENVIO_MB;
        if (mb > lim - P.FOLGA_ASSINATURA_MB) UI.toast('Prancha gerada com ' + U.fmtSmart(mb, 2) + ' MB: perto do limite de ' + U.fmtSmart(lim, 1) + ' MB do portal da Energisa, sem contar a assinatura digital.', 'aviso', 8000);
        else UI.toast('Prancha gerada: ' + g.nome + ' (' + U.fmtSmart(mb, 2) + ' MB)', 'ok');
      } catch (e) {
        console.error(e);
        UI.toast(e.message, 'erro');
      } finally {
        if (b) { b.disabled = false; b.textContent = '⬇ Prancha em PDF'; }
      }
    }

    const grupo = function (titulo, aberto, conteudo) { box.appendChild(h('details.homolog-grupo', { open: !!aberto }, h('summary', titulo), conteudo)); };
    const auto = P.automaticos(pr, ctx);
    const ph = function (v) { return v ? 'Auto: ' + v : ''; };

    // ---------- 1. estilo, cliente e carimbo
    // coordenadas: GPS em campo, latitude/longitude digitada e as ruas do croqui pelo mapa
    if (!pr.ruas) pr.ruas = {};
    const coord = App.Coordenadas.barra({ alvo: pr, ruas: pr.ruas, aoMudar: function () { comp(); mudou(true); }, aproximada: function () { return pontoDoCep(o.inst); } });
    grupo('1. Estilo, cliente e carimbo', true, h('div',
      UI.grade([
        { k: 'estilo', label: 'Estilo da prancha', type: 'select', options: P.OPCOES_ESTILO, help: 'A: tabelas e unifilar · B: plantas, fachadas e diagramas.' },
        { k: 'folhasA', label: 'Folhas do estilo A', type: 'select', options: [{ v: '', t: 'Perguntar ao gerar' }, { v: '1', t: 'Uma folha só (projetos menores)' }, { v: '2', t: 'Duas folhas' }],
          help: 'Duas folhas — 1ª: tabelas, diagramas unifilar e multifilar e croqui · 2ª: layout das strings ampliado, diagrama de blocos e detalhes do aterramento e da instalação. Uma folha só: tudo na mesma A1, como antes, com o diagrama de blocos e o detalhe do aterramento compactos nos espaços livres.' },
        { k: 'data', label: 'Data', type: 'date' },
        { k: 'art', label: 'ART/TRT', placeholder: 'Nº da ART' },
        { k: 'cliente.nome', label: 'Proprietário (cliente)', cls: 'span2' },
        { k: 'cliente.documento', label: 'CPF/CNPJ' },
        { k: 'cliente.endereco', label: 'Endereço (como sai no carimbo)', cls: 'span2' },
        { k: 'uc', label: 'UC' },
        { k: 'utm.fuso', label: 'Fuso (UTM)', type: 'select', options: App.Coordenadas.opcoesFuso(['18K', '19K', '20K', '21K', '22K', '23K', '24K', '25K']) },
        { k: 'utm.x', label: 'X (UTM) — 6 dígitos' },
        { k: 'utm.y', label: 'Y (UTM) — 7 dígitos' }
      ], pr, function (k) { if (k === 'estilo') mudou(true); else { if (/^utm\./.test(k)) { delete pr.geo; comp(); coord.pintar(); } mudou(); } }, 3),
      coord,
      h('h4.secao-form', 'Croqui de localização (ruas)'),
      UI.grade([{ k: 'ruas.uc', label: 'Rua da UC' }, { k: 'ruas.r2', label: 'Rua 2 (transversal do outro lado)' }, { k: 'ruas.r3', label: 'Rua 3 (transversal ao lado do lote)' }, { k: 'ruas.r4', label: 'Rua 4 (de trás)' }], pr, function () { mudou(); }, 4),
      UI.grade([
        { k: 'croqui', label: 'Desenho do croqui', type: 'select', options: App.Croqui.OPCOES, cls: 'span2',
          help: 'Pelas ruas do mapa: o croqui sai com as ruas reais em volta do ponto (OpenStreetMap), o norte para cima e o lote da UC hachurado na posição do marcador da planta de localização. Sem as ruas no mapa (ou sem internet), sai o desenho padrão do modelo.' },
        { k: 'croquiLote.testada', label: 'Testada do lote (m)', type: 'number', placeholder: 'Auto: ' + App.Croqui.LOTE.testada },
        { k: 'croquiLote.profundidade', label: 'Profundidade do lote (m)', type: 'number', placeholder: 'Auto: ' + App.Croqui.LOTE.profundidade }
      ], pr, function () { mudou(); }, 4),
      h('h4.secao-form', 'Empresa e responsável técnico (em branco = Configurações › Empresa)'),
      UI.grade([
        { k: 'emp.endereco', label: 'Endereço da empresa', placeholder: ph(auto.empEndereco), cls: 'span2' },
        { k: 'emp.contato', label: 'Contato da empresa', placeholder: ph(auto.empContato) },
        { k: 'rt.nome', label: 'Responsável técnico', placeholder: ph(auto.rtNome) },
        { k: 'rt.registro', label: 'Registro', placeholder: ph(auto.rtRegistro) },
        { k: 'rt.tel', label: 'Telefone no carimbo', placeholder: ph(auto.rtTel) }
      ], pr, function () { mudou(); }, 3),
      UI.campo({ k: 'assinarRt', label: 'Incluir a assinatura do responsável técnico (guardada em Configurações › Empresa)', type: 'checkbox' }, pr, function () { mudou(); }),
      App.Assinatura && App.Assinatura.guardada && App.Assinatura.guardada() ? null : h('p.nota.aviso', 'Nenhuma assinatura guardada do responsável técnico: o carimbo sai sem assinatura.')));

    // ---------- 2. módulos, inversor e arranjo
    const c0 = P.calcular(pr);
    const lista0 = P.inversores(pr), cs0 = lista0.map(function (x) { return P.calcular(x.p); });
    const FASES = [{ v: 'mono', t: 'Monofásica' }, { v: 'tri', t: 'Trifásica' }];
    // campos do arranjo de um inversor (com mais de um): módulos, strings, divisão por string e por MPPT
    const arranjo = function (j) {
      const cj = cs0[j] || { tam: [], grupos: [] }, nMod = lista0[j] ? lista0[j].p.mod.qtd : '';
      return [
        { k: 'qtdMod', label: 'Módulos neste inversor', type: 'int', placeholder: nMod ? 'Auto: ' + nMod : '', help: 'Em branco = divide os módulos da obra pela potência.' },
        { k: 'nStrings', label: 'Nº de strings', type: 'int', placeholder: cj.tam.length ? 'Auto: ' + cj.tam.length : '' },
        { k: 'porString', label: 'Módulos por string', placeholder: cj.tam.length ? 'Auto: ' + cj.tam.join(' + ') : '' },
        { k: 'porMppt', label: 'Strings por MPPT', placeholder: cj.grupos.length ? 'Auto: ' + cj.grupos.join(' + ') : '' }
      ];
    };
    // acréscimo de módulos de um inversor (ampliação): no MPPT livre definido na venda, em strings só deles
    const acrescimo = function (j) {
      const cj = cs0[j] || { grupos: [], acr: null }, nEx = cj.grupos.length - (cj.acr ? 1 : 0), maxS = U.numOr(pr.maxStr, 10) || 10;
      const q = U.numOr(j === 0 ? pr.acrQtd : (pr.invs[j - 1] || {}).acrQtd, 0);
      return misto ? [
        { k: 'acrQtd', label: 'Módulos do 2º modelo', type: 'int', help: 'Os do 1º modelo ficam em "Módulos"/"Quantidade".' },
        { k: 'acrStrings', label: 'Strings do 2º modelo', type: 'int', placeholder: q > 0 ? 'Auto: ' + Math.ceil(q / maxS) : '' },
        { k: 'acrPorString', label: 'Módulos por string (2º modelo)', placeholder: cj.acr ? 'Auto: ' + cj.acr.tam.join(' + ') : 'Ex.: 8 ou 9+8' },
        { k: 'acrMppt', label: 'MPPT do 2º modelo (nº)', type: 'int', placeholder: 'Auto: ' + (nEx + 1), help: 'Em MPPT próprio (módulos diferentes não ficam em paralelo).' }
      ] : [
        { k: 'acrQtd', label: 'Módulos acrescentados', type: 'int', help: 'Só os novos (os existentes ficam em "Módulos"/"Quantidade").' },
        { k: 'acrStrings', label: 'Strings do acréscimo', type: 'int', placeholder: q > 0 ? 'Auto: ' + Math.ceil(q / maxS) : '' },
        { k: 'acrPorString', label: 'Módulos por string (acréscimo)', placeholder: cj.acr ? 'Auto: ' + cj.acr.tam.join(' + ') : 'Ex.: 8 ou 9+8' },
        { k: 'acrMppt', label: 'MPPT livre (nº)', type: 'int', placeholder: 'Auto: ' + (nEx + 1), help: 'O MPPT livre definido na venda.' }
      ];
    };
    const blocoExtra = function (x, i) {
      const j = i + 1, cj = cs0[j], sugJ = cj && cj.iInv > 0 ? P.proxDisjuntor(1.25 * cj.iInv) : null;
      return h('div.prancha-inv-extra', { 'data-inv': String(j + 1) },
        h('div.prancha-inv-topo', h('h4.secao-form', 'Inversor ' + (j + 1) + ' (INV' + (j + 1) + ')'),
          h('button.btn.pequeno.perigo.btn-inv-remover', { type: 'button', onclick: function () {
            pr.invs.splice(i, 1);
            if (!pr.invs.length) { pr.nStrings = String(Math.max(1, Math.ceil(U.numOr(pr.mod.qtd, 0) / (U.numOr(pr.maxStr, 10) || 10)))); pr.porString = ''; pr.porMppt = ''; }
            mudou(true);
          } }, '✕ Remover')),
        UI.grade([
          { k: 'fab', label: 'Fabricante' }, { k: 'modelo', label: 'Modelo', cls: 'span2' }, { k: 'kw', label: 'Potência (kW)', type: 'number' },
          { k: 'tensao', label: 'Tensão CA (V)', type: 'number', help: 'No trifásico, a de linha (220 ou 380 V).' }, { k: 'fases', label: 'Saída', type: 'select', options: FASES }, { k: 'vmaxCC', label: 'Tensão CC máx. (V)', type: 'number' },
          { k: 'mppts', label: 'Nº de MPPT', type: 'int' }, { k: 'imaxMppt', label: 'Corrente máx. por MPPT (A)', type: 'number' },
          { secao: 'Arranjo do INV' + (j + 1) }
        ].concat(arranjo(j), [
          { secao: 'Circuitos do INV' + (j + 1) },
          { k: 'ccDist1', label: 'Distância CC string 1 (m)', type: 'number', placeholder: 'Igual ao INV1' }, { k: 'ccDist2', label: 'Distância CC demais strings (m)', type: 'number', placeholder: 'Igual à 1' },
          { k: 'caBit', label: 'Cabo CA (mm²)', type: 'number', placeholder: 'Igual ao INV1' },
          { k: 'caMat', label: 'Isolação', type: 'select', options: [{ v: '', t: 'Igual à do INV1' }].concat(MATERIAIS) },
          { k: 'caIso', label: 'Classe / temperatura', type: 'select', options: opClasses('caIso', 'Igual à do INV1') },
          { k: 'caTerra', label: 'Terra do circuito CA (mm²)', type: 'number', placeholder: 'Pela fase (NBR 5410)' },
          { k: 'caUn', label: 'Queda unitária CA (V/A·km)', placeholder: 'Igual ao INV1' },
          { k: 'condCA', label: 'Condutores (inversor → quadro)', type: 'select', options: [{ v: '', t: 'Pela saída do inversor' }].concat(P.CONDUTORES_CA),
            help: 'Definem o desenho (fases no multifilar e marcas no unifilar), a corrente e o disjuntor. Em branco: trifásico = 3 fases.' },
          { k: 'caDist', label: 'Distância CA (m)', type: 'number' },
          { k: 'disjCa', label: 'Disjuntor CA (A)', type: 'number', help: sugJ ? 'Sugestão: ' + sugJ + ' A (≥ 1,25 × ' + U.fmt(cj.iInv, 2) + ' A).' : '' }
        ], amp ? [{ secao: (misto ? '2º modelo de módulo no INV' : 'Ampliação do INV') + (j + 1) }].concat(acrescimo(j), misto ? [] : [{ k: 'novo', label: 'Inversor novo (instalado nesta obra)', type: 'checkbox', cls: 'span2', help: 'Sai em destaque nos diagramas e no layout.' }]) : []), x, function (k) {
          // disjuntor sugerido enquanto o projetista não digitar outro (≥ 1,25 × corrente do inversor)
          if (k === 'kw' || k === 'tensao' || k === 'fases' || k === 'condCA') {
            const i = P.correnteInv(x, pr.fp), sug = i > 0 ? String(P.proxDisjuntor(1.25 * i) || '') : '';
            if (!String(x.disjCa || '').trim() || x.disjCa === x.disjSug) {
              x.disjCa = sug; x.disjSug = sug;
              const el = box.querySelector('.prancha-inv-extra[data-inv="' + (j + 1) + '"] [data-k="disjCa"]');
              if (el) el.value = sug;
            }
          }
          mudou();
        }, 4));
    };
    const extras = h('div.prancha-invs', pr.invs.map(blocoExtra),
      h('button.btn.pequeno.btn-inv-adicionar', { type: 'button', onclick: function () {
        if (!pr.invs.length) { pr.inv.qtd = '1'; pr.inv.qtdMod = ''; pr.inv.nStrings = ''; pr.inv.porString = ''; pr.inv.porMppt = ''; }
        pr.invs.push(P.novoInversor(pr));
        mudou(true);
        UI.toast('Inversor ' + (pr.invs.length + 1) + ' incluído: informe o modelo e a potência. Os módulos se dividem pela potência.', 'ok');
      } }, '+ Adicionar inversor'),
      h('small.ajuda', multi ? 'Cada inversor tem os seus módulos, strings, circuito CA e disjuntor. Na prancha A, cada um ganha o seu bloco de strings, a sua linha na tabela e o seu disjuntor nos unifilares.'
        : 'Obra com mais de um inversor (ex.: 10 kW + 15 kW)? Adicione aqui.'));
    grupo('2. Módulos, inversor e arranjo', true, h('div',
      h('h4.secao-form', 'Módulo (datasheet do cadastro)'),
      UI.grade([
        { k: 'mod.fab', label: 'Fabricante' }, { k: 'mod.modelo', label: 'Modelo', cls: 'span2' }, { k: 'mod.qtd', label: misto ? 'Quantidade (1º modelo)' : (amp ? 'Quantidade existente' : 'Quantidade'), type: 'int', help: misto ? 'Só os do 1º modelo; os do 2º ficam no inversor.' : (amp ? 'Na ampliação: só os módulos já instalados.' : '') },
        { k: 'mod.w', label: 'Potência (W)', type: 'number' }, { k: 'mod.vmp', label: 'Vmp (V)', type: 'number' }, { k: 'mod.imp', label: 'Imp (A)', type: 'number' },
        { k: 'mod.voc', label: 'Voc (V)', type: 'number' }, { k: 'mod.isc', label: 'Isc (A)', type: 'number' }, { k: 'mod.celulas', label: 'Nº de células', type: 'int' },
        { k: 'mod.coefVoc', label: 'Coef. de Voc (%/°C)', type: 'number' }
      ], pr, function () { mudou(); }, 4),
      h('h4.secao-form', multi ? 'Inversor 1 (INV1)' : 'Inversor'),
      UI.grade([
        { k: 'inv.fab', label: 'Fabricante' }, { k: 'inv.modelo', label: 'Modelo', cls: 'span2' }, multi ? null : { k: 'inv.qtd', label: 'Quantidade', type: 'int', help: 'Mais de 1: cada um vira INV1, INV2…' },
        { k: 'inv.kw', label: 'Potência (kW)', type: 'number' }, { k: 'inv.tensao', label: 'Tensão CA (V)', type: 'number' },
        { k: 'inv.fases', label: 'Saída', type: 'select', options: [{ v: 'mono', t: 'Monofásica' }, { v: 'tri', t: 'Trifásica' }] }, { k: 'inv.vmaxCC', label: 'Tensão CC máx. (V)', type: 'number' },
        { k: 'inv.mppts', label: 'Nº de MPPT', type: 'int' }, { k: 'inv.imaxMppt', label: 'Corrente máx. por MPPT (A)', type: 'number', help: 'Confere as strings em paralelo.' },
        { k: 'efic', label: 'Eficiência na tabela (%)', type: 'number' }, { k: 'fp', label: 'Fator de potência', type: 'number' }
      ], pr, function (k) { mudou(k === 'inv.qtd' && U.numOr(pr.inv.qtd, 1) > 1); }, 4),
      multi ? UI.grade(arranjo(0), pr.inv, function () { mudou(); }, 4) : null,
      extras,
      h('h4.secao-form', 'Arranjo e ligação'),
      UI.grade([
        multi ? null : { k: 'nStrings', label: 'Nº de strings', type: 'int', help: 'Sugerido pelo máximo de módulos por string.' },
        multi ? null : { k: 'porString', label: 'Módulos por string', placeholder: c0.tam.length ? 'Auto: ' + c0.tam.join(' + ') : '', help: 'Em branco = divide igual. Ou digite a divisão: 10+10+5.' },
        { k: 'maxStr', label: 'Máx. de módulos por string', type: 'int', help: 'Seu limite (padrão 10): o CRM divide e avisa por ele.' },
        multi ? null : { k: 'porMppt', label: 'Strings por MPPT (em paralelo)', placeholder: c0.grupos.length ? 'Auto: ' + c0.grupos.join(' + ') : '', help: 'Em branco = divide pelos MPPTs. Ou digite: 3+3+3. No desenho, as do mesmo MPPT ficam num bloco.' },
        { k: 'ligacao', label: 'Ligação da UC', type: 'select', options: [{ v: 'mono', t: 'Monofásica' }, { v: 'bi', t: 'Bifásica' }, { v: 'tri', t: 'Trifásica' }] },
        { k: 'telhado', label: 'Telhado (estilo B)', placeholder: 'Ex.: Fibrocimento' },
        { k: 'inclinacao', label: 'Inclinação (°) (estilo B)', type: 'number' }
      ], pr, function (k) {
        if (k === 'ligacao') comp();
        if (k === 'maxStr' || k === 'mod.qtd') { const nm = U.numOr(pr.mod.qtd, 0), mx = U.numOr(pr.maxStr, 10) || 10; if (nm > 0) pr.nStrings = Math.max(U.numOr(pr.nStrings, 0), Math.ceil(nm / mx)); }
        mudou(k === 'maxStr');
      }, 3),
      blocoAmpliacao()));

    // ampliação: módulos acrescentados no MPPT livre (podem ser de outro fabricante) e/ou inversor novo, em destaque na prancha
    function blocoAmpliacao() {
      const el = h('div.prancha-ampl');
      el.appendChild(h('h4.secao-form', 'Ampliação ou dois modelos de módulo'));
      el.appendChild(UI.campo({ k: 'ativa', label: 'Ampliação (acréscimo de módulos e/ou inversor novo) ou obra com dois modelos de módulo', type: 'checkbox',
        help: 'Os dados de cada módulo (e de cada inversor) saem um abaixo do outro na prancha. Na ampliação, o que é novo sai em destaque, com a nota.' }, pr.ampl, function () { mudou(true); }));
      if (!amp) return el;
      el.appendChild(UI.grade([
        { k: 'tipo', label: 'Tipo', type: 'select', cls: 'span2', options: P.TIPOS_AMPL },
        misto ? null : { k: 'destaque', label: 'Destaque do que é novo', type: 'select', options: P.ESTILOS_DESTAQUE }
      ], pr.ampl, function (k) { mudou(k === 'tipo'); }, 3));
      // módulo do acréscimo (ou o 2º modelo): do cadastro ou digitado (em branco = o mesmo módulo da obra)
      const cad = (S.list ? S.list('equipamentos') : []).filter(function (e) { return e.tipo === 'modulo' && e.ativo !== false; });
      const escolha = { id: '' };
      el.appendChild(h('h4.secao-form', misto ? '2º modelo de módulo' : 'Módulo do acréscimo (em branco = o mesmo da obra)'));
      if (cad.length) {
        el.appendChild(UI.grade([{ k: 'id', label: 'Puxar do cadastro', type: 'select', cls: 'span2',
          options: [{ v: '', t: '— escolher um módulo cadastrado —' }].concat(cad.map(function (e) { return { v: e.id, t: [e.fabricante, e.modelo, e.potencia ? e.potencia + ' Wp' : ''].filter(Boolean).join(' ') }; })) }],
        escolha, function () {
          const eq = cad.find(function (e) { return e.id === escolha.id; });
          if (!eq) return;
          const d = P.dadosModulo(eq, null, 0); delete d.qtd;
          Object.assign(pr.ampl.mod, d);
          mudou(true);
          UI.toast((misto ? '2º modelo de módulo: ' : 'Módulo do acréscimo: ') + [d.fab, d.modelo].filter(Boolean).join(' ') + '.', 'ok');
        }, 3));
      }
      el.appendChild(UI.grade([
        { k: 'fab', label: 'Fabricante', placeholder: pr.mod.fab || '' }, { k: 'modelo', label: 'Modelo', cls: 'span2', placeholder: pr.mod.modelo || '' },
        { k: 'w', label: 'Potência (W)', type: 'number', placeholder: pr.mod.w || '' }, { k: 'vmp', label: 'Vmp (V)', type: 'number' }, { k: 'imp', label: 'Imp (A)', type: 'number' },
        { k: 'voc', label: 'Voc (V)', type: 'number' }, { k: 'isc', label: 'Isc (A)', type: 'number' }, { k: 'celulas', label: 'Nº de células', type: 'int' },
        { k: 'coefVoc', label: 'Coef. de Voc (%/°C)', type: 'number' }
      ], pr.ampl.mod, function () { mudou(); }, 4));
      el.appendChild(h('h4.secao-form', misto ? (multi ? '2º modelo no INV1' : '2º modelo no inversor') : (multi ? 'Acréscimo do INV1' : 'Acréscimo do inversor')));
      el.appendChild(UI.grade(acrescimo(0).concat(misto ? [] : [{ k: 'inv.novo', label: multi ? 'INV1 novo (instalado nesta obra)' : 'Inversor novo ou trocado por um maior (instalado nesta obra)', type: 'checkbox', cls: 'span2', help: 'Sai em destaque nos diagramas e no layout.' }]), pr, function () { mudou(); }, 4));
      if (multi) el.appendChild(h('small.ajuda', misto ? 'Os módulos do 2º modelo do INV2… ficam no bloco de cada inversor, acima.' : 'O acréscimo e o "inversor novo" do INV2… ficam no bloco de cada inversor, acima.'));
      return el;
    }

    // ---------- sistema e baterias (híbrido / off-grid): o banco vem da proposta; disjuntores e cabos sugeridos pela corrente
    pr.bat = pr.bat || {};
    pr.bk = pr.bk || { disj: '', bit: '', cargas: '' };
    const comBat = P.comBaterias(pr), og = P.sistemaDe(pr) === 'offgrid';
    const cb = comBat ? P.calcBat(pr) : null;
    const fb = function (v, d) { return U.fmtSmart(v, d == null ? 2 : d); };
    grupo('Sistema e baterias (híbrido / off-grid)', comBat, h('div',
      UI.grade([
        { k: 'sistema', label: 'Tipo de sistema', type: 'select', options: [{ v: 'ongrid', t: 'On-Grid (sem baterias)' }, { v: 'hibrido', t: 'Híbrido (rede + baterias)' }, { v: 'offgrid', t: 'Off-Grid (isolado)' }],
          help: 'Vem da proposta. Híbrido: diagrama do armazenamento e do backup (QCC). Off-Grid: sem rede, medidor e padrão de entrada.' }
      ], pr, function () { mudou(true); }, 3),
      comBat ? h('div',
        h('h4.secao-form', 'Banco de baterias (da proposta)'),
        UI.grade([
          { k: 'bat.fab', label: 'Fabricante' }, { k: 'bat.modelo', label: 'Modelo' }, { k: 'bat.qtd', label: 'Quantidade', type: 'int' },
          { k: 'bat.kwh', label: 'Energia por bateria', type: 'number', suffix: 'kWh' }, { k: 'bat.v', label: 'Tensão por bateria', type: 'number', suffix: 'V' },
          { k: 'bat.serie', label: 'Baterias em série', type: 'int', help: 'Baixa tensão (48 V): 1.' }, { k: 'bat.dod', label: 'DoD', type: 'number', suffix: '%' }
        ], pr, function () { mudou(); }, 4),
        h('h4.secao-form', 'Circuito CC das baterias'),
        UI.grade([
          { k: 'batDisj', label: 'Disjuntor CC (A)', type: 'number', placeholder: cb && cb.disjAuto ? 'Auto: ' + cb.disjAuto : '',
            help: cb && cb.iBat > 0 ? 'Corrente máxima ' + fb(cb.iBat) + ' A (' + cb.origem + ') × 1,25.' : 'Informe a corrente de bateria no cadastro do inversor.' },
          { k: 'batBit', label: 'Cabo (+ e −)', type: 'number', suffix: 'mm²', placeholder: cb && cb.bitAuto ? 'Auto: ' + cb.bitAuto : '', help: 'Iz ≥ disjuntor (NBR 5410, PVC 70 °C).' },
          { k: 'batDist', label: 'Distância banco–inversor', type: 'number', suffix: 'm' }
        ], pr, function () { mudou(); }, 3),
        og ? null : h('h4.secao-form', 'Backup (EPS) → quadro de cargas críticas (QCC)'),
        UI.grade([
          og ? null : { k: 'bk.disj', label: 'Disjuntor do backup (A)', type: 'number', placeholder: cb && cb.bkDisjAuto ? 'Auto: ' + cb.bkDisjAuto : '',
            help: cb && cb.iBk > 0 ? 'Saída de backup ' + fb(cb.kwBk) + ' kW → ' + fb(cb.iBk) + ' A × 1,25.' : '' },
          og ? null : { k: 'bk.bit', label: 'Cabo do backup', type: 'number', suffix: 'mm²', placeholder: cb && cb.bkBitAuto ? 'Auto: ' + cb.bkBitAuto : '' },
          { k: 'bk.cargas', label: og ? 'Circuitos do quadro de cargas (QDC)' : 'Circuitos do QCC', cls: og ? 'span3' : '', placeholder: pr.cargasCrm ? 'Da proposta: ' + pr.cargasCrm : 'Ex.: Iluminação, Tomadas, Geladeira',
            help: 'Separados por vírgula (até 5 no desenho). Em branco = as cargas da proposta.' }
        ], pr, function () { mudou(); }, 3),
        cb ? h('p.ajuda-sec', 'Banco: ' + (cb.n > 0 ? cb.n + ' × ' + fb(cb.kwhUn) + ' kWh = ' + fb(cb.kwh) + ' kWh' + (cb.vBanco > 0 ? ' · ' + fb(cb.vBanco, 1) + ' V' : '') + ' · ' + cb.serie + 'S' + cb.par + 'P' +
          (cb.util ? ' · útil ' + fb(cb.util) + ' kWh' : '') : 'sem baterias') + '. Na prancha A: diagrama do armazenamento, seção 5 e a legenda; no off-grid, sem rede, medidor e padrão de entrada.') : null
      ) : null));

    // ---------- 3. circuitos e quedas de tensão
    const calc = h('div.tabela-rolagem');
    function pintarCalc() {
      const f = function (v, d) { return isFinite(v) && v ? U.fmt(v, d) : '—'; };
      const lista = P.inversores(pr), cs = lista.map(function (x) { return P.calcular(x.p); }), varios = lista.length > 1;
      const linhas = [];
      let k = 0;
      cs.forEach(function (c, j) {
        c.strings.forEach(function (s) {
          k++;
          linhas.push(h('tr', h('td', (varios ? 'INV' + (j + 1) + '-' : '') + 'STR' + k), h('td.num', String(s.n)), h('td.num', f(s.p, 2)), h('td.num', f(s.v, 1)), h('td.num', f(s.i, 2)), h('td.num', s.dist ? f(s.dist, 2) : '—'), h('td.num', s.dist ? f(s.dv, 2) : '—'), h('td.num', s.dist ? f(s.pct, 2) + '%' : '—')));
        });
      });
      cs.forEach(function (c, j) {
        const d = num(lista[j].p.ca.dist);
        linhas.push(h('tr', h('td', varios ? 'CA (INV' + (j + 1) + ')' : 'CA (inversor)'), h('td.num', '—'), h('td.num', f(c.kw, 2)), h('td.num', f(c.vInv, 0)), h('td.num', f(c.iInv, 2)), h('td.num', d ? f(d, 2) : '—'),
          h('td.num', d ? f(c.dvCa, 2) : '—'), h('td.num', d ? f(c.pctCa, 2) + '%' : '—')));
      });
      calc.replaceChildren(h('table.tabela.homolog-tab', h('thead', h('tr', ['Circuito', 'Módulos', 'kW', 'V', 'A', 'Dist. (m)', 'ΔV (V)', 'ΔV (%)'].map(function (t) { return h('th', t); }))), h('tbody', linhas)));
    }
    function num(v) { return U.numOr(v, 0); }
    const refCc = P.quedaRef(pr.cc.bit, false), refCa = P.quedaRef(pr.ca.bit, pr.inv && pr.inv.fases === 'tri');
    const ref = function (v, bit) { return v ? 'Referência para ' + bit + ' mm² (cobre a 70 °C): ≈ ' + U.fmt(v, 2) + ' V/A·km.' : ''; };
    grupo('3. Circuitos e quedas de tensão', true, h('div',
      h('h4.secao-form', multi ? 'Circuito CC (strings do INV1 — e dos outros, se não tiverem distância própria)' : 'Circuito CC (strings)'),
      UI.grade([
        { k: 'cc.bit', label: 'Cabo CC (mm²)', type: 'number' }, { k: 'cc.tipo', label: 'Tipo do cabo CC', placeholder: 'EPR SOLAR 1.8 KV' },
        { k: 'cc.un', label: 'Queda unitária (V/A·km)', help: ref(refCc, pr.cc.bit) },
        { k: 'terraMod', label: 'Aterramento dos módulos (mm²)', type: 'number', help: 'Vai no T dos ramais e na fiação das placas.' },
        { k: 'cc.dist1', label: 'Distância string 1 (m)', type: 'number' }, { k: 'cc.dist2', label: 'Distância demais strings (m)', type: 'number', placeholder: 'Igual à 1' },
        { k: 'limiteCC', label: 'Limite de queda CC (%)', type: 'number' }
      ], pr, function (k) { mudou(k === 'cc.bit'); }, 3),
      h('h4.secao-form', multi ? 'Circuito CA do INV1 (inversor → QGBT) — os outros no bloco de cada inversor' : 'Circuito CA (inversor → QGBT)'),
      UI.grade([
        { k: 'ca.bit', label: 'Cabo CA (mm²)', type: 'number' }, { k: 'ca.mat', label: 'Isolação', type: 'select', options: MATERIAIS }, { k: 'ca.iso', label: 'Classe / temperatura', type: 'select', options: opClasses('ca.iso') },
        { k: 'ca.un', label: 'Queda unitária (V/A·km)', help: ref(refCa, pr.ca.bit) },
        { k: 'condCA', label: 'Condutores (inversor → quadro)', type: 'select', options: [{ v: '', t: 'Pela saída do inversor' }].concat(P.CONDUTORES_CA),
          help: 'Definem o desenho (fases no multifilar e marcas no unifilar), a fiação, a corrente e o disjuntor. Em branco: trifásico = 3 fases.' },
        { k: 'caTerra', label: 'Terra do circuito CA (mm²)', type: 'number', placeholder: 'Auto: ' + (P.terraCA({ ca: pr.ca, terraBit: pr.terraBit }) || '—'),
          help: 'Condutor de proteção do inversor ao quadro. Em branco, pela fase (NBR 5410, tab. 58: até 16 mm² igual à fase; 25–35 → 16; acima, a metade).' },
        { k: 'ca.dist', label: 'Distância (m)', type: 'number' }, { k: 'limiteCA', label: 'Limite de queda CA (%)', type: 'number' }
      ], pr, function (k) { mudou(k === 'ca.bit' || k === 'condCA' || k === 'caTerra'); }, 3),
      trechoComum(),
      h('p.ajuda-sec', 'ΔV = queda unitária × corrente × distância ÷ 1000; % sobre a tensão da string (CC) ou do inversor (CA). Valores calculados:'), calc));
    pintarCalc();

    // alimentador da String Box CA (quadro geral → String Box CA), do projetista. Com mais de um inversor é o trecho comum e leva a
    // soma das correntes (em branco, a bitola sugerida); com um inversor, em branco, o mesmo cabo do inversor
    function trechoComum() {
      if (!pr.caComum) pr.caComum = { bit: '', mat: '', iso: '' };
      const ajuda = h('p.ajuda-sec'), igual = multi ? 'Igual à do INV1' : 'Igual à do inversor';
      elTrecho = h('div.prancha-alimentador',
        h('h4.secao-form', multi ? 'Trecho comum (quadro geral → String Box CA) — leva a soma das correntes dos inversores' : 'Alimentador da String Box CA (quadro geral → String Box CA)'),
        UI.grade([
          { k: 'caComum.bit', label: 'Cabo (mm²)', type: 'number' },
          { k: 'caComum.mat', label: 'Isolação', type: 'select', options: [{ v: '', t: igual }].concat(MATERIAIS) },
          { k: 'caComum.iso', label: 'Classe / temperatura', type: 'select', options: opClasses('caComum.iso', igual) }
        ], pr, function () { mudou(); }, 3), ajuda);
      elTrecho.ajuda = ajuda;
      atualizarTrecho();
      return elTrecho;
    }
    // sugestão do trecho comum (muda com a potência e a tensão de cada inversor): "Auto" no campo e a conta embaixo
    function atualizarTrecho() {
      if (!elTrecho) return;
      const cm = P.caboComum(pr), campo = elTrecho.querySelector('[data-k="caComum.bit"]');
      if (campo) campo.placeholder = cm.unico ? (String(pr.ca.bit || '').trim() ? 'Igual ao do inversor: ' + pr.ca.bit : '') : (cm.sug ? 'Auto: ' + cm.sug : '');
      elTrecho.ajuda.textContent = (cm.sug ? 'Sugestão: ' + cm.sug + ' mm² — Iz ≥ 1,25 × ' + U.fmt(cm.iTot, 2) + ' A (' + (cm.unico ? 'corrente do inversor' : 'soma dos inversores') + ') = ' + U.fmt(1.25 * cm.iTot, 2) + ' A (NBR 5410, tab. 36, B1). ' : '') +
        (cm.unico ? 'Em branco, igual ao cabo do inversor. ' : 'Em branco, vale a sugestão. ') +
        'Sai no multifilar (acima da String Box CA), na marca do QD no unifilar, no diagrama de blocos e no estilo B (String Box CA → QGBT); o cabo do inversor fica só no circuito do inversor.';
    }

    // ---------- 4. proteções
    const sug = c0.iInv > 0 ? P.proxDisjuntor(1.25 * c0.iInv) : null;
    grupo('4. Proteções', true, h('div',
      UI.grade([
        { k: 'disjGeral', label: 'Disjuntor geral (A)', type: 'number', help: 'O mesmo da Homologação.' },
        { k: 'disjCa', label: multi ? 'Disjuntor CA do INV1 (A)' : 'Disjuntor CA do inversor (A)', type: 'number', help: sug ? 'Sugestão: ' + sug + ' A (≥ 1,25 × ' + U.fmt(c0.iInv, 2) + ' A).' : '' },
        { k: 'disjCaKa', label: 'Capacidade de interrupção (kA)', type: 'number' }
      ], pr, function () { comp(); mudou(); }, 3),
      h('h4.secao-form', 'DPS CA'),
      UI.grade([
        { k: 'dpsCa.classe', label: 'Classe', type: 'select', options: ['I', 'II', 'I+II', 'III'] }, { k: 'dpsCa.uc', label: 'Uc (V)', type: 'number' },
        { k: 'dpsCa.in', label: 'In (kA)', type: 'number' }, { k: 'dpsCa.imax', label: 'Imáx (kA)', type: 'number' }, { k: 'dpsCa.up', label: 'Up (kV)', placeholder: '1,2' }
      ], pr, function (k) { if (k === 'dpsCa.in') comp(); mudou(); }, 5),
      h('h4.secao-form', 'Lado CC'),
      UI.grade([
        { k: 'dpsCcUcpv', label: 'DPS CC — Ucpv (V)', type: 'number', help: 'Só para a conferência com o Voc no frio.' },
        { k: 'sbCc', label: 'String box (entradas/saídas)', placeholder: '4E/2S' }
      ], pr, function () { mudou(); }, 3)));

    // ---------- 5. cabos de entrada, saída e ramal
    // o texto do detalhe do padrão (rede BT → poste), como sai na prancha
    const textoRamal = h('div.campo.prancha-ramal-texto');
    const atualizarRamal = function () {
      const comp = P.ramalComp(pr);
      textoRamal.innerHTML = '';
      textoRamal.appendChild(h('label', 'Sai no desenho'));
      textoRamal.appendChild(h('div.prancha-ramal-preview', h('span', P.ramalDesc(pr)), h('span', comp || '(informe a bitola)')));
    };
    atualizarRamal();
    grupo('5. Ramal, entrada, saída e aterramento', false, h('div',
      h('h4.secao-form', 'Ramal de ligação (rede da distribuidora → padrão)'),
      UI.grade([
        { k: 'ramal.cond', label: 'Condutores fase', type: 'int', placeholder: String(P.FASES_LIG[pr.ligacao] || 2), help: 'Mono 1, bi 2, tri 3 (+ neutro).' },
        { k: 'ramal.bit', label: 'Bitola (mm²)', type: 'number' }, { k: 'ramal.neutro', label: 'Neutro (mm²)', type: 'number' },
        { k: 'ramal.tipo', label: 'Tipo (estilo A)', placeholder: 'XLPE- MULTIPLEX' }, { k: 'ramal.iso', label: 'Classe / temperatura', type: 'select', options: opClasses('ramal.iso') }
      ], pr, function () { atualizarRamal(); mudou(); }, 5),
      UI.grade([
        { k: 'ramal.desc', label: 'Cabo no detalhe do padrão', type: 'select', options: function (st) {
          const v = String(U.get(st, 'ramal.desc') || '').trim();
          return (v && P.DESC_RAMAL.indexOf(v) < 0 ? [v] : []).concat(P.DESC_RAMAL.map(function (d, i) { return { v: i ? d : '', t: d }; }));
        } },
        { el: textoRamal }
      ], pr, function () { atualizarRamal(); mudou(); }, 3),
      h('h4.secao-form', 'Ramal de entrada (padrão → medidor)'),
      UI.grade([{ k: 'entrada.bit', label: 'Bitola (mm²)', type: 'number', help: 'A "bitola fase" da Homologação.' }, { k: 'entrada.mat', label: 'Isolação', type: 'select', options: MATERIAIS }, { k: 'entrada.iso', label: 'Classe / temperatura', type: 'select', options: opClasses('entrada.iso') }],
        pr, function (k) { if (k === 'entrada.bit') comp(); mudou(); }, 3),
      h('h4.secao-form', 'Ramal de saída (medidor → QGBT)'),
      UI.grade([{ k: 'saida.bit', label: 'Bitola (mm²)', type: 'number' }, { k: 'saida.mat', label: 'Isolação', type: 'select', options: MATERIAIS }, { k: 'saida.iso', label: 'Classe / temperatura', type: 'select', options: opClasses('saida.iso') }], pr, function () { mudou(); }, 3),
      UI.grade([{ k: 'terraBit', label: 'Aterramento principal (mm²)', type: 'number', help: 'BEP, caixa de inspeção, haste e barra de terra do QGBT (o mesmo da Homologação). O terra do circuito CA de cada inversor fica no circuito dele; o dos módulos, em Circuito CC.' }], pr, function () { comp(); mudou(); }, 3)));

    // ---------- 6. detalhe da instalação
    grupo('6. Detalhe da instalação (fiação, eletrodutos e aterramento)', false, h('div',
      UI.grade([
        { k: 'fia.placas', label: 'Fiação das placas', placeholder: ph(auto.fiaPlacas) }, { k: 'fia.sb', label: 'Fiação da string box (estilo B)', placeholder: ph(auto.fiaSb) },
        { k: 'fia.inversor', label: 'Fiação do inversor', placeholder: ph(auto.fiaInversor) }, { k: 'fia.qgbt', label: 'Fiação do QGBT' }, { k: 'fia.ramal', label: 'Fiação do ramal' },
        { k: 'elet.placas', label: 'Eletroduto das placas' }, { k: 'elet.inversor', label: 'Eletroduto do inversor' }, { k: 'elet.ramal', label: 'Eletroduto do ramal' },
        { k: 'haste', label: 'Haste de aterramento' }, { k: 'cxPassagem', label: 'Caixa de passagem' }, { k: 'cxInspecao', label: 'Caixa de inspeção' }
      ], pr, function () { mudou(); }, 3),
      h('p.ajuda-sec', 'Fiação em branco = automática pelas strings, bitolas e ligação (ex.: 4#6(T#6) = 4 condutores de 6 mm² + terra de 6 mm²).')));

    // ---------- 7. arquivos para a Energisa: planta de localização (mapa), projeto elétrico e diagramas
    pr.planta = pr.planta || { modelo: 'a4', fonte: '', zoom: '', fotoId: null };
    const Ma = App.Mapas, cfgM = Ma.config(ctx.empresa);
    const fonteTxt = function () { const f = Ma.fonteEfetiva(pr.planta.fonte, cfgM); return { google: 'Google (satélite com ruas)', esri: 'Esri (satélite com ruas)', osm: 'OpenStreetMap (ruas)', imagem: 'imagem enviada' }[f]; };
    const fotoInfo = h('small.ajuda');
    const pintarFoto = function () { fotoInfo.textContent = pr.planta.fotoId ? 'Imagem enviada guardada (usada com a fonte "Imagem enviada").' : 'Nenhuma imagem enviada.'; };
    const arqFoto = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: async function () {
      const fl = arqFoto.files[0];
      if (!fl) return;
      try {
        const url = await U.readFileAsDataURL(fl);
        pr.planta.fotoId = await App.Fotos.salvar({ dataURL: url, nome: fl.name });
        pr.planta.fonte = 'imagem';
        mudou(true); UI.toast('Imagem do mapa guardada: a planta usa a imagem enviada.', 'ok');
      } catch (e) { UI.toast('Não foi possível ler a imagem (' + e.message + ').', 'erro'); } finally { arqFoto.value = ''; }
    } });
    pintarFoto();
    grupo('7. Arquivos para a Energisa (planta de localização, projeto elétrico e diagramas)', false, h('div',
      h('p.ajuda-sec', 'Três PDFs com carimbo próprio para o portal da distribuidora: 1 — planta de localização (mapa pelas coordenadas da seção 1), 2 — projeto elétrico (a prancha completa, ' +
        'como configurada acima) e 3 — diagramas unifilar e multifilar (A3, recortados da prancha A). Mapa atual: ' + fonteTxt() + '.'),
      UI.grade([
        { k: 'planta.modelo', label: 'Modelo da planta de localização', type: 'select', cls: 'span2', options: App.PranchasEnergisa.MODELOS_PLANTA },
        { k: 'revisao', label: 'Revisão dos desenhos', placeholder: '0' },
        { k: 'planta.fonte', label: 'Mapa', type: 'select', cls: 'span2', options: [{ v: '', t: 'Padrão da empresa (Configurações › Empresa › Mapas)' }].concat(Ma.FONTES) },
        { k: 'planta.zoom', label: 'Aproximação (zoom)', type: 'select', options: [{ v: '', t: 'Padrão (17)' }, { v: '16', t: '16 — bairro' }, { v: '17', t: '17 — quadras' }, { v: '18', t: '18 — lote' }, { v: '19', t: '19 — telhado' }] }
      ], pr, function () { mudou(true); }, 3),
      h('div.campo', h('label', 'Imagem do mapa (opcional): print do Google Maps ou Google Earth centralizado na UC'), h('div', arqFoto,
        pr.planta.fotoId ? h('button.btn.pequeno', { type: 'button', onclick: function () { pr.planta.fotoId = null; if (pr.planta.fonte === 'imagem') pr.planta.fonte = ''; mudou(true); } }, 'Remover imagem') : null), fotoInfo),
      h('div.barra-itens',
        h('button.btn.pequeno.btn-planta-ver', { type: 'button', onclick: function () {
          App.Visualizar.abrir(async function () {
            const g = await App.PranchasEnergisa.gerar(pr, { ctx: ctx, distribuidora: distribuidora(), so: ['planta'] });
            g.avisos.forEach(function (a) { UI.toast(a, 'aviso', 8000); });
            return { blob: g.arquivos[0].blob, nome: g.arquivos[0].nome };
          }, { titulo: 'Planta de localização — ' + ((pr.cliente && pr.cliente.nome) || '') });
        } }, '👁 Visualizar a planta de localização'),
        h('button.btn.pequeno.primario.btn-energisa', { type: 'button', onclick: arquivosEnergisa }, '⬇ Arquivos para a Energisa'))));

    pintarResumo();

    /** Distribuidora da obra (concessionária da proposta). */
    function distribuidora() {
      const prop = inst.propostaId ? S.get('propostas', inst.propostaId) : null;
      const c = prop && prop.concessionariaId ? (ctx.concessionarias || []).find(function (x) { return x.id === prop.concessionariaId; }) : null;
      return (c && c.nome) || 'Energisa';
    }

    /** Gera os 3 PDFs e mostra a lista com o tamanho de cada um, para baixar um a um ou todos num ZIP. */
    async function arquivosEnergisa(ev) {
      if (!(await escolherFolhas())) return;
      const b = ev && ev.target, txt0 = b ? b.textContent : '';
      if (b) { b.disabled = true; b.textContent = 'Gerando…'; }
      try {
        const g = await App.PranchasEnergisa.gerar(pr, { ctx: ctx, distribuidora: distribuidora() });
        g.avisos.forEach(function (a) { UI.toast(a, 'aviso', 9000); });
        // as ruas do croqui ficam gravadas na prancha (a próxima geração não consulta o mapa de novo)
        if (g.croquiMapa && g.croquiMapa !== pr.croquiMapa) { pr.croquiMapa = g.croquiMapa; o.mudou(); }
        const mb = function (x) { return U.fmtSmart(x.blob.size / 1048576, 2) + ' MB'; };
        const lim = P.LIMITE_ENVIO_MB - P.FOLGA_ASSINATURA_MB;
        UI.modal({
          titulo: 'Arquivos para a Energisa',
          largo: true,
          corpo: h('div.energisa-arquivos',
            h('p.ajuda-sec', 'Envie cada arquivo no campo correspondente do portal. Limite do portal: ' + U.fmtSmart(P.LIMITE_ENVIO_MB, 1) + ' MB por arquivo (deixe folga para a assinatura digital).'),
            h('ul.lista-energisa', g.arquivos.map(function (a) {
              return h('li', h('span', h('strong', a.titulo), h('small', ' ' + a.nome + ' · ' + mb(a) + (a.paginas > 1 ? ' · ' + a.paginas + ' páginas' : '') + (a.blob.size / 1048576 > lim ? ' ⚠ perto do limite' : ''))),
                h('span.acoes-energisa',
                  h('button.btn.pequeno', { type: 'button', onclick: function () { App.Visualizar.abrir(function () { return Promise.resolve({ blob: a.blob, nome: a.nome }); }, { titulo: a.titulo }); } }, '👁'),
                  h('button.btn.pequeno.primario', { type: 'button', onclick: function () { U.download(a.blob, a.nome); } }, '⬇ Baixar')));
            }))),
          acoes: [
            { label: '⬇ Baixar os ' + g.arquivos.length + ' (ZIP)', onClick: async function () { U.download(await App.PranchasEnergisa.zip(g.arquivos), App.PranchasEnergisa.nomeArquivo(pr, 'planta').replace(/^1 - Planta de localizacao/, 'Arquivos Energisa').replace(/\.pdf$/, '.zip')); }, manterAberto: true },
            { label: 'Fechar', primario: true }
          ]
        });
        if (o.registrar) o.registrar('📐 Arquivos para a Energisa gerados (planta de localização, projeto elétrico e diagramas).');
      } catch (e) {
        console.error(e);
        UI.toast(e.message, 'erro', 8000);
      } finally {
        if (b) { b.disabled = false; b.textContent = txt0; }
      }
    }
  }

  /** Coordenadas aproximadas da rua pelo CEP do cliente da obra (gravadas ao buscar o CEP no cadastro): {lat, lon, cep} ou null. */
  function pontoDoCep(inst) {
    const cli = inst && inst.clienteId ? App.Store.get('clientes', inst.clienteId) : null, g = cli && cli.geoCep;
    if (!g || !isFinite(g.lat) || !isFinite(g.lon)) return null;
    // vale só para o CEP que está no cadastro
    if (g.cep && String(cli.cep || '').replace(/\D/g, '') !== String(g.cep).replace(/\D/g, '')) return null;
    return { lat: Number(g.lat), lon: Number(g.lon), cep: g.cep || cli.cep };
  }
  App.pontoDoCep = pontoDoCep;

  App.PranchasTela = { secao: secao };
})(window.App);
