/*
 * Marketing › Anúncios: escolha o modelo e o formato, a foto (de um projeto realizado ou enviada), os kits (do cadastro ou
 * digitados) e os textos; a arte sai no padrão das artes da empresa e o texto do anúncio vem junto. Baixar, compartilhar e copiar.
 * A configuração fica gravada (a próxima vez abre igual).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, h = U.h;

  App.UI.rota('/anuncios', function (cont) {
    const UI = App.UI, S = App.Store, A = App.Anuncios;
    const ctx = App.Calc.contexto();
    const st = A.estado(S.configBruta().anuncios, ctx.empresa);
    const kitsCad = S.list('kits').filter(function (k) { return k.ativo !== false; })
      .sort(function (a, b) { return (App.Kit.potencia(a, ctx.equipamentos) || 0) - (App.Kit.potencia(b, ctx.equipamentos) || 0); });
    const projetos = S.list('projetos').filter(function (p) { return (p.foto1 && p.foto1.dataURL) || (p.foto2 && p.foto2.dataURL); });

    cont.appendChild(UI.cabecalho('Anúncios', 'Arte e texto para o Instagram, o Facebook e o WhatsApp, no padrão da empresa: escolha o modelo, a foto e os dados, confira e baixe.'));
    const form = h('div.anuncios-form'), lado = h('div.anuncios-lado');
    cont.appendChild(h('div.anuncios', form, lado));

    // ---------- prévia, download e texto
    const cv = h('canvas.anuncio-canvas', { role: 'img', 'aria-label': 'Prévia da arte do anúncio' });
    const aviso = h('p.anuncio-aviso');
    const texto = h('textarea.anuncio-texto', { rows: 14, 'aria-label': 'Texto do anúncio' });
    const btnBaixar = h('button.btn.primario.btn-anuncio-baixar', { type: 'button', onclick: baixar }, '⬇ Baixar a arte (PNG)');
    const btnComp = h('button.btn.btn-anuncio-compartilhar', { type: 'button', onclick: compartilhar, hidden: !(navigator.canShare && typeof File !== 'undefined') }, '📲 Compartilhar');
    const btnCopiar = h('button.btn.btn-anuncio-copiar', {
      type: 'button', onclick: function () {
        const ok = function () { UI.toast('Texto do anúncio copiado.', 'ok'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto.value).then(ok, function () { texto.select(); document.execCommand('copy'); ok(); });
        else { texto.select(); document.execCommand('copy'); ok(); }
      }
    }, '📋 Copiar o texto');
    lado.appendChild(h('div.card.anuncio-previa', h('h3', 'Arte'), h('div.anuncio-quadro', cv), aviso, h('div.barra-itens', btnBaixar, btnComp),
      h('small.ajuda', 'Com a foto de uma obra sua, a arte fica como as que você aprovou. No Gerenciador de Anúncios, use a imagem e cole o texto abaixo em "Texto principal".')));
    lado.appendChild(h('div.card', h('h3', 'Texto do anúncio'), texto, h('div.barra-itens', btnCopiar),
      h('small.ajuda', 'O texto acompanha os dados da arte; ajuste à vontade antes de copiar.')));

    let rec = null, tDes = null, tSalvar = null, versao = 0;
    async function desenharArte() {
      const v = ++versao;
      if (!rec) { aviso.textContent = 'Preparando a arte…'; rec = await A.recursos(st, ctx.empresa, projetos); }
      if (v !== versao) return;
      A.desenhar(cv, st, rec);
      texto.value = A.texto(st);
      const m = A.modelo(st.modelo), ks = A.kitsDoAnuncio(st), falta = [];
      if (m.kits && !ks.length) falta.push('escolha um kit do cadastro ou digite os dados');
      if (st.modelo === 'tabela' && ks.length < 2) falta.push('a tabela pede 2 ou 3 kits');
      if ((st.modelo === 'destaque' || st.modelo === 'tabela') && ks.some(function (k) { return !(U.num(k.preco) > 0); })) falta.push('informe o preço à vista');
      if (st.modelo === 'obra' && !(U.num(st.economia) > 0)) falta.push('informe a economia por mês da obra');
      if (m.tpl === 'painel' && !rec.foto) falta.push('sem foto: entrou a ilustração — escolha um projeto realizado ou envie uma foto');
      aviso.textContent = falta.length ? '⚠ ' + falta.join('; ') + '.' : '';
    }
    function mudou(remontar, novaFoto) {
      if (novaFoto) rec = null;
      clearTimeout(tDes); tDes = setTimeout(desenharArte, 120);
      clearTimeout(tSalvar); tSalvar = setTimeout(function () { S.salvarConfig('anuncios', U.clone(st)); }, 600);
      if (remontar) montar();
    }
    async function baixar() {
      try { await desenharArte(); U.download(await A.png(cv), A.nomeArquivo(st)); UI.toast('Arte baixada: ' + A.nomeArquivo(st), 'ok'); } catch (e) { UI.toast(e.message, 'erro'); }
    }
    async function compartilhar() {
      try {
        await desenharArte();
        const f = new File([await A.png(cv)], A.nomeArquivo(st), { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: texto.value });
        else { U.download(f, f.name); UI.toast('Este aparelho não compartilha imagens direto: a arte foi baixada.', 'info'); }
      } catch (e) { if (e && e.name !== 'AbortError') UI.toast(e.message, 'erro'); }
    }

    // ---------- formulário
    function linhaKit(k, i, multi) {
      const doCad = k.kitId ? kitsCad.find(function (x) { return x.id === k.kitId; }) : null;
      const sel = UI.campo({
        k: 'kitId', label: multi ? 'Kit ' + (i + 1) + ' — do cadastro' : 'Kit do cadastro', type: 'select', cls: 'span2',
        options: [{ v: '', t: kitsCad.length ? '— digitar os dados —' : '— nenhum kit cadastrado: digite os dados —' }].concat(kitsCad.map(function (x) {
          const p = App.Kit.potencia(x, ctx.equipamentos);
          return { v: x.id, t: (x.nome || App.Kit.nomeSugerido(x, ctx.equipamentos)) + (p ? ' · ' + U.fmtSmart(p, 2) + ' kWp' : '') };
        }))
      }, k, function () {
        const x = kitsCad.find(function (y) { return y.id === k.kitId; });
        if (x) Object.assign(k, A.dadosDoKit(x, ctx));
        mudou(true);
      });
      const grade = UI.grade([
        { k: 'nome', label: 'Nome no anúncio', placeholder: 'Kit 4,96 kWp' },
        { k: 'kwp', label: 'Potência', suffix: 'kWp', placeholder: '4,96' },
        { k: 'modulos', label: 'Módulos', placeholder: '8 módulos de 620 W' },
        { k: 'inversor', label: 'Inversor', placeholder: 'Inversor de 5 kW' },
        { k: 'geracao', label: 'Geração média', type: 'number', suffix: 'kWh/mês' },
        { k: 'conta', label: 'Conta de luz de até', type: 'money' },
        { k: 'preco', label: 'Preço à vista' + (st.modelo === 'hibrido' ? ' (opcional: "a partir de")' : ''), type: 'money',
          help: doCad ? 'Sugerido pela fórmula da proposta (kit + instalação + margem): ajuste se quiser.' : '' }
      ].concat(multi ? [{ k: 'destaque', label: 'Destacar como "Mais escolhido"', type: 'checkbox' }] : []), k, function () { mudou(false); }, 2);
      const acoes = h('div.barra-itens',
        doCad ? h('button.btn.pequeno', { type: 'button', onclick: function () { Object.assign(k, A.dadosDoKit(doCad, ctx)); mudou(true); } }, '↻ Recalcular pelo kit') : null,
        multi && st.kits.length > 2 ? h('button.btn.pequeno.perigo', { type: 'button', onclick: function () { st.kits.splice(i, 1); mudou(true); } }, 'Remover') : null);
      return h('div.anuncio-kit', h('div.grade', sel), grade, acoes);
    }
    function montar() {
      form.replaceChildren();
      const m = A.modelo(st.modelo);
      while (m.kits > 1 && st.kits.length < 2) st.kits.push(A.novoKit());
      form.appendChild(h('div.card', h('h3', 'Modelo e formato'), UI.grade([
        { k: 'modelo', label: 'Modelo', type: 'select', options: A.MODELOS.map(function (x) { return { v: x.v, t: x.t }; }) },
        { k: 'formato', label: 'Formato', type: 'select', options: A.FORMATOS.map(function (f) { return { v: f.v, t: f.t }; }) }
      ], st, function (k) { mudou(k === 'modelo'); }, 2)));

      // foto: de um projeto realizado (o modelo "obra entregue" também puxa a cidade, a potência e a economia) ou enviada
      {
        const arq = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Foto para a arte' });
        arq.addEventListener('change', async function () {
          const f = arq.files && arq.files[0];
          if (!f) return;
          try { const ft = await App.Fotos.preparar(f, 1800, 1100000); st.fotoId = await App.Fotos.salvar(ft); mudou(true, true); }
          catch (e) { UI.toast('Não foi possível usar a foto: ' + e.message, 'erro'); }
        });
        const selProj = UI.campo({
          k: 'projetoId', label: 'Foto de um projeto realizado', type: 'select', cls: 'span2',
          options: [{ v: '', t: projetos.length ? '— sem projeto —' : '— nenhum projeto com foto (Cadastros › Projetos realizados) —' }].concat(projetos.map(function (p) {
            return { v: p.id, t: [p.titulo, p.cidade, U.num(p.potenciaKwp) > 0 ? U.fmtSmart(U.num(p.potenciaKwp), 2) + ' kWp' : ''].filter(Boolean).join(' · ') };
          }))
        }, st, function () {
          const pj = projetos.find(function (p) { return p.id === st.projetoId; });
          if (pj && st.modelo === 'obra') Object.assign(st, A.dadosDoProjeto(pj));
          mudou(true, true);
        });
        const pj = projetos.find(function (p) { return p.id === st.projetoId; });
        form.appendChild(h('div.card', h('h3', 'Foto'),
          h('p.ajuda-sec', m.tpl === 'painel' ? 'A foto grande é o que faz a arte: use uma obra sua (Projetos realizados) ou envie uma foto. Sem foto, entra uma ilustração.'
            : 'Neste modelo a foto entra de fundo, bem suave (opcional).'),
          h('div.grade', selProj, pj && pj.foto1 && pj.foto2 ? UI.campo({ k: 'fotoN', label: 'Qual foto do projeto', type: 'select', options: [{ v: 1, t: 'Foto 1' }, { v: 2, t: 'Foto 2' }] }, st, function () { st.fotoN = Number(st.fotoN) || 1; mudou(false, true); }) : null),
          h('div.barra-itens', h('span.ajuda', 'Ou envie uma foto: '), arq,
            st.fotoId ? h('button.btn.pequeno.perigo', { type: 'button', onclick: function () { st.fotoId = ''; mudou(true, true); } }, 'Tirar a foto enviada') : null),
          st.fotoId ? h('small.ajuda', 'A foto enviada tem prioridade sobre a do projeto.') : null));
      }

      // dados do modelo
      if (st.modelo === 'obra') {
        form.appendChild(h('div.card', h('h3', 'Dados da obra'), UI.grade([
          { k: 'cidade', label: 'Cidade', placeholder: ctx.empresa.cidade || 'Corumbá' },
          { k: 'kwpObra', label: 'Potência', suffix: 'kWp', placeholder: '4,96' },
          { k: 'economia', label: 'Economia por mês', type: 'money', help: 'Da conta do cliente (antes × depois). Com o projeto escolhido, vem de lá.' }
        ], st, function () { mudou(false); }, 3)));
      } else if (st.modelo === 'financiamento') {
        form.appendChild(h('div.card', h('h3', 'Exemplo da conta'), UI.grade([
          { k: 'conta', label: 'Conta de luz de hoje (exemplo)', type: 'money', help: 'Aparece no cartão "Hoje: conta de luz de R$ …/mês".' }
        ], st, function () { mudou(false); }, 2)));
      } else if (st.modelo === 'comercio' || st.modelo === 'fazenda') {
        form.appendChild(h('div.card', h('h3', 'Dados'), UI.grade([{ k: 'cidade', label: 'Cidade (no texto)', placeholder: ctx.empresa.cidade || 'Corumbá' }], st, function () { mudou(false); }, 2)));
      }
      if (m.kits) {
        const usados = st.kits.slice(0, m.kits), multi = m.kits > 1;
        form.appendChild(h('div.card', h('h3', multi ? 'Kits da tabela (2 ou 3)' : 'Kit'),
          kitsCad.length ? null : h('p.ajuda-sec', 'Cadastre os kits em Cadastros › Kits fotovoltaicos para preencher tudo sozinho (potência, geração, conta e preço). Ou digite os dados abaixo.'),
          usados.map(function (k, i) { return linhaKit(k, i, multi); }),
          multi && st.kits.length < 3 ? h('button.btn.pequeno', { type: 'button', onclick: function () { st.kits.push(A.novoKit()); mudou(true); } }, '+ Adicionar o 3º kit') : null));
      }
      // textos (em branco = os do modelo)
      const vazio = A.textos(Object.assign({}, st, { titulo: '', subtitulo: '', destaque: '', itens: '', chamada: '', nota: '' }));
      const defs = [{ k: 'titulo', label: 'Título', placeholder: vazio.titulo, cls: 'span2' }];
      if (m.tpl === 'comparativo') defs.push({ k: 'subtitulo', label: 'Subtítulo', placeholder: vazio.subtitulo, cls: 'span2' });
      if (m.tpl === 'painel') defs.push({ k: 'destaque', label: 'Quadro de destaque (dourado)', placeholder: vazio.destaque, cls: 'span2' });
      if (m.tpl !== 'comparativo') defs.push({ k: 'itens', label: m.tpl === 'tabela' ? 'Faixa (o que está incluso)' : 'Itens com ✓ (um por linha)', type: 'textarea', rows: 3, placeholder: vazio.itens.join('\n'), cls: 'span2' });
      defs.push({ k: 'chamada', label: 'Botão (chamada)', placeholder: vazio.chamada }, { k: 'whatsapp', label: 'WhatsApp no rodapé', placeholder: '(67) 99999-0000' },
        { k: 'validade', label: 'Condição válida até', type: 'date' }, { k: 'nota', label: 'Observação (rodapé)', type: 'textarea', rows: 2, placeholder: vazio.nota, cls: 'span2' });
      form.appendChild(h('div.card', h('h3', 'Textos da arte'), h('p.ajuda-sec', 'Em branco, vale o texto do modelo (o que aparece apagado no campo). No título, o trecho *entre asteriscos* sai em destaque.'),
        UI.grade(defs, st, function () { mudou(false); }, 2)));
    }
    montar();
    desenharArte();
  });
})(window.App);
