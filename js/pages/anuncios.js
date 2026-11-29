/*
 * Marketing › Anúncios de kits: escolha o modelo, o formato e os kits (do cadastro ou digitados), confira os preços sugeridos
 * pela fórmula da proposta e baixe a arte (PNG) e o texto do anúncio. A configuração fica gravada (a próxima vez abre igual).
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

    cont.appendChild(UI.cabecalho('Anúncios de kits', 'Escolha o modelo e os kits, confira os preços e baixe a arte e o texto para o Instagram, o Facebook e o WhatsApp.'));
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
      h('small.ajuda', 'A arte segue o padrão da empresa (azul e dourado, com o logotipo de Configurações › Empresa). No Gerenciador de Anúncios, use a imagem e cole o texto abaixo em "Texto principal".')));
    lado.appendChild(h('div.card', h('h3', 'Texto do anúncio'), texto, h('div.barra-itens', btnCopiar),
      h('small.ajuda', 'O texto acompanha os dados da arte; ajuste à vontade antes de copiar.')));

    let rec = null, tDes = null, tSalvar = null, versao = 0;
    async function desenharArte() {
      const v = ++versao;
      if (!rec) { aviso.textContent = 'Preparando a arte…'; rec = await A.recursos(st, ctx.empresa); }
      if (v !== versao) return;
      A.desenhar(cv, st, rec);
      texto.value = A.texto(st);
      const ks = A.kitsDoAnuncio(st), falta = [];
      if (!ks.length) falta.push('escolha um kit do cadastro ou digite os dados');
      if (st.modelo === 'tabela' && ks.length < 2) falta.push('a tabela pede 2 ou 3 kits');
      if (st.modelo !== 'hibrido' && ks.some(function (k) { return !(U.num(k.preco) > 0); })) falta.push('informe o preço à vista');
      aviso.textContent = falta.length ? '⚠ ' + falta.join('; ') + '.' : '';
    }
    function mudou(remontar) {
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
    function ajustarKits() {
      const min = st.modelo === 'tabela' ? 2 : 1;
      while (st.kits.length < min) st.kits.push(A.novoKit());
    }
    function linhaKit(k, i) {
      const multi = st.modelo === 'tabela';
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
      ajustarKits();
      form.appendChild(h('div.card', h('h3', 'Modelo e formato'), UI.grade([
        { k: 'modelo', label: 'Modelo', type: 'select', options: A.MODELOS },
        { k: 'formato', label: 'Formato', type: 'select', options: A.FORMATOS.map(function (f) { return { v: f.v, t: f.t }; }) }
      ], st, function (k) { mudou(k === 'modelo'); }, 2)));
      const usados = st.modelo === 'tabela' ? st.kits.slice(0, 3) : st.kits.slice(0, 1);
      form.appendChild(h('div.card', h('h3', st.modelo === 'tabela' ? 'Kits da tabela (2 ou 3)' : 'Kit'),
        kitsCad.length ? null : h('p.ajuda-sec', 'Cadastre os kits em Cadastros › Kits fotovoltaicos para preencher tudo sozinho (potência, geração, conta e preço). Ou digite os dados abaixo.'),
        usados.map(linhaKit),
        st.modelo === 'tabela' && st.kits.length < 3 ? h('button.btn.pequeno', { type: 'button', onclick: function () { st.kits.push(A.novoKit()); mudou(true); } }, '+ Adicionar o 3º kit') : null));
      const auto = A.textos(Object.assign({}, st, { tag: '', titulo: '', subtitulo: '', inclusos: '', chamada: '', nota: '' }));
      form.appendChild(h('div.card', h('h3', 'Textos da arte'), h('p.ajuda-sec', 'Em branco, vale o texto automático (o que aparece apagado no campo). No título, o trecho *entre asteriscos* sai em dourado.'),
        UI.grade([
          { k: 'tag', label: 'Etiqueta', placeholder: auto.tag },
          { k: 'chamada', label: 'Botão (chamada)', placeholder: auto.chamada },
          { k: 'titulo', label: 'Título', placeholder: auto.titulo, cls: 'span2' },
          { k: 'subtitulo', label: 'Subtítulo', placeholder: auto.subtitulo, cls: 'span2' },
          { k: 'inclusos', label: st.modelo === 'tabela' ? 'Faixa (o que está incluso)' : 'Itens inclusos (um por linha)', type: 'textarea', rows: 3, placeholder: auto.inclusos.join('\n'), cls: 'span2' },
          { k: 'whatsapp', label: 'WhatsApp no rodapé', placeholder: '(67) 99999-0000' },
          { k: 'validade', label: 'Condição válida até', type: 'date' },
          { k: 'nota', label: 'Observação (rodapé)', type: 'textarea', rows: 2, placeholder: auto.nota, cls: 'span2' }
        ], st, function () { mudou(false); }, 2)));
      // foto opcional (obra real ou equipamento)
      const arq = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Foto para a arte' });
      arq.addEventListener('change', async function () {
        const f = arq.files && arq.files[0];
        if (!f) return;
        try {
          const ft = await App.Fotos.preparar(f, 1600, 900000);
          st.fotoId = await App.Fotos.salvar(ft);
          rec = null; mudou(true);
        } catch (e) { UI.toast('Não foi possível usar a foto: ' + e.message, 'erro'); }
      });
      form.appendChild(h('div.card', h('h3', 'Foto (opcional)'),
        h('p.ajuda-sec', st.modelo === 'tabela' ? 'A tabela não usa foto.' : 'Foto de uma obra sua ou dos equipamentos que você instala (com autorização do cliente) — converte mais que a ilustração. Sem foto, entra a ilustração.'),
        st.modelo === 'tabela' ? null : h('div.barra-itens', arq, st.fotoId ? h('button.btn.pequeno.perigo', { type: 'button', onclick: function () { st.fotoId = ''; rec = null; mudou(true); } }, 'Tirar a foto') : null)));
    }
    montar();
    desenharArte();
  });
})(window.App);
