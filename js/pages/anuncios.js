/*
 * Marketing › Anúncios: escolha o modelo e o formato, a foto (de um projeto realizado ou enviada), os kits (do cadastro ou
 * digitados) e os textos; a arte sai no padrão das artes da empresa e o texto do anúncio vem junto. Baixar, compartilhar e copiar.
 * Nos modelos de carrossel, cada kit vira uma arte: a prévia navega entre elas e o download sai num .zip com todas.
 * A configuração fica gravada (a próxima vez abre igual).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, h = U.h;
  const PADROES_FRASE = 'O próximo passo para a sua energia.';

  App.UI.rota('/anuncios', function (cont) {
    const UI = App.UI, S = App.Store, A = App.Anuncios;
    const ctx = App.Calc.contexto();
    const st = A.estado(S.configBruta().anuncios, ctx.empresa);
    const kitsCad = S.list('kits').filter(function (k) { return k.ativo !== false; })
      .sort(function (a, b) { return (App.Kit.potencia(a, ctx.equipamentos) || 0) - (App.Kit.potencia(b, ctx.equipamentos) || 0); });
    const projetos = S.list('projetos').filter(function (p) { return (p.foto1 && p.foto1.dataURL) || (p.foto2 && p.foto2.dataURL); });
    // conta de luz que cada kit atende: geração × tarifa (preenchida sozinha enquanto não for digitada)
    const tarifaRef = A.tarifaReferencia(ctx, st.cidade, st.uf);
    st.kits.forEach(function (k) { if (!k.contaManual && !(U.num(k.conta) > 0) && U.num(k.geracao) > 0) k.conta = A.contaPelaGeracao(k.geracao, tarifaRef); });

    cont.appendChild(UI.cabecalho('Anúncios', 'Arte e texto para o Instagram, o Facebook e o WhatsApp, no padrão da empresa: escolha o modelo, a foto e os dados, confira e baixe.'));
    const form = h('div.anuncios-form'), lado = h('div.anuncios-lado');
    cont.appendChild(h('div.anuncios', form, lado));

    // ---------- prévia, download e texto
    const cv = h('canvas.anuncio-canvas', { role: 'img', 'aria-label': 'Prévia da arte do anúncio' });
    const aviso = h('p.anuncio-aviso'), navSlides = h('div.anuncio-slides', { role: 'group', 'aria-label': 'Artes do carrossel' });
    const texto = h('textarea.anuncio-texto', { rows: 14, 'aria-label': 'Texto do anúncio' });
    // compartilhar direto (WhatsApp, Gmail, Instagram…) pelo menu do aparelho: as artes ficam prontas antes do toque, porque o
    // navegador só abre o compartilhamento logo depois do toque; até 10 arquivos por vez (limite do navegador)
    const PODE_COMPARTILHAR = !!(navigator.share && navigator.canShare && typeof File !== 'undefined'), LOTE = 10;
    const btnComp = h('button.btn.primario.btn-anuncio-compartilhar', { type: 'button', onclick: compartilhar, hidden: !PODE_COMPARTILHAR }, '📲 Compartilhar');
    const btnBaixar = h('button.btn.btn-anuncio-baixar', { type: 'button', onclick: function () { baixar(false); } }, '⬇ Baixar a arte (PNG)');
    const btnBaixarUma = h('button.btn.btn-anuncio-baixar-uma', { type: 'button', hidden: true, onclick: function () { baixar(true); } }, '⬇ Só esta arte (PNG)');
    const btnZip = h('button.btn.pequeno.btn-anuncio-zip', { type: 'button', hidden: true, onclick: baixarZip }, '🗜 Todas num .zip');
    const dicaEnvio = h('small.ajuda.anuncio-dica');
    const btnCopiar = h('button.btn.btn-anuncio-copiar', {
      type: 'button', onclick: function () {
        const ok = function () { UI.toast('Texto do anúncio copiado.', 'ok'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto.value).then(ok, function () { texto.select(); document.execCommand('copy'); ok(); });
        else { texto.select(); document.execCommand('copy'); ok(); }
      }
    }, '📋 Copiar o texto');
    lado.appendChild(h('div.card.anuncio-previa', h('h3', 'Arte'), navSlides, h('div.anuncio-quadro', cv), aviso, h('div.barra-itens', btnComp, btnBaixar, btnBaixarUma, btnZip), dicaEnvio,
      h('small.ajuda', 'Com a foto de uma obra sua, a arte fica como as que você aprovou. No Gerenciador de Anúncios, use a imagem e cole o texto abaixo em "Texto principal".')));
    lado.appendChild(h('div.card', h('h3', 'Texto do anúncio'), texto, h('div.barra-itens', btnCopiar),
      h('small.ajuda', 'O texto acompanha os dados da arte; ajuste à vontade antes de copiar.')));

    let rec = null, tDes = null, tSalvar = null, versao = 0, slide = 0, recVer = 0;
    let pronto = null, preparo = null, tPrep = null, lote = 0;   // as artes prontas (PNG) para compartilhar e baixar
    function navegar(total) {
      navSlides.replaceChildren();
      navSlides.hidden = total < 2;
      btnBaixar.textContent = total > 1 ? '⬇ Baixar as ' + total + ' artes (PNG)' : '⬇ Baixar a arte (PNG)';
      btnBaixarUma.hidden = total < 2; btnZip.hidden = total < 2;
      botaoCompartilhar();
      dicaEnvio.textContent = PODE_COMPARTILHAR
        ? (total > 1 ? 'Compartilhar envia as ' + total + ' artes juntas (PNG) para o WhatsApp, o Gmail, o Instagram… e o texto vai junto (no WhatsApp, como legenda). ' : 'Compartilhar envia a arte (PNG) para o WhatsApp, o Gmail, o Instagram… com o texto. ') +
          (total > LOTE ? 'O aparelho aceita até ' + LOTE + ' arquivos por vez: as restantes vão num segundo toque.' : '')
        : 'Neste navegador não há o compartilhamento direto: baixe as artes (PNG) e anexe no WhatsApp Web ou no Gmail. No celular, o botão 📲 Compartilhar envia direto.';
      if (total < 2) return;
      const ks = A.kitsDoAnuncio(st);
      navSlides.appendChild(h('button.btn.pequeno', { type: 'button', 'aria-label': 'Arte anterior', disabled: slide === 0, onclick: function () { slide--; desenharArte(); } }, '◀'));
      for (let i = 0; i < total; i++) {
        const sl = A.slide(st, i), k = ks[sl.kit] || {}, T = sl.marcas ? null : A.textos(st, sl.kit);
        const rot = sl.marcas ? 'Marcas' : st.modelo === 'geracao' ? (T.numero ? T.numero + ' kWh' : 'kit ' + (sl.kit + 1)) : (k.nome || 'kit ' + (sl.kit + 1));
        navSlides.appendChild(h('button.btn.pequeno' + (i === slide ? '.ativo' : ''), { type: 'button', 'aria-pressed': String(i === slide), onclick: function () { slide = i; desenharArte(); } }, (i + 1) + ' · ' + rot));
      }
      navSlides.appendChild(h('button.btn.pequeno', { type: 'button', 'aria-label': 'Próxima arte', disabled: slide >= total - 1, onclick: function () { slide++; desenharArte(); } }, '▶'));
    }
    async function desenharArte() {
      const v = ++versao;
      if (!rec) { aviso.textContent = 'Preparando a arte…'; rec = await A.recursos(st, ctx.empresa, projetos); }
      if (v !== versao) return;
      clearTimeout(tPrep); tPrep = setTimeout(function () { preparar().catch(function (e) { console.error(e); }); }, 700);
      const total = A.slides(st);
      slide = Math.max(0, Math.min(slide, total - 1));
      A.desenhar(cv, st, rec, slide);
      navegar(total);
      const lk = linkAnuncio();
      texto.value = A.texto(st) + (st.linkNoTexto && lk ? '\n\n👉 Chame no WhatsApp: ' + lk : '');
      const m = A.modelo(st.modelo), ks = A.kitsDoAnuncio(st), falta = [];
      if (m.kits && !ks.length) falta.push('escolha um kit do cadastro ou digite os dados');
      if (st.modelo === 'tabela' && ks.length < 2) falta.push('a tabela pede 2 ou 3 kits');
      if ((st.modelo === 'destaque' || st.modelo === 'tabela') && ks.some(function (k) { return !(U.num(k.preco) > 0); })) falta.push('informe o preço à vista');
      if (st.modelo === 'obra' && !(U.num(st.economia) > 0)) falta.push('informe a economia por mês da obra');
      if (st.modelo === 'geracao') ks.forEach(function (k, i) {
        if (!(U.num(k.geracao) > 0)) falta.push('informe a geração (kWh/mês) do kit ' + (i + 1));
        if (st.mostrarPreco !== false && !(U.num(k.preco) > 0)) falta.push('informe o preço à vista do kit ' + (i + 1) + ' (ou desmarque "Mostrar o preço")');
      });
      if (m.tpl === 'painel' && !rec.foto) falta.push('sem foto: entrou a ilustração — escolha um projeto realizado ou envie uma foto');
      if (A.slide(st, slide).marcas) {
        const sem = A.textosMarcas(st).grupos.reduce(function (a, gr) { return a + gr.itens.filter(function (x) { return !rec.marcas[A.chaveLogo(x)]; }).length; }, 0);
        if (sem) falta.push(sem + (sem > 1 ? ' marcas sem logotipo: sai o nome' : ' marca sem logotipo: sai o nome') + ' (envie os logotipos no cartão Marcas)');
      }
      aviso.textContent = falta.length ? '⚠ ' + falta.join('; ') + '.' : '';
    }
    function mudou(remontar, novaFoto) {
      if (novaFoto) { rec = null; recVer++; }
      clearTimeout(tDes); tDes = setTimeout(desenharArte, 120);
      clearTimeout(tSalvar); tSalvar = setTimeout(function () { S.salvarConfig('anuncios', U.clone(st)); }, 600);
      if (remontar) montar();
    }
    // as artes como arquivos PNG (todas do carrossel), preparadas logo depois de cada mudança e guardadas até a próxima
    const chave = function () { return JSON.stringify(st) + '|' + recVer; };
    async function preparar() {
      const c = chave();
      if (pronto && pronto.chave === c) return pronto.arquivos;
      if (preparo && preparo.chave === c) return preparo.p;
      const p = (async function () {
        if (!rec) await desenharArte();
        const total = A.slides(st), c2 = document.createElement('canvas'), fs = [];
        for (let i = 0; i < total; i++) { A.desenhar(c2, st, rec, i); fs.push(new File([await A.png(c2)], A.nomeArquivo(st, i, total), { type: 'image/png' })); }
        return fs;
      })();
      preparo = { chave: c, p: p };
      const fs = await p;
      if (chave() === c) { pronto = { chave: c, arquivos: fs }; lote = 0; botaoCompartilhar(); }
      return fs;
    }
    const prontas = function () { return pronto && pronto.chave === chave() ? pronto.arquivos : null; };
    function botaoCompartilhar() {
      const fs = prontas(), total = A.slides(st);
      btnComp.disabled = false;
      if (!fs) { btnComp.textContent = total > 1 ? '📲 Compartilhar as ' + total + ' artes' : '📲 Compartilhar'; return; }
      const n = fs.length, ini = lote * LOTE, fim = Math.min(n, ini + LOTE);
      btnComp.textContent = n <= 1 ? '📲 Compartilhar' : n <= LOTE ? '📲 Compartilhar as ' + n + ' artes'
        : ini === 0 ? '📲 Compartilhar as artes 1 a ' + fim + ' (de ' + n + ')' : '📲 Compartilhar as restantes (' + (ini + 1 === fim ? fim : (ini + 1) + ' a ' + fim) + ')';
    }
    // compartilhar: sem esperar nada antes de abrir o menu do aparelho (o navegador exige o toque recente)
    function compartilhar() {
      const fs = prontas();
      if (!fs) {
        btnComp.disabled = true; btnComp.textContent = '⏳ Preparando as artes…';
        preparar().then(function () { botaoCompartilhar(); UI.toast('Artes prontas: toque em Compartilhar.', 'ok'); }, function (e) { botaoCompartilhar(); UI.toast(e.message, 'erro'); });
        return;
      }
      const parte = fs.slice(lote * LOTE, lote * LOTE + LOTE), dados = { files: parte };
      if (lote === 0 && texto.value) dados.text = texto.value;
      if (!navigator.canShare(dados)) {
        if (dados.text && navigator.canShare({ files: parte })) delete dados.text;
        else { baixarArquivos(parte); UI.toast('Este aparelho não compartilha essas imagens direto: as artes foram baixadas (PNG).', 'info'); return; }
      }
      navigator.share(dados).then(function () {
        if ((lote + 1) * LOTE < fs.length) { lote++; botaoCompartilhar(); UI.toast('Enviadas as artes ' + (lote * LOTE - LOTE + 1) + ' a ' + lote * LOTE + '. Toque de novo para as restantes.', 'ok'); }
        else { lote = 0; botaoCompartilhar(); }
      }, function (e) {
        if (!e || e.name === 'AbortError') return;
        if (e.name === 'NotAllowedError') UI.toast('O aparelho não liberou o compartilhamento: toque em Compartilhar de novo.', 'info');
        else UI.toast('Não foi possível compartilhar: ' + e.message, 'erro');
      });
    }
    // baixar cada arte em PNG (o navegador pode pedir para permitir vários downloads)
    async function baixarArquivos(fs) {
      for (let i = 0; i < fs.length; i++) { U.download(fs[i], fs[i].name); if (i < fs.length - 1) await new Promise(function (ok) { setTimeout(ok, 350); }); }
    }
    async function baixar(soEsta) {
      try {
        if (soEsta) { await desenharArte(); const nome = A.nomeArquivo(st, slide, 1); U.download(await A.png(cv), nome); UI.toast('Arte baixada: ' + nome, 'ok'); return; }
        const fs = await preparar();
        await baixarArquivos(fs);
        UI.toast(fs.length > 1 ? fs.length + ' artes baixadas (PNG, numeradas na ordem do carrossel).' : 'Arte baixada: ' + fs[0].name, 'ok');
      } catch (e) { UI.toast(e.message, 'erro'); }
    }
    async function baixarZip() {
      try {
        const fs = await preparar(), z = new App.Zip();
        for (const f of fs) z.add(f.name, new Uint8Array(await f.arrayBuffer()));
        U.download(await z.gerar('application/zip'), A.nomeCarrossel(st));
        UI.toast('Carrossel baixado: ' + fs.length + ' artes em ' + A.nomeCarrossel(st) + '.', 'ok');
      } catch (e) { UI.toast(e.message, 'erro'); }
    }

    // ---------- formulário
    function linhaKit(k, i, multi, carrossel) {
      const doCad = k.kitId ? kitsCad.find(function (x) { return x.id === k.kitId; }) : null;
      const sel = UI.campo({
        k: 'kitId', label: multi ? 'Kit ' + (i + 1) + ' — do cadastro' : carrossel ? 'Arte ' + (i + 1) + ' — kit do cadastro' : 'Kit do cadastro', type: 'select', cls: 'span2',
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
        { k: 'geracao', label: 'Geração média' + (st.modelo === 'geracao' ? ' (o número grande)' : ''), type: 'number', suffix: 'kWh/mês',
          help: st.modelo === 'geracao' && doCad ? 'Calculada pela localidade e as premissas: arredonde se quiser (ex.: 700).' : '' },
        { k: 'conta', label: 'Conta de luz de até', type: 'money',
          help: tarifaRef > 0 ? (k.contaManual ? 'Digitada por você. Apague para voltar ao cálculo.' : 'Calculada: geração × tarifa de ' + U.brl(tarifaRef).replace(/,(\d\d)$/, ',$1') + '/kWh, arredondada a R$ 50. Pode ajustar.') : '' },
        { k: 'preco', label: 'Preço à vista' + (st.modelo === 'hibrido' ? ' (opcional: "a partir de")' : st.modelo === 'geracao' ? ' (sai na arte)' : ''), type: 'money',
          help: doCad ? 'Sugerido pela fórmula da proposta (kit + instalação + margem): ajuste se quiser.' : '' }
      ].concat(multi ? [{ k: 'destaque', label: 'Destacar como "Mais escolhido"', type: 'checkbox' }] : []), k, function (campo) {
        if (campo === 'geracao' && !k.contaManual) {
          k.conta = A.contaPelaGeracao(k.geracao, tarifaRef);
          const ic = grade.querySelector('[data-k="conta"]');
          if (ic) ic.value = k.conta ? String(k.conta) : '';
        }
        if (campo === 'conta') k.contaManual = String(k.conta == null ? '' : k.conta).trim() !== '';
        mudou(false);
      }, 2);
      const acoes = h('div.barra-itens',
        doCad ? h('button.btn.pequeno', { type: 'button', onclick: function () { Object.assign(k, A.dadosDoKit(doCad, ctx)); mudou(true); } }, '↻ Recalcular pelo kit') : null,
        (multi && st.kits.length > 2) || (carrossel && st.kits.length > 1) ? h('button.btn.pequeno.perigo', { type: 'button', onclick: function () { st.kits.splice(i, 1); mudou(true); } }, 'Remover') : null,
        carrossel && i > 0 ? h('button.btn.pequeno', { type: 'button', title: 'Passar esta arte para antes', onclick: function () { st.kits.splice(i - 1, 0, st.kits.splice(i, 1)[0]); slide = A.indiceDoKit(st, i - 1); mudou(true); } }, '↑ Antes') : null);
      return h('div.anuncio-kit', h('div.grade', sel), grade, acoes);
    }
    // marcas (inversores e módulos) com o logotipo de cada uma: a arte das marcas, sozinha ou no carrossel
    function cartaoMarcas(m) {
      const grupo = function (k, titulo) {
        const lista = st.marcas[k], box = h('div.marcas-grupo', h('h4', titulo));
        lista.forEach(function (it, i) {
          const temLogo = !!(it.fotoId || it.logo), pronto = !it.fotoId && !it.logo ? A.logoPadrao(it.nome) : '';
          const img = h('img.marca-logo', { alt: 'Logotipo ' + (it.nome || 'da marca'), hidden: !temLogo });
          if (it.fotoId && App.Fotos) App.Fotos.obter(it.fotoId).then(function (f) { if (f && f.dataURL) img.src = f.dataURL; }, function () {});
          else if (it.logo) img.src = it.logo;
          const nome = h('input', { type: 'text', value: it.nome || '', placeholder: 'Marca', 'aria-label': titulo + ': marca ' + (i + 1), 'data-marca': k + '-' + i });
          nome.addEventListener('input', function () { it.nome = nome.value; mudou(false); });
          const arq = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Logotipo de ' + (it.nome || 'marca'), 'data-logo': k + '-' + i });
          arq.addEventListener('change', async function () {
            const f = arq.files && arq.files[0];
            if (!f) return;
            try { const ft = await App.Fotos.preparar(f, 900, 260000); it.fotoId = await App.Fotos.salvar(ft); mudou(true, true); }
            catch (e) { UI.toast('Não foi possível usar o logotipo: ' + e.message, 'erro'); }
          });
          box.appendChild(h('div.marca-linha', h('div.marca-quadro', img, temLogo ? null : h('span', 'sem logo')), nome,
            h('label.btn.pequeno.marca-enviar', temLogo ? '🖼 Trocar logo' : '🖼 Enviar logo', arq),
            temLogo ? h('button.btn.pequeno', { type: 'button', title: it.fotoId && A.logoPadrao(it.nome) ? 'Volta ao logo que vem pronto' : 'A arte mostra o nome da marca', onclick: function () {
              if (it.fotoId) { it.fotoId = ''; if (!it.logo) it.logo = A.logoPadrao(it.nome); } else it.logo = '';
              mudou(true, true);
            } }, it.fotoId && (it.logo || A.logoPadrao(it.nome)) ? '↺ Logo pronto' : 'Tirar logo') : null,
            pronto ? h('button.btn.pequeno', { type: 'button', onclick: function () { it.logo = pronto; mudou(true, true); } }, '↺ Logo pronto') : null,
            h('button.btn.pequeno.perigo', { type: 'button', 'aria-label': 'Remover ' + (it.nome || 'marca'), onclick: function () { lista.splice(i, 1); mudou(true, true); } }, '✕')));
        });
        // vários logotipos de uma vez: a marca pelo nome do arquivo; arquivo de marca que não está na lista vira marca nova
        const varios = h('input', { type: 'file', accept: 'image/*', multiple: true, 'aria-label': 'Vários logotipos de ' + titulo, 'data-logos': k });
        varios.addEventListener('change', async function () {
          const arqs = Array.from(varios.files || []);
          if (!arqs.length) return;
          let feitos = 0, novos = 0, fora = 0;
          for (const f of arqs) {
            let it = A.marcaDoArquivo(lista, f.name);
            if (!it) {
              if (lista.length >= A.MAX_MARCAS) { fora++; continue; }
              it = { nome: A.nomeDoArquivo(f.name), fotoId: '', logo: '' }; lista.push(it); novos++;
            }
            try { const ft = await App.Fotos.preparar(f, 900, 260000); it.fotoId = await App.Fotos.salvar(ft); feitos++; }
            catch (e) { UI.toast('Não foi possível usar ' + f.name + ': ' + e.message, 'erro'); }
          }
          UI.toast(feitos + (feitos === 1 ? ' logotipo enviado' : ' logotipos enviados') + (novos ? ' (' + novos + (novos === 1 ? ' marca nova' : ' marcas novas') + ')' : '') +
            (fora ? '; ' + fora + ' ficaram de fora (até ' + A.MAX_MARCAS + ' marcas por grupo)' : '') + '.', fora ? 'info' : 'ok', 6000);
          mudou(true, true);
        });
        box.appendChild(h('div.barra-itens',
          lista.length < A.MAX_MARCAS ? h('button.btn.pequeno', { type: 'button', onclick: function () { lista.push({ nome: '', fotoId: '', logo: '' }); mudou(true); } }, '+ Adicionar marca') : null,
          h('label.btn.pequeno.marca-enviar.marca-varios', '🗂 Enviar vários logos', varios)));
        return box;
      };
      const vaz = A.textosMarcas(Object.assign({}, st, { marcasTitulo: '', marcasFrase: '' }));
      const opcoes = m.carrossel ? UI.grade([
        { k: 'marcasSlide', label: 'Incluir a arte das marcas no carrossel', type: 'checkbox' },
        { k: 'marcasPos', label: 'Posição da arte das marcas', type: 'select', options: [{ v: 'fim', t: 'No fim do carrossel' }, { v: 'inicio', t: 'No começo do carrossel' }] }
      ], st, function (k) { if (k === 'marcasSlide' && st.marcasSlide) slide = A.indiceDoKit(st, 0) === 1 ? 0 : A.slides(st) - 1; mudou(true, true); }, 2) : null;
      const mostrar = m.tpl === 'marcas' || st.marcasSlide;
      return h('div.card', h('h3', 'Marcas que trabalhamos'), opcoes,
        mostrar ? h('p.ajuda-sec', 'As marcas já vêm com o logotipo. Para outra marca, ou para trocar um logotipo, envie o arquivo (PNG ou JPG, de preferência com fundo branco ou transparente); sem logotipo, a arte mostra o nome da marca. ',
          'Com "🗂 Enviar vários logos" você escolhe todos os arquivos do grupo de uma vez: a marca é reconhecida pelo nome do arquivo (ex.: huawei.png, trina-solar.png); arquivo de marca que não está na lista vira marca nova.') : null,
        mostrar ? UI.grade([{ k: 'marcasTitulo', label: 'Título da arte das marcas', placeholder: vaz.titulo, cls: 'span2' }, { k: 'marcasFrase', label: 'Frase', placeholder: vaz.subtitulo, cls: 'span2' }], st, function () { mudou(false); }, 2) : null,
        mostrar ? h('div.marcas-grupos', grupo('inversores', 'Inversores'), grupo('modulos', 'Módulos (placas)')) : null);
    }
    // link do WhatsApp com o código do anúncio: o lead chega com a origem (Leads › Campanhas e o relatório por anúncio)
    const campanhaAnuncio = function () {
      const LD = App.Leads;
      return { codigo: LD.codigo(st.codigo) || A.codigoSugerido(st), nome: A.nomeCampanha(st), canal: st.campanhaCanal || 'instagram' };
    };
    const zapAnuncio = function () { return String(st.whatsapp || '').trim() || (ctx.empresa && (ctx.empresa.whatsapp || ctx.empresa.telefone)) || ''; };
    function linkAnuncio() { return App.Leads ? App.Leads.linkCampanha(campanhaAnuncio(), zapAnuncio()) : ''; }
    function cartaoLink() {
      const LD = App.Leads;
      if (!LD) return null;
      const saida = h('div.campanha-previa');
      const pintar = function () {
        const c = campanhaAnuncio(), link = LD.linkCampanha(c, zapAnuncio());
        saida.replaceChildren(h('small.ajuda', 'Mensagem que o cliente envia: '), h('em.msg-anuncio', LD.mensagemCampanha(c)),
          link ? h('code.link-anuncio', link) : h('p.anuncio-aviso', '⚠ Informe o WhatsApp (nos textos da arte ou em Configurações › Empresa) para gerar o link.'));
      };
      const grade = UI.grade([
        { k: 'codigo', label: 'Código do anúncio', placeholder: A.codigoSugerido(st), help: 'Em branco, vale o sugerido. Letras e números, sem espaço.' },
        { k: 'campanhaCanal', label: 'Onde vai rodar', type: 'select', options: LD.ORIGENS.map(function (o) { return { v: o.id, t: o.t }; }) },
        { k: 'linkNoTexto', label: 'Incluir o link no texto do anúncio (Facebook, WhatsApp, Google — no Instagram o link não abre na legenda)', type: 'checkbox', cls: 'span2' }
      ], st, function (k) { if (k === 'codigo') st.codigo = LD.codigo(st.codigo); pintar(); mudou(false); }, 2);
      pintar();
      return h('div.card.anuncio-link', h('h3', '🔗 Link do WhatsApp com código'),
        h('p.ajuda-sec', 'Quem toca no link manda uma mensagem com o código do anúncio: o lead chega com a origem e o relatório de Leads mostra qual anúncio vende. ',
          'No anúncio "Clique para o WhatsApp" do Facebook/Instagram, use a mensagem abaixo como mensagem inicial; nos Stories, use o link na figurinha de link.'),
        grade, saida,
        h('div.barra-itens',
          h('button.btn.pequeno.btn-copiar-link-anuncio', { type: 'button', onclick: function () {
            const link = linkAnuncio();
            if (!link) { UI.toast('Informe o WhatsApp para gerar o link.', 'erro'); return; }
            if (App.copiarTexto) App.copiarTexto(link, 'Link do anúncio copiado.'); else UI.toast(link, 'info', 9000);
          } }, '📋 Copiar o link'),
          h('button.btn.pequeno.btn-salvar-campanha', { type: 'button', onclick: function () {
            const c = campanhaAnuncio(), S2 = App.Store;
            if (S2.list('campanhas').some(function (x) { return LD.codigo(x.codigo) === c.codigo; })) { UI.toast('A campanha ' + c.codigo + ' já está em Leads › Campanhas (lá você informa o valor investido).', 'info', 6000); return; }
            S2.save('campanhas', LD.novaCampanha(c));
            UI.toast('Campanha ' + c.codigo + ' criada em Leads › Campanhas: informe lá o valor investido.', 'ok', 6000);
          } }, '📈 Salvar como campanha')));
    }
    function montar() {
      montarForm();
      const cl = cartaoLink();
      if (cl) form.appendChild(cl);
    }
    function montarForm() {
      form.replaceChildren();
      const m = A.modelo(st.modelo);
      if (m.tpl === 'marcas') {
        form.appendChild(h('div.card', h('h3', 'Modelo e formato'), UI.grade([
          { k: 'modelo', label: 'Modelo', type: 'select', options: A.MODELOS.map(function (x) { return { v: x.v, t: x.t }; }) },
          { k: 'formato', label: 'Formato', type: 'select', options: A.FORMATOS.map(function (f) { return { v: f.v, t: f.t }; }) }
        ], st, function (k) { mudou(k === 'modelo', k === 'modelo'); }, 2)));
        form.appendChild(cartaoMarcas(m));
        const vz = A.textos(Object.assign({}, st, { chamada: '', nota: '' }));
        form.appendChild(h('div.card', h('h3', 'Textos da arte'), UI.grade([
          { k: 'chamada', label: 'Botão (chamada)', placeholder: vz.chamada }, { k: 'whatsapp', label: 'WhatsApp', placeholder: '(67) 99999-0000' },
          { k: 'whatsapp2', label: '2º WhatsApp (opcional)', placeholder: '(67) 99999-0000' },
          { k: 'nota', label: 'Observação (rodapé)', type: 'textarea', rows: 2, placeholder: vz.nota, cls: 'span2' }
        ], st, function () { mudou(false); }, 2)));
        return;
      }
      while (m.kits > 1 && st.kits.length < 2) st.kits.push(A.novoKit());
      form.appendChild(h('div.card', h('h3', 'Modelo e formato'), UI.grade([
        { k: 'modelo', label: 'Modelo', type: 'select', options: A.MODELOS.map(function (x) { return { v: x.v, t: x.t }; }) },
        { k: 'formato', label: 'Formato', type: 'select', options: A.FORMATOS.map(function (f) { return { v: f.v, t: f.t }; }) }
      ], st, function (k) { mudou(k === 'modelo', k === 'modelo'); }, 2)));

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
            : m.tpl === 'geracao' ? 'A foto entra no meio da arte, entre o número e os serviços (os módulos e o inversor, ou uma obra sua). Sem foto, entra a ilustração dos módulos e do inversor.'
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
        const multi = m.kits > 1, car = !!m.carrossel, usados = st.kits.slice(0, car ? A.MAX_CARROSSEL : m.kits);
        const todos = function () {
          st.kits = kitsCad.slice(0, A.MAX_CARROSSEL).map(function (x) { return Object.assign(A.novoKit(), A.dadosDoKit(x, ctx)); });
          slide = 0; mudou(true);
        };
        form.appendChild(h('div.card', h('h3', multi ? 'Kits da tabela (2 ou 3)' : car && usados.length > 1 ? 'Kits do carrossel — uma arte por kit' : 'Kit'),
          kitsCad.length ? null : h('p.ajuda-sec', 'Cadastre os kits em Cadastros › Kits fotovoltaicos para preencher tudo sozinho (potência, geração, conta e preço). Ou digite os dados abaixo.'),
          car ? h('p.ajuda-sec', 'Carrossel: adicione mais kits e cada um vira uma arte (até ' + A.MAX_CARROSSEL + '), na ordem abaixo. No Instagram, poste as artes juntas no mesmo post.') : null,
          usados.map(function (k, i) { return linhaKit(k, i, multi, car); }),
          h('div.barra-itens',
            multi && st.kits.length < 3 ? h('button.btn.pequeno', { type: 'button', onclick: function () { st.kits.push(A.novoKit()); mudou(true); } }, '+ Adicionar o 3º kit') : null,
            car && st.kits.length < A.MAX_CARROSSEL ? h('button.btn.pequeno', { type: 'button', onclick: function () { st.kits.push(A.novoKit()); slide = A.indiceDoKit(st, st.kits.length - 1); mudou(true); } }, '+ Adicionar kit (mais uma arte)') : null,
            car && kitsCad.length > 1 ? h('button.btn.pequeno', { type: 'button', onclick: todos }, '☰ Usar todos os kits do cadastro (' + Math.min(kitsCad.length, A.MAX_CARROSSEL) + ')') : null)));
        if (car) form.appendChild(cartaoMarcas(m));
      }
      // textos (em branco = os do modelo)
      const vazio = A.textos(Object.assign({}, st, { titulo: '', subtitulo: '', destaque: '', itens: '', chamada: '', nota: '', local: '' }), slide);
      const defs = [{ k: 'titulo', label: 'Título', placeholder: vazio.titulo, cls: 'span2' }];
      if (m.tpl === 'geracao') {
        defs.push({ k: 'subtitulo', label: 'Linha acima do número', placeholder: vazio.subtitulo, cls: 'span2' },
          { k: 'destaque', label: 'Frase abaixo do número', placeholder: PADROES_FRASE, cls: 'span2', help: 'Pode usar {kwp}, {modulos}, {inversor} ou {preco}: em cada arte do carrossel entra o do kit.' },
          { k: 'itens', label: 'Serviços com ícone (até 3, um por linha)', type: 'textarea', rows: 3, placeholder: vazio.itens.join('\n'), cls: 'span2' },
          { k: 'local', label: 'Região de atendimento', placeholder: vazio.local || 'Corumbá-MS e região', cls: 'span2' },
          { k: 'mostrarPreco', label: 'Mostrar o preço na arte (o "Preço à vista" de cada kit, acima)', type: 'checkbox', cls: 'span2' },
          { k: 'mostrarConta', label: 'Mostrar a conta de luz que o kit atende ("Para conta de luz de até R$ …/mês", abaixo do kWh/mês)', type: 'checkbox', cls: 'span2',
            help: 'Sai do campo "Conta de luz de até" de cada kit, calculado pela geração e a tarifa. Com a frase do modelo em branco, a conta entra no lugar dela.' },
          { k: 'mostrarEquip', label: 'Mostrar os equipamentos do kit (quantidade de módulos, potência do inversor e a bateria, se houver)', type: 'checkbox', cls: 'span2',
            help: 'Saem dos campos "Módulos" e "Inversor" de cada kit, acima: ajuste o texto lá se quiser.' },
          { k: 'precoRotulo', label: 'Texto depois do preço', placeholder: 'à vista' }, { k: 'validade', label: 'Condição válida até (vai na observação)', type: 'date' },
          { k: 'chamada', label: 'Botão (chamada)', placeholder: vazio.chamada }, { k: 'whatsapp', label: 'WhatsApp', placeholder: '(67) 99999-0000' },
          { k: 'whatsapp2', label: '2º WhatsApp (opcional)', placeholder: '(67) 99999-0000' },
          { k: 'nota', label: 'Observação (rodapé)', type: 'textarea', rows: 2, placeholder: vazio.nota, cls: 'span2' });
        form.appendChild(h('div.card', h('h3', 'Textos da arte'), h('p.ajuda-sec', 'Em branco, vale o texto do modelo (o que aparece apagado no campo). O número grande é a geração de cada kit.'),
          UI.grade(defs, st, function () { mudou(false); }, 2)));
        return;
      }
      if (m.tpl === 'comparativo') defs.push({ k: 'subtitulo', label: 'Subtítulo', placeholder: vazio.subtitulo, cls: 'span2' });
      if (m.tpl === 'painel') defs.push({ k: 'destaque', label: 'Quadro de destaque (dourado)', placeholder: vazio.destaque, cls: 'span2' });
      if (m.v === 'hibrido') defs.push({ k: 'mostrarEquip', label: 'Mostrar a composição do kit no quadro de destaque (módulos, inversor e bateria)', type: 'checkbox', cls: 'span2' });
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
