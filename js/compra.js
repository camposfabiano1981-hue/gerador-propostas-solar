/*
 * Pedidos de compra: orçamentos e pedidos dos fornecedores (PDF ou foto anexados), leitura dos itens — no navegador, pelo texto
 * do PDF, ou pela IA — e lançamento dos itens no cadastro de Materiais e acessórios com o custo de aquisição (preço com o
 * desconto, o frete e as outras despesas do pedido rateados pelo valor de cada item).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;

  const SITUACOES = [
    { id: 'cotacao', label: 'Cotação', cor: 'cinza' },
    { id: 'pedido', label: 'Pedido feito', cor: 'azul' },
    { id: 'recebido', label: 'Recebido', cor: 'ok' },
    { id: 'pendencia', label: 'Recebido com pendência', cor: 'ambar' },
    { id: 'cancelado', label: 'Cancelado', cor: 'erro' }
  ];

  // unidades dos documentos dos fornecedores → unidades do cadastro de materiais
  const UNIDADES = {
    un: 'un', und: 'un', unid: 'un', unidade: 'un', uni: 'un', pc: 'pç', 'pç': 'pç', pca: 'pç', 'pça': 'pç', pcs: 'pç', peca: 'pç', 'peça': 'pç',
    m: 'm', mt: 'm', mts: 'm', metro: 'm', metros: 'm', ml: 'm', m2: 'm²', 'm²': 'm²', cj: 'cj', conj: 'cj', jg: 'cj', jogo: 'cj', kit: 'cj',
    pt: 'pt', par: 'pt', pr: 'pt', kg: 'kg', rl: 'rl', rolo: 'rl', cx: 'cx', caixa: 'cx', l: 'L', lt: 'L', litro: 'L', vb: 'vb', verba: 'vb',
    br: 'br', barra: 'br', pct: 'pct', pacote: 'pct', cto: 'cto', cento: 'cto'
  };

  function semAcento(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  /** Unidade do cadastro para o texto do documento ('' quando não for unidade). */
  function unidade(t) {
    const k = String(t == null ? '' : t).trim().toLowerCase().replace(/\.$/, '');
    return UNIDADES[k] || UNIDADES[semAcento(k)] || '';
  }

  // peça e unidade contam igual na comparação (o fornecedor cota "PÇ" o que a proposta tem em "un")
  function unidadeBase(t) { const u = unidade(t) || String(t == null ? '' : t).trim() || 'un'; return u === 'pç' ? 'un' : u; }
  function mesmaUnidade(a, b) { return unidadeBase(a) === unidadeBase(b); }

  /** Número no formato brasileiro (1.098,04; 6,000) ou, no documento com ponto decimal, 25.41. */
  function numero(t, pontoDecimal) {
    let s = String(t == null ? '' : t).trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
    if (!/\d/.test(s) || !/^-?[\d.,]+$/.test(s)) return NaN;
    if (pontoDecimal) s = s.replace(/,/g, '');
    else if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    return Number(s);
  }

  function perto(a, b) { return Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.002); }
  // quantidade × preço ≈ total, com o preço impresso arredondado ao centavo (até meio centavo por unidade)
  function confere(q, p, t) { return q > 0 && p > 0 && t > 0 && Math.abs(q * p - t) <= Math.max(0.05, t * 0.002, q * 0.0051); }
  function arred(v, d) { return U.round(v, d == null ? 2 : d); }

  /* ------------------------------------------------------------ registro */

  function novoItem(x) {
    return Object.assign({ id: 'it-' + U.uid(), codigo: '', descricao: '', marca: '', unidade: 'un', qtd: '', preco: '', total: '', equipamentoId: '' }, x || {});
  }

  function nova() {
    return {
      numero: '', data: U.todayISO(), situacao: 'cotacao', fornecedor: { nome: '', cnpj: '', telefone: '', cidade: '' },
      docFornecedor: '', vendedor: '', condicao: '', prazoEntrega: '', validade: '', instalacaoId: '', propostaId: '', kitId: '', avulsaId: '', numeroAvulsa: '', itens: [],
      desconto: '', frete: '', outras: '', totalDocumento: '', observacoes: '', anexos: [], cadastradoEm: '', entregas: []
    };
  }

  /** Total da linha: o impresso no documento ou quantidade × preço. */
  function totalItem(it) {
    const t = U.num(it && it.total);
    if (isFinite(t) && t > 0) return t;
    return arred(U.numOr(it && it.qtd, 0) * U.numOr(it && it.preco, 0));
  }

  /** Totais do pedido. fator = total ÷ soma dos itens (rateio de desconto, frete e outras despesas pelo valor de cada item). */
  function totais(c) {
    const itens = arred((c.itens || []).reduce(function (s, it) { return s + totalItem(it); }, 0));
    const desconto = U.numOr(c.desconto, 0), frete = U.numOr(c.frete, 0), outras = U.numOr(c.outras, 0);
    const total = arred(itens - desconto + frete + outras);
    return { itens: itens, desconto: desconto, frete: frete, outras: outras, total: total, fator: itens > 0 ? total / itens : 1 };
  }

  /**
   * Rateio do item pelo valor (CPC 16 — custo de aquisição): parte do desconto, do frete e das outras despesas do pedido,
   * custo total e unitário do item.
   */
  function rateio(c, it) {
    const t = totais(c), itens = c.itens || [];
    const v = totalItem(it), q = U.numOr(it.qtd, 0);
    // parte de cada item pelo valor, em centavos; a sobra do arredondamento vai para os itens de maior fração, para que as partes
    // somem exatamente o desconto, o frete e as despesas do pedido
    const parte = function (x) {
      if (!(t.itens > 0) || !x) return 0;
      const cent = Math.round(x * 100), bases = itens.map(function (o) { const b = cent * totalItem(o) / t.itens; return { o: o, n: Math.floor(b + 1e-9), f: b - Math.floor(b + 1e-9) }; });
      let sobra = cent - bases.reduce(function (s, b) { return s + b.n; }, 0);
      bases.slice().sort(function (a, b) { return b.f - a.f; }).forEach(function (b) { if (sobra > 0) { b.n++; sobra--; } });
      const meu = bases.find(function (b) { return b.o === it; });
      return meu ? meu.n / 100 : arred(x * v / t.itens);
    };
    const r = { valor: v, desconto: parte(t.desconto), frete: parte(t.frete), outras: parte(t.outras) };
    r.custoTotal = arred(v - r.desconto + r.frete + r.outras);
    r.custoUnit = q > 0 ? arred(r.custoTotal / q, 4) : arred(U.numOr(it.preco, 0), 4);
    return r;
  }

  /** Custo unitário de aquisição do item (com o rateio, salvo ratear === false). */
  function custoUnitario(c, it, ratear) {
    const q = U.numOr(it.qtd, 0);
    if (!(q > 0)) return arred(U.numOr(it.preco, 0), 4);
    return ratear === false ? arred(totalItem(it) / q, 4) : rateio(c, it).custoUnit;
  }

  /* ------------------------------------------------------------ leitura do texto do PDF (linhas e células do PDF.js) */

  // texto em negrito desenhado duas vezes vira "QtdQtd" ou "Prod DescriçãoProd Descrição"
  function desdobrar(t) {
    const s = String(t || '');
    if (s.length >= 4 && s.length % 2 === 0 && s.slice(0, s.length / 2) === s.slice(s.length / 2)) return s.slice(0, s.length / 2);
    return s;
  }

  const COLUNAS = {
    descricao: /descri|discrimina|especifica|produto/, marca: /^marca|fabric/, unidade: /^(und?|unid|unidade|u\.?m\.?|emb)(\.|$|\s)/,
    qtd: /^(qtd|qtde|quant|qde)/, preco: /pre[cç]o|unit/, total: /^(total|vl\.?\s*total|valor\s*total|vlr\.?\s*total)/, codigo: /^(c[oó]d|prod\b|ref|item)/
  };

  function cabecalho(l) {
    const col = {};
    l.celulas.forEach(function (c) {
      const t = semAcento(desdobrar(c.t)).trim();
      const meio = (c.x + (c.x2 || c.x)) / 2;
      Object.keys(COLUNAS).forEach(function (k) {
        if (col[k]) return;
        if (COLUNAS[k].test(t) || t.split(/\s+/).some(function (w) { return COLUNAS[k].test(w); })) col[k] = { x: c.x, x2: c.x2 || c.x, meio: meio };
      });
    });
    const n = ['descricao', 'qtd', 'preco', 'total', 'unidade', 'marca'].filter(function (k) { return col[k]; }).length;
    return n >= 3 && (col.qtd || col.total) ? col : null;
  }

  const FIM_ITENS = /^(t\s*o\s*t\s*a\s*i\s*s|totais|total|sub-?\s*total|valor\s*total|observa|obs\b|condi[cç])/;
  const RX_CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/;

  /**
   * Linha de item: quantidade × preço ≈ total entre os números do fim da linha (descrição antes) ou quantidade no início e
   * preço e total no fim. Colunas numéricas depois do total (impostos da nota fiscal) e antes da quantidade (NCM, CFOP) ficam de fora.
   */
  function lerItem(l, col, pontoDecimal) {
    const toks = [];
    l.celulas.forEach(function (c, ci) { c.t.split(/\s+/).filter(Boolean).forEach(function (t) { toks.push({ t: t, ci: ci }); }); });
    const num = function (i) { return toks[i] ? numero(toks[i].t, pontoDecimal) : NaN; };
    const ehUn = function (i) { return !!toks[i] && !!unidade(toks[i].t) && !isFinite(num(i)); };
    let ini = toks.length;
    while (ini > 0 && toks.length - ini < 16 && (isFinite(num(ini - 1)) || ehUn(ini - 1) || toks[ini - 1].t === '%')) ini--;
    const nums = [];
    for (let i = ini; i < toks.length; i++) if (isFinite(num(i))) nums.push({ i: i, v: num(i) });
    let achado = null;
    for (let ti = nums.length - 1; ti >= Math.max(2, nums.length - 7) && !achado; ti--) {
      for (let pi = ti - 1; pi >= Math.max(1, ti - 3) && !achado; pi--) {
        for (let qi = pi - 1; qi >= Math.max(0, pi - 3) && !achado; qi--) {
          const q = nums[qi].v, p = nums[pi].v, t = nums[ti].v;
          if (confere(q, p, t)) achado = { q: nums[qi], p: nums[pi], t: nums[ti] };
        }
      }
    }
    let un = '', descToks;
    if (achado) {
      let iUn = -1;
      [achado.q.i - 1, achado.q.i + 1].forEach(function (i) { if (!un && i >= ini && ehUn(i)) { un = unidade(toks[i].t); iUn = i; } });
      descToks = toks.slice(0, Math.min(achado.q.i, iUn >= 0 ? iUn : Infinity));
    } else if (nums.length >= 2 && ini > 1) {
      // quantidade no início: "6 PC CONDULETE 1\" 7,81 46,84" (ou "1 6 PC …", com o nº do item antes)
      const p = nums[nums.length - 2], t = nums[nums.length - 1];
      [0, 1].some(function (qi) {
        const q = num(qi);
        if (!confere(q, p.v, t.v) || (qi === 1 && !isFinite(num(0)))) return false;
        let de = qi + 1;
        if (ehUn(de)) { un = unidade(toks[de].t); de++; }
        achado = { q: { i: qi, v: q }, p: p, t: t };
        descToks = toks.slice(de, Math.min(ini, p.i));
        return true;
      });
      if (!achado) return null;
    } else return null;
    // células da descrição (e a da marca, quando o cabeçalho tem a coluna)
    const antes = [];
    descToks.forEach(function (tk) {
      const ult = antes[antes.length - 1];
      if (ult && ult.ci === tk.ci) ult.t += ' ' + tk.t; else antes.push({ ci: tk.ci, t: tk.t });
    });
    // NCM, CST e CFOP da nota fiscal: células só com números entre a descrição e a quantidade
    while (antes.length > 1 && /^[\d\s./-]+$/.test(antes[antes.length - 1].t)) antes.pop();
    if (!antes.length) return null;
    let marca = '';
    if (col && col.marca && antes.length > 1) {
      const c = l.celulas[antes[antes.length - 1].ci];
      const meio = (c.x + (c.x2 || c.x)) / 2;
      const limite = col.descricao ? (col.descricao.meio + col.marca.meio) / 2 : col.marca.x - 30;
      if (meio > limite && /[A-Za-zÀ-ú]/.test(c.t)) marca = antes.pop().t;
    }
    // nº do item (célula própria ou antes do código) e código do produto (colado ou não à descrição)
    if (antes.length > 1 && /^\d{1,3}$/.test(antes[0].t)) antes.shift();
    let d = antes.map(function (a) { return a.t; }).join(' ').trim();
    if (/^\d{1,3}\s+\d/.test(d)) d = d.replace(/^\d{1,3}\s+/, '');
    let codigo = '';
    let m = d.match(/^(\d{1,3}(?:[.\-\/]\d+)+|\d{3,}(?:[.\-\/]\d+)*)(?=[A-Za-zÀ-ú"(])/);
    if (m) { codigo = m[1]; d = d.slice(m[1].length); }
    else if ((m = d.match(/^(\d{1,3}(?:[.\-\/]\d+)+|\d{4,})\s+(?=\S)/)) || (col && col.codigo && (m = d.match(/^([A-Za-z0-9]*\d[A-Za-z0-9.\-\/]*)\s+(?=\S)/)))) {
      codigo = m[1]; d = d.slice(m[0].length);
    }
    d = d.trim();
    if (!d || !/[A-Za-zÀ-ú]/.test(d)) return null;
    return novoItem({ codigo: codigo, descricao: d, marca: marca, unidade: un || 'un', qtd: achado.q.v, preco: achado.p.v, total: achado.t.v });
  }

  const TOTAIS = [
    ['totalProdutos', /total\s*(dos\s*)?(produtos|itens|mercadorias)|valor\s*(dos\s*)?produtos|sub-?\s*total/],
    ['servicos', /servi[cç]os?\s*adicionais/],
    ['desconto', /desconto/],
    ['frete', /frete/],
    ['outras', /out(ras|r)?\.?\s*desp|despesas\s*acess|acr[eé]scimo/],
    ['totalGeral', /total\s*geral|total\s*(do\s*)?pedido|valor\s*total|total\s*a\s*pagar|total\s*l[ií]quido|total\s*da\s*(nota|proposta|compra)/]
  ];

  /** Valores dos totais: na mesma célula, na célula seguinte ou na linha de baixo (alinhado pela coluna). */
  function lerTotais(linhas, de, pontoDecimal) {
    const res = {};
    for (let li = de; li < linhas.length; li++) {
      const l = linhas[li];
      l.celulas.forEach(function (c, ci) {
        const t = semAcento(desdobrar(c.t));
        const par = TOTAIS.find(function (x) { return x[1].test(t); });
        if (par) {
          const k = par[0];
          const m = t.match(par[1]);
          if ((res[k] != null && k !== 'totalGeral') || /%/.test(t)) return;
          let v = NaN;
          const resto = t.slice(m.index + m[0].length).replace(/^[\s:.(r$)]*/, '');
          if (resto) v = numero(resto.split(/\s+/)[0], pontoDecimal);
          if (!isFinite(v) && l.celulas[ci + 1]) v = numero(l.celulas[ci + 1].t, pontoDecimal);
          if (!isFinite(v)) {
            const meio = (c.x + (c.x2 || c.x)) / 2;
            for (let lj = li + 1; lj <= li + 2 && lj < linhas.length && !isFinite(v); lj++) {
              let melhor = null;
              linhas[lj].celulas.forEach(function (cc) {
                const n = numero(cc.t, pontoDecimal);
                if (!isFinite(n)) return;
                const dist = Math.abs((cc.x + (cc.x2 || cc.x)) / 2 - meio);
                if (dist <= 90 && (!melhor || dist < melhor.d)) melhor = { d: dist, v: n };
              });
              if (melhor) v = melhor.v;
            }
          }
          if (isFinite(v)) res[k] = v;
        }
      });
    }
    return res;
  }

  function dataISO(t) {
    const m = String(t || '').match(/(\d{2})\/(\d{2})\/(\d{2,4})/);
    if (!m) return '';
    const a = m[3].length === 2 ? '20' + m[3] : m[3];
    return a + '-' + m[2] + '-' + m[1];
  }

  function depoisDe(texto, rx) {
    const m = texto.match(rx);
    if (!m) return '';
    return texto.slice(m.index + m[0].length).replace(/^[\s:|]*/, '').split('|')[0].trim();
  }

  /** Fornecedor (emitente): o bloco do primeiro CNPJ antes dos dados do cliente. */
  function lerFornecedor(textos) {
    const forn = { nome: '', cnpj: '', telefone: '', cidade: '' };
    const iCli = textos.findIndex(function (t) { return /\b(cliente|destinat[aá]rio|comprador|faturar\s*para)\b/i.test(t); });
    const fim = iCli >= 0 ? iCli : Math.min(textos.length, 12);
    let i = -1;
    for (let k = 0; k < fim; k++) { if (RX_CNPJ.test(textos[k])) { i = k; break; } }
    const nomeValido = function (t) {
      return /[A-Za-zÀ-ú]{3}/.test(t) && !/(emitid|p[aá]gina|data|cnpj|cpf|inscri|endere|bairro|cep\b|fone|e-?mail|www\.|vendedor)/i.test(t) && !/\d{2}\/\d{2}\/\d{2,4}/.test(t);
    };
    const limpar = function (t) { return t.split('|')[0].replace(/^\s*\d+\s*[-–]\s*/, '').replace(/\s+/g, ' ').trim(); };
    if (i >= 0) {
      forn.cnpj = textos[i].match(RX_CNPJ)[0];
      const antes = textos[i].split(/cnpj/i)[0].replace(/[|:\s]+$/, '');
      if (nomeValido(antes)) forn.nome = limpar(antes);
      for (let k = i - 1; k >= Math.max(0, i - 3) && !forn.nome; k--) if (nomeValido(textos[k])) forn.nome = limpar(textos[k]);
    } else {
      const k = textos.slice(0, fim).findIndex(nomeValido);
      if (k >= 0) forn.nome = limpar(textos[k]);
    }
    const bloco = textos.slice(Math.max(0, i), fim);
    bloco.forEach(function (t) {
      if (!forn.telefone) { const m = t.match(/(fone|tel(efone)?|whats\w*|cel(ular)?)\s*[:.]?\s*(\(?\d{2}\)?\s*\d{4,5}[-.\s]?\d{4})/i); if (m) forn.telefone = m[4].trim(); }
      if (!forn.cidade) { const v = depoisDe(t, /cidade\s*:?/i); if (v) forn.cidade = v; }
    });
    return forn;
  }

  /**
   * Lê o orçamento ou pedido a partir das linhas do PDF ({celulas: [{t, x, x2}]}). Devolve os campos do pedido, os itens e os
   * totais impressos (sem conciliar: ver conciliar()).
   */
  function lerLinhas(linhas) {
    const ls = (linhas || []).filter(function (l) { return l && l.celulas && l.celulas.length; });
    const textos = ls.map(function (l) { return l.celulas.map(function (c) { return c.t; }).join(' | '); });
    const tudo = textos.join('\n');
    // documento com ponto decimal (25.41) e sem vírgula decimal (25,41)
    const pontoDecimal = !/\d,\d{2}\b/.test(tudo) && /\d\.\d{2}\b/.test(tudo);
    let iCab = -1, col = null;
    for (let i = 0; i < ls.length && !col; i++) { col = cabecalho(ls[i]); if (col) iCab = i; }
    const itens = [], linhaDe = [];
    let iFim = -1;
    for (let i = iCab + 1; i < ls.length; i++) {
      const prim = semAcento(desdobrar(ls[i].celulas[0].t)).trim();
      if (itens.length && FIM_ITENS.test(prim)) { iFim = i; break; }
      const it = lerItem(ls[i], col, pontoDecimal);
      if (it) { itens.push(it); linhaDe.push(i); continue; }
      // descrição quebrada em duas linhas: texto sem números entre itens, na coluna da descrição
      if (itens.length && col && i - linhaDe[linhaDe.length - 1] === 1) {
        const l = ls[i], c0 = l.celulas[0];
        const naColuna = col.descricao ? c0.x >= col.descricao.x - 15 && c0.x < (col.marca || col.unidade || col.qtd || { x: Infinity }).x - 10 : false;
        const proxEhItem = ls[i + 1] && lerItem(ls[i + 1], col, pontoDecimal);
        if (naColuna && l.celulas.length === 1 && !/\d+[.,]\d{2}\b/.test(c0.t) && proxEhItem) itens[itens.length - 1].descricao += ' ' + c0.t.trim();
      }
    }
    const tot = lerTotais(ls, iFim >= 0 ? iFim : (linhaDe.length ? linhaDe[linhaDe.length - 1] + 1 : 0), pontoDecimal);
    let doc = '';
    textos.some(function (t) {
      const m = t.match(/\b(or[cç]amento|pedido|cota[cç][aã]o|proposta)\s*(n[º°o.]*|n[uú]mero)?\s*[:#]\s*([A-Za-z0-9][\w.\-\/]*)/i);
      if (m && /\d/.test(m[3])) { doc = m[3]; return true; }
      return false;
    });
    let data = '';
    [/data\s*(de\s*)?(emiss[aã]o|do\s*pedido|do\s*or[cç]amento|da\s*proposta)\s*:?/i, /emitid[oa]\s*em\s*:?/i, /emiss[aã]o\s*:?/i, /\bdata\s*:?/i].some(function (rx) {
      return textos.some(function (t) { const v = dataISO(depoisDe(t, rx).slice(0, 12)); if (v) { data = v; return true; } return false; });
    });
    if (!data) { const m = tudo.match(/\d{2}\/\d{2}\/\d{4}/); if (m) data = dataISO(m[0]); }
    const achar = function (rx) { let v = ''; textos.some(function (t) { v = depoisDe(t, rx); return !!v; }); return v; };
    return {
      fornecedor: lerFornecedor(textos), docFornecedor: doc, data: data,
      vendedor: achar(/vendedor(a)?\s*:/i), condicao: achar(/condi[cç][aã]o\s*(de\s*)?pagamento\s*:?/i), prazoEntrega: achar(/prazo\s*(de\s*)?entrega\s*:?/i),
      itens: itens,
      totalProdutos: tot.totalProdutos, desconto: tot.desconto, frete: tot.frete, outras: tot.outras, servicos: tot.servicos, totalGeral: tot.totalGeral,
      avisos: col ? [] : ['Cabeçalho da tabela de itens não identificado: confira descrição e marca de cada item.']
    };
  }

  /**
   * Concilia itens e totais impressos: quando a soma dos itens já é o total do pedido, o desconto (ou o frete) está nos preços e
   * não entra de novo. Devolve {desconto, frete, outras, totalDocumento, avisos}.
   */
  function conciliar(l) {
    const soma = arred((l.itens || []).reduce(function (s, it) { return s + totalItem(it); }, 0));
    const n = function (v) { const x = U.num(v); return isFinite(x) ? x : 0; };
    const tg = n(l.totalGeral), tp = n(l.totalProdutos), d = n(l.desconto), f = n(l.frete), o = n(l.outras) + n(l.servicos);
    const avisos = [];
    let desc = d, fre = f, out = o;
    if (tg > 0 && perto(soma, tg)) {
      if (d > 0) avisos.push('O desconto de ' + U.brl(d) + ' já está nos preços dos itens (a soma dos itens é igual ao total do pedido).');
      else if (f > 0 || o > 0) avisos.push('Frete e despesas já estão nos preços dos itens (a soma dos itens é igual ao total do pedido).');
      desc = 0; fre = 0; out = 0;
    } else {
      if (tp > 0 && !perto(soma, tp)) {
        avisos.push('A soma dos itens lidos (' + U.brl(soma) + ') difere do total dos produtos no documento (' + U.brl(tp) + '): confira se algum item ficou de fora ou foi lido errado.');
      }
      // o documento não traz a linha "Desconto", mas o total do pedido é menor que o dos produtos (+ frete e despesas): a diferença
      // é o desconto concedido (ou, se maior, um acréscimo), rateado depois em todos os itens
      const base = tp > 0 ? tp : soma, dif = arred(base + f + o - d - tg);
      if (tg > 0 && Math.abs(dif) > 0.05) {
        if (dif > 0) {
          desc = arred(d + dif);
          avisos.push('Desconto de ' + U.brl(dif) + ' identificado pela diferença entre o total dos produtos (' + U.brl(base) + ') e o total do pedido (' + U.brl(tg) + ')' +
            (d > 0 ? ', além do desconto impresso' : ' — o documento não traz a linha "Desconto"') + '. Ele é rateado em todos os itens, na proporção do valor de cada um.');
        } else {
          out = arred(o - dif);
          avisos.push('Acréscimo de ' + U.brl(-dif) + ' identificado pela diferença entre o total do pedido (' + U.brl(tg) + ') e o total dos produtos (' + U.brl(base) + '): lançado em outras despesas e rateado nos itens.');
        }
      }
    }
    const calc = arred(soma - desc + fre + out);
    if (tg > 0 && !perto(calc, tg)) avisos.push('O total calculado (' + U.brl(calc) + ') difere do total do documento (' + U.brl(tg) + '). Confira desconto, frete e despesas.');
    return { desconto: desc || '', frete: fre || '', outras: out || '', totalDocumento: tg || '', avisos: avisos };
  }

  /**
   * Itens substituídos pela leitura do documento do fornecedor: cada item lido herda, do item antigo de descrição mais parecida,
   * os materiais da proposta avulsa que ele atende (avulsaItens) e, na mesma unidade, o material do cadastro.
   */
  function herdarVinculos(antigos, novos) {
    const ligados = (antigos || []).filter(function (x) { return Array.isArray(x.avulsaItens) && x.avulsaItens.length; });
    if (!ligados.length) return;
    const pares = [];
    ligados.forEach(function (v) {
      novos.forEach(function (n) { const nota = parecenca(v.descricao, n.descricao); if (nota >= LIMIAR) pares.push({ v: v, n: n, nota: nota }); });
    });
    const usadosV = [], usadosN = [];
    pares.sort(function (a, b) { return b.nota - a.nota; }).forEach(function (p) {
      if (usadosV.indexOf(p.v) >= 0 || usadosN.indexOf(p.n) >= 0) return;
      usadosV.push(p.v); usadosN.push(p.n);
      p.n.avulsaItens = p.v.avulsaItens.slice();
      if (!p.n.equipamentoId && p.v.equipamentoId && mesmaUnidade(p.n.unidade, p.v.unidade)) p.n.equipamentoId = p.v.equipamentoId;
    });
  }

  /** Aplica a leitura (local ou da IA) ao pedido: substitui os itens e completa os campos vazios. */
  function aplicarLeitura(c, lido, acrescentar) {
    const k = conciliar(lido);
    const antigos = c.itens || [];
    c.itens = (acrescentar ? c.itens : []).concat((lido.itens || []).map(function (it) { return novoItem(it); }));
    if (!acrescentar) herdarVinculos(antigos, c.itens);
    const f = lido.fornecedor || {};
    c.fornecedor = c.fornecedor || {};
    ['nome', 'cnpj', 'telefone', 'cidade'].forEach(function (x) { if (!c.fornecedor[x] && f[x]) c.fornecedor[x] = f[x]; });
    if (!c.docFornecedor && lido.docFornecedor) c.docFornecedor = lido.docFornecedor;
    if (lido.data) c.data = lido.data;
    ['vendedor', 'condicao', 'prazoEntrega'].forEach(function (x) { if (!c[x] && lido[x]) c[x] = lido[x]; });
    if (!acrescentar) { c.desconto = k.desconto; c.frete = k.frete; c.outras = k.outras; c.totalDocumento = k.totalDocumento; }
    // itens substituídos: a conferência do recebimento feita com os itens antigos não vale mais
    if (!acrescentar && Array.isArray(c.entregas) && c.entregas.length) {
      c.entregas = [];
      k.avisos.push('Os itens foram substituídos pela nova leitura: a conferência do recebimento foi apagada — registre as entregas de novo.');
    }
    return k.avisos.concat(lido.avisos || []);
  }

  /* ------------------------------------------------------------ cadastro de materiais */

  function palavras(s) { return semAcento(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); }

  /** Semelhança entre descrições (Dice das palavras; prefixos com 5+ letras contam: condulet × condulete). */
  function semelhanca(a, b) {
    const pa = palavras(a), pb = palavras(b);
    if (!pa.length || !pb.length) return 0;
    const usadas = {};
    let comum = 0;
    pa.forEach(function (w) {
      const j = pb.findIndex(function (x, k) { return !usadas[k] && (x === w || (Math.min(x.length, w.length) >= 5 && (x.indexOf(w) === 0 || w.indexOf(x) === 0))); });
      if (j >= 0) { usadas[j] = true; comum++; }
    });
    return 2 * comum / (pa.length + pb.length);
  }

  const VAZIAS = ['de', 'da', 'do', 'das', 'dos', 'p', 'para', 'com', 'c', 'e', 'x', 'em', 'ou'];
  function termos(s) {
    return semAcento(s).replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
      .filter(function (w) { return w && VAZIAS.indexOf(w) < 0; });
  }

  /**
   * Quanto a descrição curta do fornecedor ("TUBO COBRE FLEXIVEL 1/4 ROLO 15M") corresponde à do cadastro, longa: palavras da menor
   * presentes na maior (prefixos de 5+ letras contam) × números da que tem menos números presentes na outra (1/4 × 1/2, 16 A × 20 A,
   * R-410A × R-32 não se confundem). 0 a 1.
   */
  function parecenca(a, b) {
    const ta = termos(a), tb = termos(b);
    const num = function (w) { return /^\d+$/.test(w); };
    // letras soltas (R de R-410A, A de 16 A) não contam como palavra: o número ao lado é que distingue
    const pa = ta.filter(function (w) { return !num(w) && w.length > 1; }), pb = tb.filter(function (w) { return !num(w) && w.length > 1; });
    const na = ta.filter(num), nb = tb.filter(num);
    if (!pa.length || !pb.length) return 0;
    const curta = pa.length <= pb.length ? pa : pb, longa = curta === pa ? pb : pa;
    const usadas = {};
    let comum = 0;
    curta.forEach(function (w) {
      const j = longa.findIndex(function (x, k) { return !usadas[k] && (x === w || (Math.min(x.length, w.length) >= 5 && (x.indexOf(w) === 0 || w.indexOf(x) === 0))); });
      if (j >= 0) { usadas[j] = true; comum++; }
    });
    let fator = 1;
    if (na.length && nb.length) {
      const base = na.length <= nb.length ? na : nb, outra = (base === na ? nb : na).slice();
      let achou = 0;
      base.forEach(function (n) { const j = outra.indexOf(n); if (j >= 0) { achou++; outra.splice(j, 1); } });
      fator = achou / base.length;
    } else if (na.length || nb.length) fator = 0.7;
    return comum / curta.length * fator;
  }

  const LIMIAR = 0.35; // parecença mínima para ligar a descrição do fornecedor ao material da proposta (a tela pede conferência)

  // materiais do cadastro que recebem custo de compra: Materiais e acessórios e Materiais e insumos de refrigeração
  const TIPOS_MATERIAL = ['material', 'refrigeracao'];
  function materiais(equipamentos) { return (equipamentos || []).filter(function (e) { return TIPOS_MATERIAL.indexOf(e.tipo) >= 0; }); }

  /** Material do cadastro que corresponde ao item: o já vinculado, o mesmo código do fornecedor, a mesma descrição ou a mais parecida. */
  function sugerir(it, c, equipamentos) {
    const mats = materiais(equipamentos);
    if (it.equipamentoId) { const e = mats.find(function (x) { return x.id === it.equipamentoId; }); if (e) return { eq: e, nota: 1 }; }
    const forn = semAcento(c && c.fornecedor && c.fornecedor.nome).trim();
    if (it.codigo && forn) {
      const e = mats.find(function (x) { return x.codigoFornecedor && String(x.codigoFornecedor) === String(it.codigo) && semAcento(x.fornecedor).trim() === forn; });
      if (e) return { eq: e, nota: 1 };
    }
    let melhor = null;
    mats.forEach(function (e) {
      const nota = semelhanca(it.descricao, e.descricao);
      if (!melhor || nota > melhor.nota) melhor = { eq: e, nota: nota };
    });
    return melhor && melhor.nota >= 0.75 ? melhor : null;
  }

  /**
   * Registros do cadastro de materiais para os itens escolhidos. escolhas: [{item, destino: 'novo' | id do material}].
   * o: {ratear (padrão true), atualizarPreco, infraCA}. Vincula cada item ao material (item.equipamentoId). A escolha pode trazer
   * custo e qtd já na unidade do cadastro (cotação de rolo para material em metros): valem no lugar dos do item.
   */
  function paraCadastro(c, escolhas, equipamentos, o) {
    o = o || {};
    const regs = {}, ordem = [];
    let novos = 0, atualizados = 0;
    (escolhas || []).forEach(function (es) {
      const it = es.item;
      if (!es.destino || !it) return;
      const custo = U.num(es.custo) > 0 ? arred(U.num(es.custo), 4) : custoUnitario(c, it, o.ratear !== false);
      const un = es.unidade || unidade(it.unidade) || it.unidade || 'un';
      let reg;
      if (es.destino === 'novo') {
        reg = {
          id: U.uid(), tipo: 'material', uso: 'ambas', ativo: true, descricao: String(it.descricao || '').trim(), fabricante: it.marca || '',
          unidade: un, regra: 'fixa', fator: 1, aplicaEm: 'ambos', garantia: 'Conforme fabricante', preco: arred(custo), autoIncluir: false, infraCA: !!o.infraCA
        };
        novos++;
      } else {
        reg = regs[es.destino];
        if (!reg) {
          const e = materiais(equipamentos).find(function (x) { return x.id === es.destino; });
          if (!e) return;
          reg = U.clone(e);
          atualizados++;
        }
        if (o.atualizarPreco) reg.preco = arred(custo);
        if (!reg.fabricante && it.marca) reg.fabricante = it.marca;
      }
      reg.custo = custo;
      reg.custoEm = c.data || U.todayISO();
      reg.custoAtualizadoEm = new Date().toISOString(); // as propostas em aberto acompanham o custo novo ao serem abertas
      reg.fornecedor = (c.fornecedor && c.fornecedor.nome) || reg.fornecedor || '';
      if (it.codigo) reg.codigoFornecedor = it.codigo;
      const hist = { compraId: c.id || '', numero: c.numero || '', data: c.data || '', fornecedor: reg.fornecedor, custo: custo, qtd: U.num(es.qtd) > 0 ? U.num(es.qtd) : U.numOr(it.qtd, 0), unidade: un };
      reg.compras = [hist].concat((reg.compras || []).filter(function (x) { return !hist.compraId || x.compraId !== hist.compraId; })).slice(0, 10);
      if (!es.unidade || mesmaUnidade(es.unidade, it.unidade)) it.equipamentoId = reg.id;
      if (!regs[reg.id]) { regs[reg.id] = reg; ordem.push(reg.id); }
    });
    return { registros: ordem.map(function (id) { return regs[id]; }), novos: novos, atualizados: atualizados };
  }

  /* ------------------------------------------------------------ conferência do recebimento */

  /**
   * Entrega do fornecedor (um recebimento, com a nota): qtd[itemId] = quantidade que chegou do item pedido;
   * trocas[itemId] = {descricao, qtd, status: '' (aguardando) | 'aceita' (fica no lugar do pedido) | 'devolvida'} — veio outro item
   * no lugar; extras = [{descricao, qtd, unidade, status: '' | 'aceito' | 'devolvido'}] — veio sem ter sido pedido.
   */
  function novaEntrega() { return { id: 'en-' + U.uid(), data: U.todayISO(), nf: '', obs: '', qtd: {}, trocas: {}, extras: [] }; }

  const SIT_ITEM = {
    ok: { label: 'Completo', cor: 'ok' }, falta: { label: 'Faltando', cor: 'erro' }, parcial: { label: 'Parcial', cor: 'ambar' },
    troca: { label: 'Veio trocado', cor: 'ambar' }, amais: { label: 'Veio a mais', cor: 'azul' }, aguardando: { label: 'Aguardando', cor: 'cinza' }
  };

  /**
   * Conferência do pedido com as entregas: por item, o pedido, o recebido (as entregas e as trocas aceitas), a falta (e o seu valor,
   * pelo custo com o rateio), o que veio a mais e as trocas aguardando solução; e os itens que vieram sem ter sido pedidos.
   * completo: tudo chegou certo; pendente: há falta, troca ou item não pedido aguardando solução.
   */
  function conferencia(c) {
    const ent = Array.isArray(c.entregas) ? c.entregas : [];
    const itens = (c.itens || []).filter(function (it) { return String(it.descricao || '').trim() && U.numOr(it.qtd, 0) > 0; });
    const linhas = itens.map(function (it) {
      const ped = U.numOr(it.qtd, 0), trocas = [];
      let rec = 0;
      ent.forEach(function (e) {
        rec += U.numOr(e.qtd && e.qtd[it.id], 0);
        const tr = e.trocas && e.trocas[it.id];
        if (tr && (String(tr.descricao || '').trim() || U.numOr(tr.qtd, 0) > 0)) {
          const q = U.numOr(tr.qtd, 0);
          if (tr.status === 'aceita') rec += q;
          else if (tr.status !== 'devolvida') trocas.push({ entregaId: e.id, data: e.data, nf: e.nf, descricao: String(tr.descricao || '').trim(), qtd: q });
        }
      });
      rec = arred(rec, 4);
      const falta = Math.max(0, arred(ped - rec, 4)), aMais = Math.max(0, arred(rec - ped, 4));
      const situacao = !ent.length ? 'aguardando' : (trocas.length ? 'troca' : (falta > 0 ? (rec > 0 ? 'parcial' : 'falta') : (aMais > 0 ? 'amais' : 'ok')));
      return { item: it, pedido: ped, recebido: rec, falta: falta, aMais: aMais, trocas: trocas, situacao: situacao, valorFalta: arred(falta * rateio(c, it).custoUnit) };
    });
    const extras = [];
    ent.forEach(function (e) {
      (e.extras || []).forEach(function (x, i) {
        if (!String(x.descricao || '').trim() && !(U.numOr(x.qtd, 0) > 0)) return;
        extras.push({ entregaId: e.id, indice: i, data: e.data, nf: e.nf, descricao: String(x.descricao || '').trim(), qtd: U.numOr(x.qtd, 0), unidade: x.unidade || 'un', status: x.status || '' });
      });
    });
    const conta = function (sit) { return linhas.filter(function (l) { return l.situacao === sit; }).length; };
    const r = {
      linhas: linhas, extras: extras, entregas: ent.length,
      ok: conta('ok'), faltando: conta('falta') + conta('parcial'), trocas: conta('troca'), aMais: conta('amais'),
      extrasPendentes: extras.filter(function (x) { return !x.status; }).length,
      valorFalta: arred(linhas.reduce(function (s, l) { return s + l.valorFalta; }, 0))
    };
    r.completo = ent.length > 0 && linhas.length > 0 && linhas.every(function (l) { return l.situacao === 'ok' || l.situacao === 'amais'; }) && !r.extrasPendentes;
    r.pendente = ent.length > 0 && !r.completo;
    return r;
  }

  /** Situação do pedido pela conferência: recebido (tudo certo) ou recebido com pendência; sem entrega, a que estiver. */
  function situacaoRecebimento(c) {
    const k = conferencia(c);
    if (!k.entregas) return c.situacao;
    return k.completo ? 'recebido' : 'pendencia';
  }

  /** Texto das divergências para o fornecedor (WhatsApp ou e-mail): faltas, trocas, a mais e itens não pedidos. */
  function textoDivergencias(c, empresa) {
    const k = conferencia(c);
    const q = function (n, un) { return U.fmtSmart(n, 3) + ' ' + (un || 'un'); };
    const nome = function (it) { return String(it.descricao || '').trim() + (it.codigo ? ' (cód. ' + it.codigo + ')' : ''); };
    const l = [];
    k.linhas.forEach(function (x) {
      x.trocas.forEach(function (t) { l.push('• TROCADO: pedimos ' + q(x.pedido, x.item.unidade) + ' de ' + nome(x.item) + ' e veio ' + (t.qtd ? q(t.qtd, x.item.unidade) + ' de ' : '') + (t.descricao || 'outro item') + '.'); });
      if (x.falta > 0) l.push('• FALTOU: ' + q(x.falta, x.item.unidade) + ' de ' + nome(x.item) + (x.recebido > 0 ? ' (chegaram ' + q(x.recebido, x.item.unidade) + ' de ' + q(x.pedido, x.item.unidade) + ')' : '') + '.');
      if (x.aMais > 0) l.push('• VEIO A MAIS: ' + q(x.aMais, x.item.unidade) + ' de ' + nome(x.item) + ' (pedimos ' + q(x.pedido, x.item.unidade) + ').');
    });
    k.extras.filter(function (x) { return !x.status; }).forEach(function (x) { l.push('• NÃO PEDIDO: ' + q(x.qtd, x.unidade) + ' de ' + (x.descricao || 'item sem descrição') + '.'); });
    if (!l.length) return '';
    const emp = empresa || {};
    return 'Olá! Conferimos o recebimento do pedido ' + (c.numero || '') + (c.docFornecedor ? ' (seu orçamento/pedido ' + c.docFornecedor + ')' : '') +
      (emp.nomeCurto || emp.razao ? ' da ' + (emp.nomeCurto || emp.razao) : '') + ' e encontramos estas divergências:\n\n' + l.join('\n') +
      '\n\nPor favor, providencie o envio do que falta e a troca dos itens errados, ou o ajuste da nota fiscal. Obrigado!';
  }


  /* ------------------------------------------------------------ cotação dos materiais da proposta avulsa */

  /**
   * Cotação (pedido na situação "cotação") dos materiais utilizados na proposta avulsa, sem preço, para o fornecedor cotar: uma linha
   * por material — o mesmo material em mais de uma linha da proposta (dois splits) vira uma linha só, com as quantidades somadas.
   * Cada linha guarda os materiais da proposta que ela atende (avulsaItens), para a volta dos preços.
   */
  function deAvulsa(a, equipamentos) {
    const c = nova();
    c.avulsaId = (a && a.id) || '';
    c.numeroAvulsa = (a && a.numero) || '';
    const eqs = {};
    (equipamentos || []).forEach(function (e) { eqs[e.id] = e; });
    const por = {};
    ((a && a.materiais) || []).forEach(function (m) {
      const desc = String(m.descricao || '').trim(), q = U.numOr(m.qtd, 0);
      if (!desc || !(q > 0)) return;
      const un = unidade(m.unidade) || m.unidade || 'un';
      const e = m.equipamentoId ? eqs[m.equipamentoId] : null;
      const chave = (e ? 'e:' + e.id : 'd:' + semAcento(desc).replace(/\s+/g, ' ')) + '|' + un;
      let it = por[chave];
      if (!it) {
        it = por[chave] = novoItem({ descricao: desc, marca: (e && e.fabricante) || '', unidade: un, qtd: 0, equipamentoId: e ? e.id : '', avulsaItens: [] });
        c.itens.push(it);
      }
      it.qtd = arred(U.numOr(it.qtd, 0) + q, 3);
      if (m.id && it.avulsaItens.indexOf(m.id) < 0) it.avulsaItens.push(m.id);
    });
    return c;
  }

  // como cada unidade da proposta aparece na descrição do fornecedor ("rolo 15 m", "cx c/ 100 un", "cilindro 11,3 kg")
  const UN_TEXTO = { m: 'm|mt|mts|metros?', kg: 'kg|quilos?', un: 'un|und|unid|unidades?|pcs?|pecas?', 'pç': 'un|und|unid|unidades?|pcs?|pecas?', L: 'l|lt|litros?', 'm²': 'm2|m²' };

  /**
   * Quantas unidades da proposta vêm em uma unidade da cotação: 1 rl de "tubo de cobre 1/4 rolo 15 m" = 15 m; 1 cx "c/ 100 un" = 100 un.
   * 1 nas unidades iguais; 0 quando a descrição não diz.
   */
  function conversao(it, unAvulsa) {
    if (mesmaUnidade(it && it.unidade, unAvulsa)) return 1;
    const ua = unidade(unAvulsa) || unAvulsa || 'un';
    const tk = UN_TEXTO[ua];
    if (!tk) return 0;
    const x = new RegExp('(?:^|[^0-9a-z.,])(\\d+(?:[.,]\\d+)?)\\s*(?:' + tk + ')(?![a-z0-9²])').exec(semAcento(it && it.descricao));
    const n = x ? Number(x[1].replace(',', '.')) : 0;
    return n > 0 ? n : 0;
  }

  /**
   * Cotação recebida → materiais da proposta avulsa. Para cada material da proposta: o item da cotação que o atende (o escolhido em
   * o.escolhas[material]; senão o ligado na criação da cotação, o mesmo material do cadastro ou a descrição mais parecida), a
   * conversão de unidade (o.fatores[material] ou a lida na descrição), o custo de aquisição na unidade da proposta (com o rateio do
   * desconto, do frete e das outras despesas, salvo o.ratear === false) e o novo preço = custo × (1 + o.margem %).
   */
  function cotacaoAvulsa(c, a, o) {
    o = o || {};
    const escolhas = o.escolhas || {}, fatores = o.fatores || {};
    const margem = U.numOr(o.margem, 0);
    const itens = (c.itens || []).filter(function (it) { return String(it.descricao || '').trim(); });
    const linhas = ((a && a.materiais) || []).filter(function (m) { return String(m.descricao || '').trim(); }).map(function (m) {
      let it = null, como = '';
      if (Object.prototype.hasOwnProperty.call(escolhas, m.id)) {
        it = itens.find(function (x) { return x.id === escolhas[m.id]; }) || null;
        como = it ? 'escolhido' : '';
      } else {
        it = itens.find(function (x) { return m.id && (x.avulsaItens || []).indexOf(m.id) >= 0; }) || null;
        if (it) como = 'vinculado';
        if (!it && m.equipamentoId) { it = itens.find(function (x) { return x.equipamentoId === m.equipamentoId; }) || null; if (it) como = 'cadastro'; }
        if (!it) {
          let melhor = null;
          itens.forEach(function (x) { const n = parecenca(m.descricao, x.descricao); if (n >= LIMIAR && (!melhor || n > melhor.n)) melhor = { x: x, n: n }; });
          if (melhor) { it = melhor.x; como = 'parecido'; }
        }
      }
      const l = { m: m, it: it, como: como, fator: 0, custoCotado: 0, custo: 0, preco: 0, precoAtual: U.numOr(m.precoUnit, 0), aplicar: false, aviso: '' };
      if (!it) { l.aviso = Object.prototype.hasOwnProperty.call(escolhas, m.id) ? 'Não atualizar.' : 'Sem item correspondente na cotação.'; return l; }
      if (!(totalItem(it) > 0 && U.numOr(it.qtd, 0) > 0)) { l.aviso = 'Item sem preço na cotação.'; return l; }
      l.custoCotado = custoUnitario(c, it, o.ratear !== false);
      const f = U.num(fatores[m.id]);
      l.fator = f > 0 ? f : conversao(it, m.unidade);
      if (!(l.fator > 0)) { l.aviso = 'Unidades diferentes (' + (it.unidade || 'un') + ' na cotação, ' + (m.unidade || 'un') + ' na proposta): informe a conversão.'; return l; }
      l.custo = arred(l.custoCotado / l.fator, 4);
      l.preco = arred(l.custo * (1 + margem / 100), 2);
      l.aplicar = l.preco > 0;
      return l;
    });
    const r = { linhas: linhas, margem: margem, n: 0, custoTotal: 0, totalAtual: 0, totalNovo: 0, semPreco: 0 };
    linhas.forEach(function (l) {
      const q = U.numOr(l.m.qtd, 0);
      r.totalAtual += q * l.precoAtual;
      r.totalNovo += q * (l.aplicar ? l.preco : l.precoAtual);
      if (l.aplicar) { r.n++; r.custoTotal += q * l.custo; } else r.semPreco++;
    });
    r.custoTotal = arred(r.custoTotal); r.totalAtual = arred(r.totalAtual); r.totalNovo = arred(r.totalNovo);
    r.lucro = arred(linhas.reduce(function (s, l) { return s + (l.aplicar ? U.numOr(l.m.qtd, 0) * (l.preco - l.custo) : 0); }, 0));
    return r;
  }

  /**
   * Grava nos materiais da proposta avulsa o custo, o preço e a cotação de origem das linhas de cotacaoAvulsa, e liga cada item da
   * cotação aos materiais que ele atende (a próxima cotação do mesmo pedido acha os pares). Devolve quantos materiais mudaram.
   */
  function aplicarCotacao(c, a, r) {
    let n = 0;
    r.linhas.forEach(function (l) {
      if (!l.aplicar) return;
      l.m.custo = l.custo;
      l.m.precoUnit = l.preco;
      l.m.cotacao = { compraId: c.id || '', numero: c.numero || '', fornecedor: (c.fornecedor && c.fornecedor.nome) || '', data: c.data || '', margem: r.margem };
      if (l.m.id) {
        (c.itens || []).forEach(function (x) { if (x !== l.it && Array.isArray(x.avulsaItens)) x.avulsaItens = x.avulsaItens.filter(function (id) { return id !== l.m.id; }); });
        if (!Array.isArray(l.it.avulsaItens)) l.it.avulsaItens = [];
        if (l.it.avulsaItens.indexOf(l.m.id) < 0) l.it.avulsaItens.push(l.m.id);
      }
      if (!l.it.equipamentoId && l.m.equipamentoId && l.fator === 1) l.it.equipamentoId = l.m.equipamentoId;
      n++;
    });
    a.margemMateriais = r.margem;
    if (n) c.avulsaAtualizadaEm = U.todayISO();
    return n;
  }

  /**
   * Escolhas para paraCadastro com o custo da cotação na unidade do material do cadastro: só as linhas aplicadas cujo material é do
   * cadastro (Materiais e acessórios ou de refrigeração) na mesma unidade da proposta.
   */
  function escolhasCadastro(r, equipamentos) {
    const mats = materiais(equipamentos), vistos = {};
    const out = [];
    r.linhas.forEach(function (l) {
      if (!l.aplicar || !l.m.equipamentoId || vistos[l.m.equipamentoId]) return;
      const e = mats.find(function (x) { return x.id === l.m.equipamentoId; });
      const um = unidade(l.m.unidade) || l.m.unidade || 'un';
      if (!e || !mesmaUnidade(e.unidade, l.m.unidade)) return;
      vistos[e.id] = true;
      out.push({ item: l.it, destino: e.id, custo: l.custo, qtd: arred(U.numOr(l.it.qtd, 0) * l.fator, 3), unidade: um });
    });
    return out;
  }

  /** Mensagem de pedido de cotação para o fornecedor (WhatsApp): os itens com as quantidades e o que informar. */
  function textoCotacao(c, empresa) {
    const itens = (c.itens || []).filter(function (it) { return String(it.descricao || '').trim() && U.numOr(it.qtd, 0) > 0; });
    if (!itens.length) return '';
    const emp = empresa || {}, nome = emp.nomeCurto || emp.razao;
    return 'Olá! Solicitamos a cotação dos itens abaixo (cotação ' + (c.numero || '') + (nome ? ' — ' + nome : '') + '):\n\n' +
      itens.map(function (it, i) {
        return (i + 1) + '. ' + U.fmtSmart(U.numOr(it.qtd, 0), 3) + ' ' + (it.unidade || 'un') + ' — ' + String(it.descricao).trim() + (it.marca ? ' (' + it.marca + ')' : '');
      }).join('\n') +
      '\n\nPor favor, informe o preço unitário de cada item, o frete, a condição de pagamento, o prazo de entrega e a validade da cotação. Obrigado!';
  }

  function rotulo(id) { return (SITUACOES.find(function (s) { return s.id === id; }) || SITUACOES[0]).label; }

  /* ------------------------------------------------------------ lista suspensa: cadastro, itens já comprados e fornecedores */

  const ROT_TIPO = { modulo: 'Módulo FV', inversor: 'Inversor', micro: 'Microinversor', hibrido: 'Inversor híbrido', bateria: 'Bateria', bess: 'BESS', estrutura: 'Estrutura',
    material: 'Material', refrigeracao: 'Refrigeração' };
  const chaveTexto = function (t) { return semAcento(t).replace(/\s+/g, ' ').trim(); };

  /** Descrição do equipamento para o pedido (curta, como o fornecedor vende). */
  function descricaoCompra(e) {
    if (!e) return '';
    const fm = [e.fabricante, e.modelo].filter(Boolean).join(' ');
    const pot = U.num(e.potencia) > 0 ? U.fmtSmart(U.num(e.potencia), 2) : '';
    if (e.tipo === 'modulo') return ['Módulo fotovoltaico', fm, pot ? pot + ' Wp' : ''].filter(Boolean).join(' ');
    if (e.tipo === 'inversor' || e.tipo === 'micro' || e.tipo === 'hibrido') {
      return [{ inversor: 'Inversor', micro: 'Microinversor', hibrido: 'Inversor híbrido' }[e.tipo], fm, pot ? pot + ' kW' : ''].filter(Boolean).join(' ');
    }
    if (e.tipo === 'bateria' || e.tipo === 'bess') {
      const kwh = U.num(e.energia) > 0 ? U.fmtSmart(U.num(e.energia), 2) + ' kWh' : '';
      return [e.tipo === 'bess' ? 'Sistema de armazenamento (BESS)' : 'Bateria', fm || e.descricao, kwh].filter(Boolean).join(' ');
    }
    return String(e.descricao || fm || '').trim();
  }

  /** Custo de compra do cadastro: o do último pedido lançado; sem ele, o preço do cadastro. */
  function custoCadastro(e) { return U.num(e && e.custo) > 0 ? U.num(e.custo) : U.numOr(e && e.preco, 0); }

  /**
   * Opções da lista suspensa dos itens: o cadastro de equipamentos e materiais (ativos) e os itens dos pedidos de compra anteriores
   * (o mais recente de cada; o ligado ao cadastro soma à opção do cadastro). Cada opção guarda o último preço e o código de cada fornecedor.
   * o: {ignorar: id do pedido aberto}.
   */
  function catalogo(equipamentos, compras, o) {
    o = o || {};
    const ops = [], porChave = {};
    const add = function (op) { ops.push(op); porChave[op.id] = op; return op; };
    (equipamentos || []).forEach(function (e) {
      if (e.ativo === false) return;
      const d = descricaoCompra(e);
      if (!d) return;
      add({ id: 'eq:' + e.id, equipamentoId: e.id, descricao: d, marca: e.fabricante || '', unidade: unidade(e.unidade) || e.unidade || 'un', preco: arred(custoCadastro(e), 4),
        tipo: ROT_TIPO[e.tipo] || 'Cadastro', cadastro: true, codigo: e.codigoFornecedor || '', fornecedorCodigo: chaveTexto(e.fornecedor), ultima: null, vezes: 0, porFornecedor: {} });
    });
    const porTexto = {};
    ops.forEach(function (op) { const k = chaveTexto(op.descricao) + '|' + unidadeBase(op.unidade); if (!porTexto[k]) porTexto[k] = op; });
    // pedidos do mais antigo para o mais recente: o último preço fica por cima
    (compras || []).filter(function (c) { return c && c.id !== o.ignorar && c.situacao !== 'cancelado' && !c.kitFechado; })
      .sort(function (a, b) { return String(a.data || '').localeCompare(String(b.data || '')) || String(a.numero || '').localeCompare(String(b.numero || '')); })
      .forEach(function (c) {
        const forn = String((c.fornecedor && c.fornecedor.nome) || '').trim();
        (c.itens || []).forEach(function (it) {
          const d = String(it.descricao || '').trim();
          if (!d) return;
          const un = unidade(it.unidade) || it.unidade || 'un';
          const kt = chaveTexto(d) + '|' + unidadeBase(un);
          let op = it.equipamentoId ? porChave['eq:' + it.equipamentoId] : null;
          if (op && !mesmaUnidade(un, op.unidade)) op = null; // comprado em outra unidade (rolo × metro): opção própria
          op = op || porTexto[kt];
          if (!op) {
            op = add({ id: 'tx:' + kt, equipamentoId: '', descricao: d, marca: it.marca || '', unidade: un, preco: 0, tipo: 'Comprado antes', cadastro: false, codigo: '', ultima: null, vezes: 0, porFornecedor: {} });
            porTexto[kt] = op;
          }
          const preco = U.num(it.preco) > 0 ? U.num(it.preco) : (U.num(it.qtd) > 0 ? totalItem(it) / U.num(it.qtd) : 0);
          op.vezes++;
          if (!op.marca && it.marca) op.marca = it.marca;
          if (preco > 0) {
            op.ultima = { data: c.data || '', fornecedor: forn, preco: arred(preco, 4), numero: c.numero || '', unidade: un };
            if (!op.cadastro || !(op.preco > 0)) op.preco = arred(preco, 4);
          }
          if (forn) op.porFornecedor[chaveTexto(forn)] = { preco: preco > 0 ? arred(preco, 4) : 0, codigo: it.codigo || '', data: c.data || '' };
        });
      });
    return ops;
  }

  /**
   * Busca na lista suspensa: todas as palavras digitadas na descrição, marca, código ou tipo (sem acento). Sem texto: os comprados
   * mais recentes primeiro e depois o cadastro. Até `limite` opções.
   */
  function buscarCatalogo(ops, termo, limite) {
    const pal = chaveTexto(termo).split(' ').filter(Boolean);
    const lista = (ops || []).map(function (op) {
      if (!pal.length) return { op: op, nota: 0 };
      const d = chaveTexto(op.descricao), resto = chaveTexto([op.marca, op.codigo, op.tipo].join(' '));
      let nota = 0;
      for (let i = 0; i < pal.length; i++) {
        const w = pal[i];
        if (d.indexOf(w) >= 0) nota += (d.indexOf(w) === 0 || d.indexOf(' ' + w) >= 0) ? 3 : 2;
        else if (resto.indexOf(w) >= 0) nota += 1;
        else return null;
      }
      return { op: op, nota: nota };
    }).filter(Boolean);
    lista.sort(function (a, b) {
      return (b.nota - a.nota) || (String((b.op.ultima || {}).data || '').localeCompare(String((a.op.ultima || {}).data || ''))) || (b.op.vezes - a.op.vezes) ||
        String(a.op.descricao).localeCompare(String(b.op.descricao), 'pt-BR');
    });
    return lista.slice(0, limite || 12).map(function (x) { return x.op; });
  }

  /** Campos do item do pedido pela opção escolhida, com o preço e o código do fornecedor do pedido quando já comprado dele. */
  function itemDoCatalogo(op, fornecedorNome, qtd) {
    const pf = op.porFornecedor && op.porFornecedor[chaveTexto(fornecedorNome)];
    const preco = pf && pf.preco > 0 ? pf.preco : (op.ultima && op.ultima.preco > 0 ? op.ultima.preco : U.numOr(op.preco, 0));
    const codigo = (pf && pf.codigo) || (op.codigo && op.fornecedorCodigo && op.fornecedorCodigo === chaveTexto(fornecedorNome) ? op.codigo : '');
    const q = U.num(qtd) > 0 ? U.num(qtd) : 1;
    return { descricao: op.descricao, marca: op.marca || '', unidade: op.unidade || 'un', equipamentoId: op.equipamentoId || '', codigo: codigo,
      qtd: q, preco: preco > 0 ? arred(preco, 4) : '', total: preco > 0 ? arred(q * preco) : '' };
  }

  /** Fornecedores dos pedidos anteriores (o cadastro mais recente de cada um) e os do cadastro de equipamentos e dos kits. */
  function fornecedores(compras, extras) {
    const m = {};
    (compras || []).slice().sort(function (a, b) { return String(a.data || '').localeCompare(String(b.data || '')); }).forEach(function (c) {
      const f = c && c.fornecedor;
      const nome = String((f && f.nome) || '').trim();
      if (!nome) return;
      const k = chaveTexto(nome);
      const ant = m[k] || { nome: nome, cnpj: '', telefone: '', cidade: '', vendedor: '', pedidos: 0, ultima: '' };
      ant.nome = nome; ant.pedidos++; ant.ultima = c.data || ant.ultima;
      ['cnpj', 'telefone', 'cidade'].forEach(function (x) { if (f[x]) ant[x] = f[x]; });
      if (c.vendedor) ant.vendedor = c.vendedor;
      m[k] = ant;
    });
    (extras || []).forEach(function (nome) {
      nome = String(nome || '').trim();
      const k = chaveTexto(nome);
      if (nome && !m[k]) m[k] = { nome: nome, cnpj: '', telefone: '', cidade: '', vendedor: '', pedidos: 0, ultima: '' };
    });
    return Object.keys(m).map(function (k) { return m[k]; });
  }

  function buscarFornecedor(lista, termo, limite) {
    const pal = chaveTexto(termo).split(' ').filter(Boolean);
    return (lista || []).filter(function (f) {
      const t = chaveTexto([f.nome, f.cnpj, f.cidade].join(' '));
      return pal.every(function (w) { return t.indexOf(w) >= 0; });
    }).sort(function (a, b) { return (b.pedidos - a.pedidos) || String(b.ultima).localeCompare(String(a.ultima)) || String(a.nome).localeCompare(String(b.nome), 'pt-BR'); })
      .slice(0, limite || 10);
  }

  /**
   * Itens da proposta aprovada para os pedidos de compra: os equipamentos do kit (módulos, inversores, estrutura, cabos…) e a lista de
   * materiais CA, com o custo do cadastro. jaPedido: o que já está nos pedidos e cotações desta proposta ou da obra (menos o pedido
   * aberto e os cancelados; o kit fechado cobre os equipamentos do kit). Devolve [{grupo, item, previsto, jaPedido, pedidos, falta}].
   */
  function itensDaProposta(p, ctx, compras, o) {
    o = o || {};
    if (!p) return [];
    const eqs = (ctx && ctx.equipamentos) || [];
    const porId = {};
    eqs.forEach(function (e) { porId[e.id] = e; });
    let r = null;
    try { r = App.Calc.calcular(U.clone(p), ctx); } catch (e) { r = null; }
    const linhas = [];
    ((r && r.itens) || []).forEach(function (x) {
      const q = U.num(x.qtd);
      if (!(q > 0)) return;
      const e = porId[x.equipamentoId];
      const preco = e ? custoCadastro(e) : U.numOr(x.precoUnit, 0);
      linhas.push({ grupo: 'Kit fotovoltaico', kit: true, item: novoItem({ descricao: e ? descricaoCompra(e) : String(x.descricao || ''), marca: (e && e.fabricante) || '', unidade: unidade(x.unidade) || x.unidade || 'un',
        equipamentoId: x.equipamentoId || '', qtd: q, preco: preco > 0 ? arred(preco, 4) : '', total: preco > 0 ? arred(q * preco) : '' }) });
    });
    if (App.Materiais) {
      App.Materiais.daProposta(p).forEach(function (m) {
        const q = U.num(m.qtdPrevista);
        if (!(q > 0)) return;
        const e = porId[m.equipamentoId];
        const preco = U.num(m.custo) > 0 ? U.num(m.custo) : custoCadastro(e);
        linhas.push({ grupo: 'Infraestrutura CA', kit: false, item: novoItem({ descricao: String(m.descricao || '').trim(), marca: (e && e.fabricante) || '', unidade: unidade(m.unidade) || m.unidade || 'un',
          equipamentoId: m.equipamentoId || '', qtd: q, preco: preco > 0 ? arred(preco, 4) : '', total: preco > 0 ? arred(q * preco) : '' }) });
      });
    }
    // o que já foi pedido para esta proposta ou obra
    const ligados = (compras || []).filter(function (c) {
      return c && c.id !== o.ignorar && c.situacao !== 'cancelado' && ((c.propostaId && c.propostaId === p.id) || (o.instalacaoId && c.instalacaoId === o.instalacaoId));
    });
    const kitPedido = ligados.find(function (c) { return c.kitId && c.kitFechado; });
    const mesmo = function (a, b) { return (a.equipamentoId && a.equipamentoId === b.equipamentoId) || (chaveTexto(a.descricao) && chaveTexto(a.descricao) === chaveTexto(b.descricao)); };
    return linhas.map(function (l) {
      let ja = 0;
      const nums = [];
      if (l.kit && kitPedido) { ja = U.num(l.item.qtd); nums.push((kitPedido.numero || '') + ' (kit)'); }
      else {
        ligados.forEach(function (c) {
          (c.itens || []).forEach(function (it) {
            if (!mesmo(it, l.item) || !(U.num(it.qtd) > 0)) return;
            ja += U.num(it.qtd);
            if (nums.indexOf(c.numero) < 0) nums.push(c.numero || '');
          });
        });
      }
      const falta = Math.max(0, arred(U.num(l.item.qtd) - ja, 4));
      return { grupo: l.grupo, item: l.item, previsto: U.num(l.item.qtd), jaPedido: arred(ja, 4), pedidos: nums.filter(Boolean), falta: falta };
    });
  }

  /** Acrescenta os itens escolhidos ao pedido: item igual (mesmo material ou descrição e unidade) soma à quantidade. Devolve quantos entraram. */
  function acrescentarItens(c, novos) {
    c.itens = (c.itens || []).filter(function (it) { return String(it.descricao || '').trim() || U.num(it.qtd) > 0 || U.num(it.preco) > 0; });
    let n = 0;
    (novos || []).forEach(function (nv) {
      if (!String(nv.descricao || '').trim() || !(U.num(nv.qtd) > 0)) return;
      const ex = c.itens.find(function (it) {
        return mesmaUnidade(it.unidade, nv.unidade) && ((nv.equipamentoId && it.equipamentoId === nv.equipamentoId) || chaveTexto(it.descricao) === chaveTexto(nv.descricao));
      });
      if (ex) {
        ex.qtd = arred(U.numOr(ex.qtd, 0) + U.num(nv.qtd), 4);
        if (!(U.num(ex.preco) > 0) && U.num(nv.preco) > 0) ex.preco = nv.preco;
        ex.total = U.num(ex.preco) > 0 ? arred(U.num(ex.qtd) * U.num(ex.preco)) : ex.total;
      } else c.itens.push(novoItem(Object.assign({}, nv, { id: 'it-' + U.uid() })));
      n++;
    });
    return n;
  }

  App.Compra = {
    SITUACOES: SITUACOES, nova: nova, novoItem: novoItem, totalItem: totalItem, totais: totais, custoUnitario: custoUnitario, rateio: rateio,
    unidade: unidade, numero: numero, lerLinhas: lerLinhas, conciliar: conciliar, aplicarLeitura: aplicarLeitura,
    semelhanca: semelhanca, sugerir: sugerir, paraCadastro: paraCadastro, rotulo: rotulo, semAcento: semAcento,
    novaEntrega: novaEntrega, conferencia: conferencia, situacaoRecebimento: situacaoRecebimento, textoDivergencias: textoDivergencias, SIT_ITEM: SIT_ITEM,
    materiais: materiais, parecenca: parecenca, mesmaUnidade: mesmaUnidade, deAvulsa: deAvulsa, conversao: conversao, cotacaoAvulsa: cotacaoAvulsa, aplicarCotacao: aplicarCotacao,
    escolhasCadastro: escolhasCadastro, textoCotacao: textoCotacao,
    descricaoCompra: descricaoCompra, catalogo: catalogo, buscarCatalogo: buscarCatalogo, itemDoCatalogo: itemDoCatalogo, fornecedores: fornecedores,
    buscarFornecedor: buscarFornecedor, itensDaProposta: itensDaProposta, acrescentarItens: acrescentarItens
  };
})(window.App);
