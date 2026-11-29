/*
 * Leads: quadro por etapa (arrastar ou escolher a etapa), lista, ficha do lead (contato, andamento, interesse, origem,
 * estimativa pela conta, histórico, WhatsApp com mensagem pronta e "Gerar proposta"), campanhas (código do anúncio, link do
 * WhatsApp com o código e o investimento) e o relatório por origem e por campanha. Importa a planilha dos formulários do
 * Facebook/Instagram. Os leads do robô do WhatsApp chegam pela nuvem e aparecem aqui com 🤖.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, h = U.h;
  const PREF = 'gsp.leads.aba';

  function quem() {
    const s = App.Acesso && App.Acesso.sessao();
    const emp = App.Store.config().empresa || {};
    return s && s.nome ? { nome: s.nome, email: s.email || '' } : { nome: emp.responsavel || emp.nomeCurto || '', email: '' };
  }
  function foneEmpresa() { const e = App.Store.config().empresa || {}; return e.whatsapp || e.telefone || ''; }
  function dataHora(iso) { const s = String(iso || ''); return s ? U.dataBR(s.slice(0, 10)) + (s.length > 10 ? ' ' + s.slice(11, 16) : '') : ''; }
  function reais(v) { return App.Leads.num(v) > 0 ? U.brl(App.Leads.num(v)) : ''; }

  /** Acerta as etapas pelas propostas ligadas (aprovada → ganho, recusada → perdido). */
  App.sincronizarLeads = function () {
    const S = App.Store;
    App.Leads.sincronizar(S.list('leads'), S.list('propostas')).forEach(function (l) { S.save('leads', l); });
  };

  /** Mensagem pronta do WhatsApp para o lead (Configurações › Textos padrão). */
  function mensagemLead(lead, chave) {
    const ctx = App.Calc.contexto(), emp = ctx.empresa || {}, q = quem();
    const v = App.Leads.variaveis(lead, { empresa: emp.nomeCurto || emp.razao || '', vendedor: (lead.responsavel && lead.responsavel.nome) || q.nome || emp.nomeCurto || '' });
    return App.Acompanhamento.preencher((ctx.textos && ctx.textos[chave]) || App.DEFAULTS.textos[chave], v);
  }

  /** Janela do WhatsApp: escolhe a mensagem pronta, edita e abre a conversa; o envio entra no histórico. */
  function abrirWhatsApp(lead, aoEnviar) {
    const L = App.Leads, UI = App.UI;
    if (!L.fone(lead.whatsapp || lead.fone)) { UI.toast('Informe o WhatsApp do lead.', 'erro'); return; }
    const modelos = [{ v: 'leadContato', t: 'Primeiro contato' }, { v: 'leadRetorno', t: 'Retorno' }, { v: 'leadVisita', t: 'Confirmar a visita' }, { v: '', t: 'Mensagem livre' }];
    const est = { modelo: lead.etapa === 'novo' ? 'leadContato' : (lead.visitaEm && lead.etapa === 'visita' ? 'leadVisita' : 'leadRetorno'), texto: '' };
    est.texto = mensagemLead(lead, est.modelo);
    const campoTexto = UI.campo({ k: 'texto', label: 'Mensagem (pode editar)', type: 'textarea', rows: 8 }, est);
    const sel = UI.campo({ k: 'modelo', label: 'Modelo', type: 'select', options: modelos }, est, function () {
      est.texto = est.modelo ? mensagemLead(lead, est.modelo) : '';
      campoTexto.querySelector('textarea').value = est.texto;
    });
    UI.modal({
      titulo: 'WhatsApp — ' + lead.nome, corpo: h('div', sel, campoTexto, h('small.ajuda', 'Os textos ficam em Configurações › Textos padrão › Leads.')),
      acoes: [{ label: 'Cancelar' }, {
        label: '📲 Abrir o WhatsApp', primario: true, onClick: function () {
          window.open(L.linkWhatsApp(lead.whatsapp || lead.fone, est.texto), '_blank', 'noopener');
          if (aoEnviar) aoEnviar(est.texto, (modelos.find(function (m) { return m.v === est.modelo; }) || {}).t || 'Mensagem');
        }
      }]
    });
  }

  /** Pede o motivo da perda; devolve uma Promise com o motivo (ou null, se cancelou). */
  function pedirMotivo() {
    const UI = App.UI;
    return new Promise(function (res) {
      const est = { motivo: App.Leads.MOTIVOS_PERDA[0], nota: '' };
      let ok = false;
      UI.modal({
        titulo: 'Por que não fechou?', corpo: UI.grade([
          { k: 'motivo', label: 'Motivo', type: 'select', options: App.Leads.MOTIVOS_PERDA },
          { k: 'nota', label: 'Observação (opcional)', cls: 'span2' }
        ], est),
        acoes: [{ label: 'Cancelar' }, { label: 'Marcar como perdido', perigo: true, onClick: function () { ok = true; res(est); } }],
        aoFechar: function () { if (!ok) res(null); }
      });
    });
  }

  /** Muda a etapa (pedindo o motivo, se perdido) e grava. */
  async function moverEtapa(lead, etapa, depois) {
    const L = App.Leads, S = App.Store;
    if (lead.etapa === etapa) return;
    let o = { por: quem().nome };
    if (etapa === 'perdido') { const m = await pedirMotivo(); if (!m) { if (depois) depois(); return; } o = Object.assign(o, { motivo: m.motivo, nota: m.nota }); }
    L.mudarEtapa(lead, etapa, o);
    S.save('leads', lead);
    App.UI.toast(lead.nome + ': ' + L.rotulo(L.ETAPAS, etapa) + '.', 'ok');
    if (depois) depois();
  }

  /** Gera a proposta: cliente do lead (o mesmo WhatsApp ou um novo) e a proposta nova já com o consumo e a cidade. */
  function gerarProposta(lead) {
    const L = App.Leads, S = App.Store;
    if (lead.propostaId && S.get('propostas', lead.propostaId)) { App.UI.ir('#/proposta/' + lead.propostaId); return; }
    let cli = L.clienteDoLead(lead, S.list('clientes'));
    if (!cli) { cli = L.paraCliente(lead); S.save('clientes', cli); App.UI.toast('Cliente ' + cli.nome + ' cadastrado a partir do lead.', 'ok'); }
    lead.clienteId = cli.id;
    S.save('leads', lead);
    const tipo = lead.interesse === 'hibrido' || lead.interesse === 'offgrid' ? '&tipo=' + lead.interesse : '';
    App.UI.ir('#/proposta/nova?cliente=' + encodeURIComponent(cli.id) + '&lead=' + encodeURIComponent(lead.id) + tipo);
  }

  /** Cadastro rápido (o mesmo WhatsApp com lead em aberto não duplica). */
  function novoLeadRapido(aoCriar) {
    const L = App.Leads, S = App.Store, UI = App.UI;
    const camps = S.list('campanhas');
    const est = { nome: '', whatsapp: '', cidade: (S.config().empresa || {}).cidade || '', conta: '', origem: '', campanha: '', interesse: '', mensagem: '' };
    const dl = h('datalist#lista-campanhas', camps.map(function (c) { return h('option', { value: L.codigo(c.codigo) }, c.nome || ''); }));
    const grade = UI.grade([
      { k: 'nome', label: 'Nome', required: true },
      { k: 'whatsapp', label: 'WhatsApp', placeholder: '(67) 99999-0000', type: 'tel' },
      { k: 'cidade', label: 'Cidade' },
      { k: 'conta', label: 'Conta de luz (média)', type: 'money' },
      { k: 'origem', label: 'De onde veio', type: 'select', options: [{ v: '', t: '—' }].concat(L.ORIGENS.map(function (o) { return { v: o.id, t: o.t }; })) },
      { k: 'campanha', label: 'Código do anúncio', placeholder: 'ex.: KIT700' },
      { k: 'interesse', label: 'Interesse', type: 'select', options: [{ v: '', t: '—' }].concat(L.INTERESSES.map(function (o) { return { v: o.id, t: o.t }; })) },
      { k: 'mensagem', label: 'Mensagem do cliente (opcional)', type: 'textarea', rows: 2, cls: 'span2', placeholder: 'Cole a primeira mensagem: o código do anúncio é reconhecido sozinho' }
    ], est, null, 2);
    const inCamp = grade.querySelector('[data-k="campanha"]');
    if (inCamp) inCamp.setAttribute('list', 'lista-campanhas');
    UI.modal({
      titulo: 'Novo lead', largo: true, corpo: h('div', grade, dl),
      acoes: [{ label: 'Cancelar' }, {
        label: 'Salvar o lead', primario: true, onClick: function () {
          if (!String(est.nome).trim() && !L.fone(est.whatsapp)) { UI.toast('Informe o nome ou o WhatsApp.', 'erro'); return false; }
          const r = L.receber(S.list('leads'), est, { canal: 'manual', por: quem().nome, campanhas: camps });
          S.save('leads', r.lead);
          UI.toast(r.novo ? 'Lead ' + r.lead.nome + ' criado.' : 'Esse WhatsApp já tem um lead em aberto (' + r.lead.nome + '): o contato entrou no histórico dele.', r.novo ? 'ok' : 'info', r.novo ? 3000 : 6000);
          if (aoCriar) aoCriar(r.lead);
        }
      }]
    });
  }

  /** Importação da planilha dos formulários de cadastro do Facebook/Instagram (ou outra com nome e telefone). */
  function importarPlanilha(arquivo, depois) {
    const L = App.Leads, S = App.Store, UI = App.UI;
    arquivo.arrayBuffer().then(function (buf) {
      const dados = L.lerCSV(L.lerArquivo(buf));
      if (!dados.length) { UI.toast('Não encontrei leads nessa planilha (preciso de uma coluna de nome ou de telefone).', 'erro', 6000); return; }
      // simula para mostrar o resumo antes de gravar
      const lista = S.list('leads'), camps = S.list('campanhas');
      let novos = 0, existentes = 0, semFone = 0;
      const resultado = [];
      dados.forEach(function (d) {
        const r = L.receber(lista.concat(resultado.map(function (x) { return x.lead; })), d, { canal: 'planilha', por: quem().nome, campanhas: camps });
        if (!L.fone(d.whatsapp)) semFone++;
        if (r.novo) novos++; else existentes++;
        // o mesmo lead que chegou duas vezes na planilha fica uma vez só (a última versão)
        const j = resultado.findIndex(function (x) { return x.lead.id === r.lead.id; });
        if (j >= 0) resultado[j] = r; else resultado.push(r);
      });
      UI.modal({
        titulo: 'Importar leads', corpo: h('div',
          h('p', h('strong', dados.length + (dados.length === 1 ? ' linha' : ' linhas')), ' na planilha:'),
          h('ul', h('li', novos + (novos === 1 ? ' lead novo' : ' leads novos')),
            existentes ? h('li', existentes + ' com WhatsApp que já tem lead em aberto (entra como novo contato no histórico)') : null,
            semFone ? h('li', semFone + ' sem telefone válido (entram assim mesmo; complete na ficha)') : null),
          h('small.ajuda', 'Origem pela plataforma (Instagram/Facebook), código pelo nome do anúncio e as respostas do formulário na observação.')),
        acoes: [{ label: 'Cancelar' }, {
          label: 'Importar', primario: true, onClick: function () {
            resultado.forEach(function (r) { S.save('leads', r.lead); });
            UI.toast(resultado.length + ' leads importados.', 'ok');
            if (depois) depois();
          }
        }]
      });
    }).catch(function (e) { UI.toast('Não foi possível ler a planilha: ' + e.message, 'erro'); });
  }

  /* ------------------------------------------------------------ página: quadro, lista, campanhas e relatório */

  App.UI.rota('/leads', function (cont, params, qs) {
    const UI = App.UI, S = App.Store, L = App.Leads;
    App.sincronizarLeads();
    let aba = (qs && qs.get('aba')) || (function () { try { return localStorage.getItem(PREF) || 'quadro'; } catch (e) { return 'quadro'; } })();
    const filtro = { q: '', origem: '', campanha: '' };
    const arq = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv', hidden: true, 'aria-label': 'Planilha de leads' });
    arq.addEventListener('change', function () { const f = arq.files && arq.files[0]; if (f) importarPlanilha(f, render); arq.value = ''; });
    cont.appendChild(UI.cabecalho('Leads', 'Os contatos antes da proposta: de onde vieram, em que etapa estão e quando retornar. O robô do WhatsApp também entrega os leads aqui (🤖).', [
      h('button.btn.primario.btn-novo-lead', { type: 'button', onclick: function () { novoLeadRapido(function () { render(); }); } }, '+ Novo lead'),
      h('button.btn.btn-importar-leads', { type: 'button', title: 'Planilha dos formulários de cadastro dos anúncios (Gerenciador de Anúncios › Central de leads › Baixar)', onclick: function () { arq.click(); } }, '⬆ Importar planilha'), arq
    ]));
    const abas = [['quadro', '🗂 Quadro'], ['lista', '☰ Lista'], ['campanhas', '📣 Campanhas'], ['relatorio', '📊 Relatório']];
    const nav = h('div.abas.leads-abas', { role: 'tablist' });
    const area = h('div.leads-area');
    cont.appendChild(nav); cont.appendChild(area);

    const norm = function (x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
    function filtrados() {
      const q = norm(filtro.q).trim(), qd = String(filtro.q || '').replace(/\D/g, '');
      return S.list('leads').filter(function (l) {
        if (filtro.origem && (l.origem || '') !== filtro.origem) return false;
        if (filtro.campanha && l.campanha !== filtro.campanha) return false;
        return !q || norm([l.nome, l.whatsapp, l.cidade, l.campanha, l.email].join(' ')).indexOf(q) >= 0 || (qd.length >= 4 && String(l.fone || '').indexOf(qd) >= 0);
      });
    }
    function barraFiltro() {
      const campanhas = Array.from(new Set(S.list('leads').map(function (l) { return l.campanha; }).filter(Boolean))).sort();
      return h('div.leads-filtro', UI.grade([
        { k: 'q', label: 'Buscar', placeholder: 'Nome, WhatsApp, cidade ou código' },
        { k: 'origem', label: 'Origem', type: 'select', options: [{ v: '', t: 'Todas' }].concat(L.ORIGENS.map(function (o) { return { v: o.id, t: o.t }; })) },
        { k: 'campanha', label: 'Anúncio', type: 'select', options: [{ v: '', t: 'Todos' }].concat(campanhas) }
      ], filtro, function (k) { if (k === 'q') { clearTimeout(barraFiltro.t); barraFiltro.t = setTimeout(desenharConteudo, 200); } else desenharConteudo(); }, 3));
    }
    let conteudo = null;
    function desenharConteudo() {
      if (!conteudo) return;
      conteudo.replaceChildren(aba === 'quadro' ? quadro() : lista());
    }
    function render() {
      nav.replaceChildren.apply(nav, abas.map(function (a) {
        return h('button.aba' + (a[0] === aba ? '.ativa' : ''), { type: 'button', role: 'tab', 'aria-selected': String(a[0] === aba), 'data-aba': a[0],
          onclick: function () { aba = a[0]; try { localStorage.setItem(PREF, aba); } catch (e) { /* indisponível */ } render(); } }, a[1]);
      }));
      area.replaceChildren();
      if (aba === 'campanhas') { area.appendChild(campanhas()); return; }
      if (aba === 'relatorio') { area.appendChild(relatorio()); return; }
      area.appendChild(barraFiltro());
      conteudo = h('div');
      area.appendChild(conteudo);
      desenharConteudo();
    }

    /* ---------- quadro por etapa */
    function quadro() {
      const leads = filtrados(), hoje = L.hoje();
      const alertas = {};
      L.acompanhar(leads, hoje).forEach(function (x) { alertas[x.lead.id] = x; });
      const ordem = function (a, b) {
        const pa = alertas[a.id] ? alertas[a.id].peso : 9, pb = alertas[b.id] ? alertas[b.id].peso : 9;
        return (pa - pb) || String(b.atualizadoEm || '').localeCompare(String(a.atualizadoEm || ''));
      };
      const wrap = h('div.leads-quadro');
      L.ETAPAS.forEach(function (e) {
        let itens = leads.filter(function (l) { return l.etapa === e.id; });
        const total = itens.length;
        if (e.id === 'ganho' || e.id === 'perdido') itens = itens.filter(function (l) { return !l.etapaEm || l.etapaEm >= L.somarDias(hoje, -30); });
        itens.sort(ordem);
        const col = h('section.lead-col.etapa-' + e.id, { 'data-etapa': e.id, 'aria-label': e.t },
          h('header', h('strong', e.t), h('span.lead-col-n', String(total))),
          (e.id === 'ganho' || e.id === 'perdido') && total > itens.length ? h('small.ajuda', 'Últimos 30 dias (todos na Lista)') : null,
          itens.length ? itens.map(function (l) { return cartao(l, alertas[l.id]); }) : h('p.lead-vazio', '—'));
        col.addEventListener('dragover', function (ev) { ev.preventDefault(); col.classList.add('alvo'); });
        col.addEventListener('dragleave', function () { col.classList.remove('alvo'); });
        col.addEventListener('drop', function (ev) {
          ev.preventDefault(); col.classList.remove('alvo');
          const id = ev.dataTransfer.getData('text/plain'), l = S.get('leads', id);
          if (l) moverEtapa(l, e.id, desenharConteudo);
        });
        wrap.appendChild(col);
      });
      return wrap;
    }
    function cartao(l, al) {
      const det = [l.cidade, l.origem ? L.rotulo(L.ORIGENS, l.origem) : '', l.campanha].filter(Boolean).join(' · ');
      const selEtapa = h('select.lead-etapa-sel', { 'aria-label': 'Etapa de ' + l.nome, onchange: function () { const lead = S.get('leads', l.id); moverEtapa(lead, selEtapa.value, desenharConteudo); } },
        L.ETAPAS.map(function (e) { const o = h('option', { value: e.id }, e.t); if (e.id === l.etapa) o.selected = true; return o; }));
      const card = h('article.lead-card', { draggable: 'true', 'data-id': l.id },
        h('div.lead-card-topo', h('a', { href: '#/lead/' + l.id }, l.nome || 'Sem nome'), l.canal === 'robo' ? h('span.lead-robo', { title: 'Chegou pelo robô do WhatsApp' }, '🤖') : null),
        det ? h('small', det) : null,
        App.Leads.num(l.conta) > 0 ? h('small', 'Conta ' + reais(l.conta) + (l.estimativa && l.estimativa.kwp ? ' · ' + U.fmtSmart(l.estimativa.kwp, 2) + ' kWp' : '')) : null,
        al ? h('span.bi-chip.' + (al.peso === 0 ? 'critico' : al.peso === 1 ? 'alerta' : 'neutro'), al.motivo)
          : (l.proximoContato ? h('small', '📅 Retorno ' + U.dataBR(l.proximoContato)) : (l.etapa === 'perdido' && l.motivoPerda ? h('small', l.motivoPerda) : null)),
        h('div.lead-card-acoes',
          L.fone(l.whatsapp || l.fone) ? h('button.btn.pequeno', { type: 'button', title: 'WhatsApp com mensagem pronta', 'aria-label': 'WhatsApp de ' + l.nome, onclick: function () {
            const lead = S.get('leads', l.id);
            abrirWhatsApp(lead, function (txt, mod) { L.registrar(lead, 'whatsapp', mod + ' enviado pelo WhatsApp', quem().nome); if (lead.etapa === 'novo') L.mudarEtapa(lead, 'contato', { por: quem().nome }); S.save('leads', lead); desenharConteudo(); });
          } }, '📲') : null,
          selEtapa));
      card.addEventListener('dragstart', function (ev) { ev.dataTransfer.setData('text/plain', l.id); ev.dataTransfer.effectAllowed = 'move'; });
      return card;
    }

    /* ---------- lista */
    function lista() {
      const leads = filtrados().sort(function (a, b) { return String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')); });
      if (!leads.length) return h('p.vazio', S.list('leads').length ? 'Nenhum lead com esses filtros.' : 'Nenhum lead ainda. Cadastre em "+ Novo lead", importe a planilha dos anúncios ou ligue o robô do WhatsApp.');
      return h('div.tabela-wrap', h('table.tabela.leads-tabela',
        h('thead', h('tr', ['Nome', 'WhatsApp', 'Cidade', 'Origem', 'Anúncio', 'Etapa', 'Retorno', 'Conta', 'Chegou'].map(function (t) { return h('th', t); }))),
        h('tbody', leads.map(function (l) {
          return h('tr', { onclick: function () { UI.ir('#/lead/' + l.id); }, style: { cursor: 'pointer' } },
            h('td', h('strong', l.nome), l.canal === 'robo' ? ' 🤖' : ''), h('td', l.whatsapp || ''), h('td', [l.cidade, l.uf].filter(Boolean).join('/')),
            h('td', L.rotulo(L.ORIGENS, l.origem)), h('td', l.campanha || ''), h('td', UI.badge(L.rotulo(L.ETAPAS, l.etapa), corEtapa(l.etapa))),
            h('td', l.proximoContato ? U.dataBR(l.proximoContato) : ''), h('td.num', reais(l.conta)), h('td', U.dataBR(String(l.criadoEm || '').slice(0, 10))));
        }))));
    }

    /* ---------- campanhas */
    function campanhas() {
      const camps = S.list('campanhas').sort(function (a, b) { return String(b.inicio || '').localeCompare(String(a.inicio || '')); });
      const leads = S.list('leads'), fe = foneEmpresa();
      const box = h('div');
      box.appendChild(h('div.card', h('h3', 'Campanhas e anúncios'),
        h('p.ajuda-sec', 'Cada anúncio ganha um código (ex.: KIT700). O link abre o WhatsApp da empresa com uma mensagem que traz o código: quando o cliente chama, o lead já chega com a origem. ',
          'Use o link no anúncio "Clique para o WhatsApp" (mensagem de boas-vindas), na bio, nos Stories (figurinha de link) ou no Google. Informe o valor investido para ver o custo por lead e por venda no Relatório.'),
        fe ? null : h('p.anuncio-aviso', '⚠ Informe o WhatsApp da empresa em Configurações › Empresa para gerar os links.'),
        h('div.barra-itens', h('button.btn.primario.btn-nova-campanha', { type: 'button', onclick: function () { editarCampanha(null); } }, '+ Nova campanha'))));
      if (!camps.length) { box.appendChild(h('p.vazio', 'Nenhuma campanha ainda. Crie uma aqui ou pelo gerador de Anúncios (botão "Link do WhatsApp com código").')); return box; }
      box.appendChild(h('div.tabela-wrap', h('table.tabela.campanhas-tabela',
        h('thead', h('tr', ['Código', 'Campanha', 'Canal', 'Período', 'Investido', 'Leads', 'Ganhos', ''].map(function (t) { return h('th', t); }))),
        h('tbody', camps.map(function (c) {
          const cod = L.codigo(c.codigo), ls = leads.filter(function (l) { return l.campanha === cod; });
          const link = fe ? L.linkCampanha(c, fe) : '';
          return h('tr', h('td', h('strong', cod)), h('td', c.nome || ''), h('td', L.rotulo(L.ORIGENS, c.canal)),
            h('td', [U.dataBR(c.inicio), c.fim ? U.dataBR(c.fim) : 'em andamento'].filter(Boolean).join(' a ')),
            h('td.num', reais(c.investido) || '—'), h('td.num', String(ls.length)), h('td.num', String(ls.filter(function (l) { return l.etapa === 'ganho'; }).length)),
            h('td.acoes',
              link ? h('button.btn.pequeno.btn-copiar-link', { type: 'button', title: link, onclick: function () { copiar(link, 'Link do anúncio ' + cod + ' copiado.'); } }, '🔗 Copiar link') : null,
              h('button.btn.pequeno', { type: 'button', onclick: function () { editarCampanha(c); } }, 'Editar'),
              h('button.btn.pequeno.perigo', { type: 'button', 'aria-label': 'Excluir ' + cod, onclick: async function () {
                if (await UI.confirmar('Excluir a campanha ' + cod + '? Os leads continuam com o código.', 'Excluir', true)) { S.remove('campanhas', c.id); render(); }
              } }, '✕')));
        })))));
      return box;
    }
    function editarCampanha(c0) {
      const c = c0 ? U.clone(c0) : L.novaCampanha();
      const prev = h('div.campanha-previa');
      const atualizar = function () {
        const fe = foneEmpresa();
        prev.replaceChildren.apply(prev, [h('small.ajuda', 'Mensagem que o cliente envia: '), h('em', L.mensagemCampanha(c)),
          fe && c.codigo ? h('div', h('small.ajuda', 'Link: '), h('code', L.linkCampanha(c, fe))) : null].filter(Boolean));
      };
      const grade = UI.grade([
        { k: 'codigo', label: 'Código', required: true, placeholder: 'ex.: KIT700', help: 'Letras e números, sem espaço. É o que aparece na mensagem do cliente.' },
        { k: 'nome', label: 'Nome', placeholder: 'ex.: Carrossel kits kWh — novembro' },
        { k: 'canal', label: 'Onde roda', type: 'select', options: L.ORIGENS.map(function (o) { return { v: o.id, t: o.t }; }) },
        { k: 'investido', label: 'Valor investido', type: 'money', help: 'Total gasto no anúncio (para o custo por lead e por venda).' },
        { k: 'inicio', label: 'Início', type: 'date' }, { k: 'fim', label: 'Fim', type: 'date' },
        { k: 'mensagem', label: 'Mensagem do cliente (opcional)', type: 'textarea', rows: 2, cls: 'span2', placeholder: L.mensagemCampanha({ nome: 'Nome da campanha', codigo: '{codigo}' }), help: 'Em branco, vale a mensagem padrão. Use {codigo} para o código.' }
      ], c, function (k) { if (k === 'codigo') c.codigo = L.codigo(c.codigo); atualizar(); }, 2);
      atualizar();
      UI.modal({
        titulo: c0 ? 'Campanha ' + L.codigo(c0.codigo) : 'Nova campanha', largo: true, corpo: h('div', grade, prev),
        acoes: [{ label: 'Cancelar' }, {
          label: 'Salvar', primario: true, onClick: function () {
            c.codigo = L.codigo(c.codigo);
            if (!c.codigo) { UI.toast('Informe o código.', 'erro'); return false; }
            if (S.list('campanhas').some(function (x) { return x.id !== c.id && L.codigo(x.codigo) === c.codigo; })) { UI.toast('Já existe uma campanha com o código ' + c.codigo + '.', 'erro'); return false; }
            S.save('campanhas', c); UI.toast('Campanha ' + c.codigo + ' salva.', 'ok'); render();
          }
        }]
      });
    }

    /* ---------- relatório */
    function relatorio() {
      const per = { p: (function () { try { return localStorage.getItem(PREF + '.periodo') || '3m'; } catch (e) { return '3m'; } })() };
      const box = h('div');
      const corpo = h('div');
      const PERIODOS = [{ v: 'mes', t: 'Este mês' }, { v: '3m', t: 'Últimos 3 meses' }, { v: '12m', t: 'Últimos 12 meses' }, { v: 'ano', t: 'Este ano' }, { v: 'tudo', t: 'Tudo' }];
      box.appendChild(h('div.leads-filtro', UI.grade([{ k: 'p', label: 'Período (pela data de chegada do lead)', type: 'select', options: PERIODOS }], per, function () {
        try { localStorage.setItem(PREF + '.periodo', per.p); } catch (e) { /* indisponível */ }
        pintar();
      }, 3)));
      box.appendChild(corpo);
      function intervalo() {
        const hoje = L.hoje();
        if (per.p === 'mes') return { ini: hoje.slice(0, 8) + '01', fim: hoje };
        if (per.p === 'ano') return { ini: hoje.slice(0, 4) + '-01-01', fim: hoje };
        if (per.p === '3m') return { ini: L.somarDias(hoje, -91), fim: hoje };
        if (per.p === '12m') return { ini: L.somarDias(hoje, -365), fim: hoje };
        return {};
      }
      function pintar() {
        const R = L.relatorio(S.list('leads'), S.list('campanhas'), S.list('propostas'), intervalo()), T = R.total;
        const pct = function (x) { return U.fmt(x * 100, 0) + '%'; };
        const moeda = function (x) { return x > 0 ? U.brl(x) : '—'; };
        const tabela = function (titulo, linhas, comInvest) {
          if (!linhas.length) return null;
          return h('div.card', h('h3', titulo), h('div.tabela-wrap', h('table.tabela.leads-rel',
            h('thead', h('tr', ['', 'Leads', 'Propostas', 'Ganhos', 'Conversão', 'Vendido'].concat(comInvest ? ['Investido', 'Custo por lead', 'Custo por venda', 'Retorno'] : []).map(function (t) { return h('th', t); }))),
            h('tbody', linhas.map(function (r) {
              const tr = h('tr', h('td', h('strong', r.rotulo)), h('td.num', String(r.leads)), h('td.num', String(r.propostas)), h('td.num', String(r.ganhos)),
                h('td.num', r.leads ? pct(r.conversao) : '—'), h('td.num', moeda(r.vendido)));
              if (comInvest) [moeda(r.investido), moeda(r.custoLead), moeda(r.custoVenda), r.investido ? U.fmt(r.retorno, 1) + '×' : '—'].forEach(function (v) { tr.appendChild(h('td.num', v)); });
              return tr;
            })))));
        };
        const maxF = Math.max(1, Math.max.apply(null, R.funil.map(function (f) { return f.n; })));
        corpo.replaceChildren.apply(corpo, [
          h('div.dash-tiles.leads-tiles',
            tileRel('Leads', String(T.leads)), tileRel('Propostas', String(T.propostas)), tileRel('Ganhos', String(T.ganhos), T.leads ? pct(T.conversao) + ' dos leads' : ''),
            tileRel('Vendido', moeda(T.vendido)), tileRel('Investido', moeda(T.investido), T.custoLead ? moeda(T.custoLead) + ' por lead' : ''),
            tileRel('Tempo até fechar', R.diasAteFechar != null ? U.fmt(R.diasAteFechar, 0) + ' dias' : '—', 'em média')),
          h('div.card', h('h3', 'Funil (situação atual dos leads do período)'), h('ul.leads-funil', R.funil.map(function (f) {
            return h('li', h('span', f.t), h('b', { style: { width: (f.n / maxF * 100).toFixed(1) + '%' } }), h('strong', String(f.n)));
          }))),
          tabela('Por origem', R.porOrigem, true),
          tabela('Por anúncio (código)', R.porCampanha, true),
          R.motivos.length ? h('div.card', h('h3', 'Por que não fecharam'), h('ul.leads-motivos', R.motivos.map(function (m) { return h('li', h('span', m.motivo), h('strong', String(m.n))); }))) : null,
          T.leads ? null : h('p.vazio', 'Sem leads no período.')].filter(Boolean));
      }
      pintar();
      return box;
    }
    function tileRel(rot, valor, sub) { return h('div.card.dash-tile', h('span.dash-tile-rot', rot), h('strong.dash-tile-valor', valor), sub ? h('small.dash-tile-sub', sub) : null); }

    render();
  });

  function corEtapa(e) { return { novo: 'azul', contato: 'ambar', visita: 'ambar', proposta: 'azul', ganho: 'ok', perdido: 'erro' }[e] || 'cinza'; }
  function copiar(txt, msg) {
    const ok = function () { App.UI.toast(msg || 'Copiado.', 'ok'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, function () { App.UI.toast(txt, 'info', 9000); });
    else App.UI.toast(txt, 'info', 9000);
  }
  App.copiarTexto = copiar;

  /* ------------------------------------------------------------ ficha do lead */

  App.UI.rota('/lead/:id', function (cont, params) {
    const UI = App.UI, S = App.Store, L = App.Leads;
    const lead = S.get('leads', params.id);
    if (!lead) { UI.toast('Lead não encontrado.', 'erro'); UI.ir('#/leads'); return; }
    const l = L.novo(U.clone(lead));
    let tSalvar = null;
    const status = h('small.lead-salvo');
    function salvar(imediato) {
      clearTimeout(tSalvar);
      const f = function () { l.fone = L.fone(l.whatsapp); S.save('leads', l); status.textContent = '✓ Salvo'; };
      if (imediato) f(); else { status.textContent = 'Salvando…'; tSalvar = setTimeout(f, 500); }
    }
    const topo = h('div');
    const corpo = h('div.lead-ficha');
    cont.appendChild(topo); cont.appendChild(corpo);

    function desenharTopo() {
      const prop = l.propostaId ? S.get('propostas', l.propostaId) : null;
      topo.replaceChildren(UI.cabecalho(l.nome || 'Lead', [L.rotulo(L.ETAPAS, l.etapa), l.canal === 'robo' ? '🤖 chegou pelo robô do WhatsApp' : (l.canal === 'planilha' ? 'importado da planilha' : ''),
        'desde ' + U.dataBR(String(l.criadoEm || '').slice(0, 10))].filter(Boolean).join(' · '), [
        h('a.btn', { href: '#/leads' }, '← Leads'),
        L.fone(l.whatsapp) ? h('button.btn.btn-lead-zap', { type: 'button', onclick: function () {
          abrirWhatsApp(l, function (txt, mod) { L.registrar(l, 'whatsapp', mod + ' enviado pelo WhatsApp', quem().nome); if (l.etapa === 'novo') L.mudarEtapa(l, 'contato', { por: quem().nome }); salvar(true); desenhar(); });
        } }, '📲 WhatsApp') : null,
        h('button.btn.primario.btn-gerar-proposta', { type: 'button', onclick: function () { salvar(true); gerarProposta(l); } }, prop ? '📄 Abrir a proposta ' + (prop.numero || '') : '➕ Gerar proposta'),
        h('button.btn.perigo', { type: 'button', onclick: async function () {
          if (await UI.confirmar('Excluir o lead ' + l.nome + '? O histórico se perde.', 'Excluir', true)) { S.remove('leads', l.id); UI.toast('Lead excluído.'); UI.ir('#/leads'); }
        } }, 'Excluir')]), status);
    }

    let etapaAntes = l.etapa;
    function desenhar() {
      etapaAntes = l.etapa;
      desenharTopo();
      const resp = (function () {
        const eq = App.Nuvem && App.Nuvem.equipeLocal ? App.Nuvem.equipeLocal().filter(function (m) { return m.ativo !== false && m.perfil !== 'tecnico'; }) : [];
        const q = quem();
        const ops = [{ v: '', t: '— ninguém —' }];
        if (q.nome && !eq.some(function (m) { return m.email === q.email; })) ops.push({ v: q.email || q.nome, t: q.nome + ' (você)' });
        eq.forEach(function (m) { ops.push({ v: m.email, t: m.nome || m.email }); });
        if (l.responsavel && !ops.some(function (o) { return o.v === (l.responsavel.email || l.responsavel.nome); })) ops.push({ v: l.responsavel.email || l.responsavel.nome, t: l.responsavel.nome });
        return { ops: ops, eq: eq };
      })();
      const estResp = { r: l.responsavel ? (l.responsavel.email || l.responsavel.nome) : '' };
      const camps = S.list('campanhas');
      const cards = [];
      // o robô passou para um atendente
      if (l.robo && l.robo.precisaHumano) {
        cards.push(h('div.card.lead-alerta', h('strong', '🤖 O robô passou esta conversa para um atendente'), l.robo.motivo ? h('p', l.robo.motivo) : null,
          h('button.btn.primario', { type: 'button', onclick: function () {
            const q = quem();
            l.robo.precisaHumano = false; l.robo.atendidoPor = 'humano';
            l.responsavel = { nome: q.nome, email: q.email };
            L.registrar(l, 'robo', 'Atendimento assumido por ' + (q.nome || 'atendente'), q.nome);
            salvar(true); desenhar();
          } }, '🙋 Assumir o atendimento')));
      }
      cards.push(h('div.card', h('h3', 'Contato'), UI.grade([
        { k: 'nome', label: 'Nome', required: true }, { k: 'whatsapp', label: 'WhatsApp', type: 'tel', placeholder: '(67) 99999-0000' },
        { k: 'email', label: 'E-mail', type: 'email' }, { k: 'cidade', label: 'Cidade' }, { k: 'uf', label: 'UF' }
      ], l, function (k) { if (k === 'nome') desenharTopo(); salvar(); }, 2)));
      const andamento = UI.grade([
        { k: 'etapa', label: 'Etapa', type: 'select', options: L.ETAPAS.map(function (e) { return { v: e.id, t: e.t }; }) },
        { k: 'proximoContato', label: 'Próximo contato', type: 'date', help: 'Aparece em "Para acompanhar hoje" no Dashboard.' },
        { k: 'visitaEm', label: 'Visita técnica', type: 'datetime-local' },
        l.etapa === 'perdido' ? { k: 'motivoPerda', label: 'Motivo da perda', type: 'select', options: L.MOTIVOS_PERDA } : null
      ], l, function (k, v) {
        if (k === 'etapa') {
          // a etapa muda pelo fluxo (histórico e, se perdido, o motivo): volta para a atual e move
          l.etapa = etapaAntes;
          moverEtapa(l, v, desenhar);
          return;
        }
        if (k === 'visitaEm' && v && L.etapaIndice(l.etapa) < L.etapaIndice('visita')) { L.mudarEtapa(l, 'visita', { por: quem().nome, nota: 'visita marcada' }); salvar(true); desenhar(); return; }
        salvar();
      }, 2);
      andamento.appendChild(UI.campo({ k: 'r', label: 'Responsável', type: 'select', options: resp.ops }, estResp, function () {
        const o = resp.ops.find(function (x) { return x.v === estResp.r; });
        l.responsavel = estResp.r && o ? { email: estResp.r.indexOf('@') > 0 ? estResp.r : '', nome: o.t.replace(/ \(você\)$/, '') } : null;
        salvar();
      }));
      cards.push(h('div.card', h('h3', 'Andamento'), andamento));
      cards.push(h('div.card', h('h3', 'Interesse e conta de luz'), UI.grade([
        { k: 'conta', label: 'Conta de luz (média)', type: 'money' }, { k: 'consumo', label: 'Consumo (se souber)', type: 'number', suffix: 'kWh/mês' },
        { k: 'ligacao', label: 'Ligação', type: 'select', options: [{ v: '', t: '—' }, { v: 'mono', t: 'Monofásica' }, { v: 'bi', t: 'Bifásica' }, { v: 'tri', t: 'Trifásica' }] },
        { k: 'telhado', label: 'Telhado', type: 'select', options: [{ v: '', t: '—' }].concat(L.TELHADOS.map(function (o) { return { v: o.id, t: o.t }; })) },
        { k: 'interesse', label: 'Interesse', type: 'select', options: [{ v: '', t: '—' }].concat(L.INTERESSES.map(function (o) { return { v: o.id, t: o.t }; })) },
        { k: 'obs', label: 'Observações', type: 'textarea', rows: 3, cls: 'span2' }
      ], l, function () { salvar(); }, 2)));
      const gOrig = UI.grade([
        { k: 'origem', label: 'De onde veio', type: 'select', options: [{ v: '', t: '—' }].concat(L.ORIGENS.map(function (o) { return { v: o.id, t: o.t }; })) },
        { k: 'campanha', label: 'Código do anúncio', placeholder: 'ex.: KIT700' }
      ], l, function (k) { if (k === 'campanha') l.campanha = L.codigo(l.campanha); salvar(); }, 2);
      const inC = gOrig.querySelector('[data-k="campanha"]');
      if (inC) inC.setAttribute('list', 'lista-campanhas-ficha');
      cards.push(h('div.card', h('h3', 'Origem'), gOrig, h('datalist#lista-campanhas-ficha', camps.map(function (c) { return h('option', { value: L.codigo(c.codigo) }, c.nome || ''); })),
        h('small.ajuda', 'Chegou por: ' + (L.CANAIS[l.canal] || l.canal || 'cadastro na tela') + '.')));
      // estimativa
      const e = l.estimativa;
      cards.push(h('div.card.lead-estimativa', h('h3', 'Estimativa pela conta'),
        e ? h('ul.lead-est', h('li', h('span', 'Consumo'), h('strong', U.fmt(e.consumo || 0, 0) + ' kWh/mês')), h('li', h('span', 'Sistema'), h('strong', U.fmtSmart(e.kwp || 0, 2) + ' kWp' + (e.modulos ? ' · ' + e.modulos + ' módulos' : ''))),
          h('li', h('span', 'Geração'), h('strong', U.fmt(e.geracao || 0, 0) + ' kWh/mês')), e.economia ? h('li', h('span', 'Economia'), h('strong', U.brl(e.economia) + '/mês')) : null,
          e.preco ? h('li', h('span', 'Preço (' + (e.kit || 'kit') + ')'), h('strong', U.brl(e.preco))) : null) : h('p.ajuda-sec', 'Informe a conta de luz (ou o consumo) e a cidade e calcule: potência, módulos, geração, economia e o preço do kit que cobre o consumo.'),
        e && e.em ? h('small.ajuda', 'Calculada em ' + U.dataBR(e.em) + (l.canal === 'robo' && e.porRobo ? ' pelo robô' : '') + '. Pré-orçamento, sujeito à visita técnica.') : null,
        h('div.barra-itens', h('button.btn.btn-estimar', { type: 'button', onclick: function () {
          const r = L.estimar(l, App.Calc.contexto(), S.list('kits'));
          if (!r) { UI.toast('Informe a conta de luz ou o consumo.', 'erro'); return; }
          l.estimativa = r; L.registrar(l, 'nota', 'Estimativa: ' + U.fmtSmart(r.kwp, 2) + ' kWp' + (r.preco ? ', ' + U.brl(r.preco) : ''), quem().nome);
          salvar(true); desenhar();
        } }, e ? '↻ Recalcular' : '⚡ Calcular pela conta'))));
      if (l.robo) {
        cards.push(h('div.card', h('h3', '🤖 Robô do WhatsApp'), h('ul.lead-est',
          l.robo.resumo ? h('li', h('span', 'Resumo da conversa'), h('strong', l.robo.resumo)) : null,
          h('li', h('span', 'Atendimento'), h('strong', l.robo.atendidoPor === 'humano' ? 'com um atendente' : 'pelo robô')),
          l.robo.consentimento ? h('li', h('span', 'Aceite dos dados (LGPD)'), h('strong', dataHora(l.robo.consentimento))) : null)));
      }
      // histórico
      const nota = { texto: '', tipo: 'nota' };
      const hist = (l.historico || []).slice().reverse();
      cards.push(h('div.card.lead-historico', h('h3', 'Histórico'),
        UI.grade([{ k: 'tipo', label: 'Tipo', type: 'select', options: [{ v: 'nota', t: '📝 Anotação' }, { v: 'ligacao', t: '📞 Ligação' }, { v: 'whatsapp', t: '📲 WhatsApp' }, { v: 'visita', t: '🏠 Visita' }] },
          { k: 'texto', label: 'O que aconteceu', type: 'textarea', rows: 2, cls: 'span2' }], nota, null, 3),
        h('div.barra-itens', h('button.btn.btn-anotar', { type: 'button', onclick: function () {
          if (!String(nota.texto).trim()) { UI.toast('Escreva a anotação.', 'erro'); return; }
          L.registrar(l, nota.tipo, nota.texto, quem().nome); salvar(true); desenhar();
        } }, 'Anotar')),
        hist.length ? h('ul.lead-hist', hist.map(function (x) {
          return h('li', h('span.lead-hist-ic', L.TIPOS_HIST[x.tipo] || '•'), h('div', h('p', x.texto), h('small', dataHora(x.em) + (x.por ? ' · ' + x.por : ''))));
        })) : h('p.vazio', 'Sem histórico.')));
      corpo.replaceChildren.apply(corpo, cards);
    }
    desenhar();
  });
})(window.App);
