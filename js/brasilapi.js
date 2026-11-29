/*
 * BrasilAPI (brasilapi.com.br): serviços públicos gratuitos, sem chave, que respondem direto ao navegador —
 *  - CNPJ (dados abertos da Receita Federal): razão social, nome fantasia, situação cadastral, endereço, contato, CNAE, porte,
 *    Simples/MEI e sócios;
 *  - CEP v2: endereço com o código IBGE do município e as coordenadas aproximadas (quando há), consultado junto com o ViaCEP;
 *  - taxas do Banco Central: Selic, CDI e IPCA (12 meses), atualizadas uma vez por dia.
 * Só o número consultado (CNPJ ou CEP) é enviado — nenhum dado do cliente.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const B = {};
  B.BASE = 'https://brasilapi.com.br/api';
  B.VIACEP = 'https://viacep.com.br/ws/';

  const digitos = function (v) { return String(v == null ? '' : v).replace(/\D/g, ''); };
  B.digitos = digitos;

  /** GET com tempo limite: {ok, status, json}. Sem resposta: erro com a mensagem para o usuário. */
  async function pedir(url, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 15000) : null;
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctl ? ctl.signal : undefined });
      let json = null;
      try { json = await r.json(); } catch (e) { json = null; }
      return { ok: r.ok, status: r.status, json: json };
    } catch (e) {
      const off = typeof navigator !== 'undefined' && navigator.onLine === false;
      throw new Error(off ? 'O aparelho está sem internet.' : (e && e.name === 'AbortError' ? 'A consulta demorou demais; tente de novo.' : 'O serviço não respondeu agora; tente de novo em instantes.'));
    } finally { if (t) clearTimeout(t); }
  }
  B.pedir = pedir;

  /* ------------------------------------------------------------ formatação */

  // nomes da Receita vêm em maiúsculas: "AV REPUBLICA DO CHILE" → "Av Republica do Chile"
  const MINUSCULAS = ['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'a', 'o', 'à', 'ao'];
  B.titulo = function (s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ').split(' ').map(function (p, i) {
      if (!p) return p;
      if (i > 0 && MINUSCULAS.indexOf(p) >= 0) return p;
      if (/^(i{1,3}|iv|v|vi{0,3}|ix|x)$/.test(p)) return p.toUpperCase();
      return p.charAt(0).toUpperCase() + p.slice(1);
    }).join(' ');
  };
  B.fmtCnpj = function (v) { const d = digitos(v); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : String(v || ''); };
  B.fmtCep = function (v) { const d = digitos(v); return d.length === 8 ? d.replace(/^(\d{5})(\d{3})$/, '$1-$2') : String(v || ''); };
  B.fmtTelefone = function (v) {
    const d = digitos(v);
    if (d.length === 11) return d.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3');
    if (d.length === 10) return d.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3');
    return String(v || '').trim();
  };

  /** CNPJ com os dígitos verificadores certos. */
  B.cnpjValido = function (v) {
    const d = digitos(v);
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
    const dv = function (n) {
      const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      const s = pesos.reduce(function (a, p, i) { return a + p * Number(d[i]); }, 0) % 11;
      return s < 2 ? 0 : 11 - s;
    };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  };

  /* ------------------------------------------------------------ CNPJ */

  /** Resposta da BrasilAPI (Receita Federal) no formato do CRM. */
  B.normalizarCnpj = function (j) {
    j = j || {};
    const tipo = String(j.descricao_tipo_de_logradouro || '').trim(), logr = String(j.logradouro || '').trim();
    const endereco = B.titulo(tipo && logr.toUpperCase().indexOf(tipo.toUpperCase() + ' ') !== 0 ? tipo + ' ' + logr : logr);
    const situacao = String(j.descricao_situacao_cadastral || '').trim().toUpperCase();
    // CNAE com 7 dígitos (o zero da frente some no número: 600001 → 0600-0/01)
    const cnae = j.cnae_fiscal ? String(j.cnae_fiscal).padStart(7, '0').replace(/^(\d{4})(\d)(\d{2})$/, '$1-$2/$3') + (j.cnae_fiscal_descricao ? ' — ' + j.cnae_fiscal_descricao : '') : '';
    return {
      cnpj: B.fmtCnpj(j.cnpj), razao: String(j.razao_social || '').trim(), fantasia: String(j.nome_fantasia || '').trim(),
      situacao: situacao, ativa: situacao === 'ATIVA', dataSituacao: j.data_situacao_cadastral || '', motivo: String(j.descricao_motivo_situacao_cadastral || '').trim(),
      abertura: j.data_inicio_atividade || '', cnae: cnae, porte: String(j.porte || '').trim(), natureza: String(j.natureza_juridica || '').trim(),
      simples: j.opcao_pelo_simples === true, mei: j.opcao_pelo_mei === true,
      cep: B.fmtCep(j.cep), endereco: endereco, numero: String(j.numero || '').trim(), complemento: B.titulo(j.complemento),
      bairro: B.titulo(j.bairro), cidade: B.titulo(j.municipio), uf: String(j.uf || '').trim().toUpperCase(), ibge: j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : '',
      telefone: B.fmtTelefone(j.ddd_telefone_1), telefone2: B.fmtTelefone(j.ddd_telefone_2), email: String(j.email || '').trim().toLowerCase(),
      socios: (j.qsa || []).map(function (q) { return { nome: String(q.nome_socio || '').trim(), qualificacao: String(q.qualificacao_socio || '').trim() }; })
    };
  };

  /** Consulta o CNPJ (Receita Federal, pela BrasilAPI). Rejeita com a mensagem para o usuário. */
  B.cnpj = async function (v) {
    const d = digitos(v);
    if (d.length === 11) throw new Error('A consulta é para CNPJ (empresas); CPF não é consultado.');
    if (d.length !== 14) throw new Error('Informe o CNPJ com 14 dígitos.');
    if (!B.cnpjValido(d)) throw new Error('CNPJ inválido: os dígitos verificadores não conferem.');
    const r = await pedir(B.BASE + '/cnpj/v1/' + d, 20000);
    if (r.status === 404) throw new Error('CNPJ não encontrado na Receita Federal.');
    if (r.status === 429) throw new Error('Muitas consultas seguidas: aguarde um minuto e tente de novo.');
    if (!r.ok || !r.json) throw new Error('A consulta do CNPJ não respondeu agora (HTTP ' + r.status + '). Tente de novo em instantes.');
    return B.normalizarCnpj(r.json);
  };

  /** Resumo da consulta para mostrar e guardar no cadastro. */
  B.resumoCnpj = function (e) {
    return [e.situacao ? 'Situação na Receita: ' + e.situacao + (e.dataSituacao ? ' desde ' + U.dataBR(e.dataSituacao) : '') : '',
      e.abertura ? 'aberta em ' + U.dataBR(e.abertura) : '', e.porte, e.mei ? 'MEI' : (e.simples ? 'Simples Nacional' : ''), e.cnae ? 'CNAE ' + e.cnae : ''].filter(Boolean).join(' · ');
  };

  /**
   * Preenche um objeto com os dados do CNPJ: m = {campo do objeto: campo da consulta}. Campos vazios são preenchidos; os já
   * preenchidos com outro valor só com substituir = true. Devolve {preenchidos: [rótulos], diferentes: [{k, rot, atual, novo}]}.
   */
  B.aplicar = function (obj, dados, m, substituir) {
    const out = { preenchidos: [], diferentes: [] };
    Object.keys(m).forEach(function (k) {
      const spec = m[k], novo = String(typeof spec.v === 'function' ? spec.v(dados) : dados[spec.v] || '').trim();
      if (!novo) return;
      const atual = String(U.get(obj, k) == null ? '' : U.get(obj, k)).trim();
      if (atual === novo) return;
      if (atual && !substituir) { out.diferentes.push({ k: k, rot: spec.rot, atual: atual, novo: novo }); return; }
      U.set(obj, k, novo);
      out.preenchidos.push(spec.rot);
    });
    return out;
  };

  /**
   * Botão "🔎 CNPJ": consulta a Receita e preenche o objeto pelo mapa {chave: {rot, v (campo da consulta ou função)}}; campos já
   * preenchidos com outro valor só são trocados depois de confirmar. o: {alvo(): objeto, doc(): CNPJ digitado, mapa,
   * depois(dados, preenchidos)}.
   */
  B.botaoCnpj = function (o) {
    const UI = App.UI;
    const btn = U.h('button.btn.pequeno.btn-cnpj', {
      type: 'button', title: 'Preencher com os dados da Receita Federal (BrasilAPI — só o CNPJ é enviado)', onclick: async function () {
        btn.disabled = true;
        try {
          const e = await B.cnpj(o.doc());
          const alvo = o.alvo(), r = B.aplicar(alvo, e, o.mapa, false);
          if (r.diferentes.length && await UI.confirmar('Na Receita Federal: ' + r.diferentes.map(function (d) { return d.rot + ' = ' + d.novo + ' (hoje: ' + d.atual + ')'; }).join('; ') +
            '. Substituir pelos dados da Receita? Em Cancelar, só os campos vazios são preenchidos.', 'Substituir')) {
            const sub = {};
            r.diferentes.forEach(function (d) { sub[d.k] = o.mapa[d.k]; });
            r.preenchidos = r.preenchidos.concat(B.aplicar(alvo, e, sub, true).preenchidos);
          }
          if (o.depois) o.depois(e, r.preenchidos);
          const resumo = B.resumoCnpj(e);
          UI.toast((e.ativa ? '' : '⚠ Atenção: ') + (e.razao || e.cnpj) + ' — ' + resumo + '.' + (r.preenchidos.length ? ' Preenchido: ' + r.preenchidos.join(', ') + '.' : ' Os dados já conferem.'),
            e.ativa ? 'ok' : 'aviso', 10000);
        } catch (err) { UI.toast(err.message, 'erro', 8000); }
        btn.disabled = false;
      }
    }, '🔎 CNPJ');
    return btn;
  };

  /* ------------------------------------------------------------ CEP */

  /**
   * Endereço do CEP: ViaCEP e BrasilAPI (v2) consultados juntos — vale o endereço do ViaCEP e, sem ele, o da BrasilAPI; o código
   * IBGE de qualquer um e as coordenadas (aproximadas: o centro da rua ou do bairro) da BrasilAPI, quando há.
   * Devolve {cep, endereco, bairro, cidade, uf, ibge, lat, lon, fontes}.
   */
  B.cep = async function (v) {
    const d = digitos(v);
    if (d.length !== 8) throw new Error('Informe um CEP com 8 dígitos.');
    const rs = await Promise.all([
      pedir(B.VIACEP + d + '/json/', 10000).catch(function (e) { return { erro: e }; }),
      pedir(B.BASE + '/cep/v2/' + d, 12000).catch(function (e) { return { erro: e }; })
    ]);
    const via = rs[0].ok && rs[0].json && !rs[0].json.erro ? rs[0].json : null;
    const bra = rs[1].ok && rs[1].json && rs[1].json.cep ? rs[1].json : null;
    if (!via && !bra) {
      if (rs[0].erro && rs[1].erro) throw rs[0].erro;
      throw new Error('CEP não encontrado.');
    }
    const loc = bra && bra.location && bra.location.coordinates, lat = loc ? Number(loc.latitude) : NaN, lon = loc ? Number(loc.longitude) : NaN;
    const geoOk = isFinite(lat) && isFinite(lon) && lat !== 0 && lon !== 0 && lat > -35 && lat < 7 && lon > -75 && lon < -30;
    return {
      cep: B.fmtCep(d),
      endereco: (via && via.logradouro) || (bra && bra.street) || '',
      bairro: (via && via.bairro) || (bra && bra.neighborhood) || '',
      cidade: (via && via.localidade) || (bra && bra.city) || '',
      uf: (via && via.uf) || (bra && bra.state) || '',
      ibge: (via && via.ibge) || (bra && bra.ibge && bra.ibge.city) || '',
      lat: geoOk ? lat : null, lon: geoOk ? lon : null,
      fontes: [via ? 'ViaCEP' : '', bra ? 'BrasilAPI' : ''].filter(Boolean)
    };
  };

  const semAcento = function (x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); };
  /**
   * A Receita grava os nomes sem acento ("Corumba", "Republica"): com o endereço do CEP, os campos que são o mesmo nome (sem
   * contar acentos e maiúsculas) recebem a grafia do CEP. campos: {campo do objeto: campo do CEP}. Devolve os campos corrigidos.
   */
  B.acentuar = function (obj, r, campos) {
    const feitos = [];
    Object.keys(campos).forEach(function (k) {
      const novo = String(r[campos[k]] || '').trim(), atual = String(U.get(obj, k) || '').trim();
      if (novo && atual && atual !== novo && semAcento(atual) === semAcento(novo)) { U.set(obj, k, novo); feitos.push(k); }
    });
    return feitos;
  };

  /* ------------------------------------------------------------ taxas do Banco Central */

  /** Selic, CDI e IPCA (% a.a.) de hoje: {selic, cdi, ipca}. */
  B.taxas = async function () {
    const r = await pedir(B.BASE + '/taxas/v1', 12000);
    if (!r.ok || !Array.isArray(r.json)) throw new Error('As taxas do Banco Central não vieram agora (HTTP ' + r.status + ').');
    const v = function (nome) { const x = r.json.find(function (t) { return String(t.nome || '').toUpperCase() === nome; }); return x && isFinite(Number(x.valor)) ? Number(x.valor) : null; };
    const out = { selic: v('SELIC'), cdi: v('CDI'), ipca: v('IPCA') };
    if (!(out.selic > 0) && !(out.cdi > 0)) throw new Error('Resposta das taxas sem a Selic e o CDI.');
    return out;
  };

  /**
   * Comparativo de aplicações para a proposta (m: {selic, cdi, ipca} em % a.a.): CDI líquido do IR (15%, aplicação acima de
   * 2 anos) e poupança pela regra atual (Selic acima de 8,5%: 0,5% ao mês; senão, 70% da Selic) — as duas sem a TR.
   */
  B.comparativo = function (m) {
    const selic = Number(m && m.selic) || 0, cdi = Number(m && m.cdi) || selic;
    const poupanca = selic > 8.5 ? (Math.pow(1.005, 12) - 1) * 100 : selic * 0.7;
    return { selic: selic, cdi: cdi, cdiLiquido: cdi * 0.85, poupanca: poupanca, ipca: Number(m && m.ipca) || 0 };
  };

  const CHAVE_CONSULTA = 'crm.mercado.consulta';
  /**
   * Atualiza as taxas (uma vez a cada 12 h; forcar = agora): grava em Configurações (mercado) quando mudam ou a cada 7 dias e,
   * com "Atualizar a TMA pela Selic" ligado, a TMA das premissas acompanha a Selic. Devolve o mercado gravado (ou null).
   */
  B.atualizarMercado = async function (forcar) {
    const S = App.Store;
    if (!S) return null;
    let ultima = 0;
    try { ultima = Number(localStorage.getItem(CHAVE_CONSULTA)) || 0; } catch (e) { ultima = 0; }
    const atual = S.configBruta().mercado || null;
    if (!forcar && Date.now() - ultima < 12 * 3600e3) return atual;
    const t = await B.taxas();
    try { localStorage.setItem(CHAVE_CONSULTA, String(Date.now())); } catch (e) { /* sem armazenamento */ }
    const hoje = U.todayISO(), igual = atual && atual.selic === t.selic && atual.cdi === t.cdi && atual.ipca === t.ipca;
    const velho = !atual || !atual.data || (Date.parse(hoje) - Date.parse(atual.data)) > 7 * 86400e3;
    let m = atual;
    if (!igual || velho || forcar) {
      m = { selic: t.selic, cdi: t.cdi, ipca: t.ipca, data: hoje, fonte: 'Banco Central (BrasilAPI)' };
      S.salvarConfig('mercado', m);
    }
    // TMA pela Selic (padrão ligado): só grava quando muda
    const prem = S.configBruta().premissas || {};
    const auto = prem.tmaAuto !== undefined ? prem.tmaAuto !== false : !(App.DEFAULTS && App.DEFAULTS.premissas.tmaAuto === false);
    if (auto && t.selic > 0) {
      const tma = Math.round(t.selic * 100) / 10000;
      if (Math.abs((Number(prem.tma) || 0) - tma) > 1e-9 || prem.tmaNome !== 'SELIC') {
        S.salvarConfig('premissas', Object.assign({}, prem, { tma: tma, tmaNome: 'SELIC' }));
      }
    }
    return m;
  };

  App.BrasilAPI = B;
})(window.App);
