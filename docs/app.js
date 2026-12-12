// Tal Burguer: site de pedidos (funciona no GitHub Pages e no PC)
const $ = id => document.getElementById(id), R = reais, qtd = {};
let cupom = false;
const params = new URLSearchParams(location.search);
const c = params.get('c') || '';
if (c && c.endsWith('@c.us')) $('tel').value = c.split('@')[0].replace(/^55/, '');

// ---------- cardápio ----------
function card(i, foto) {
  return `<div class="item">${foto ? `<img src="${i.img}" alt="">` : ''}<div class="i"><b>${i.nome}</b>${i.desc ? `<small>${i.desc}</small>` : ''}<span class="preco">${R(i.preco)}</span></div><div class="q"><button data-id="${i.id}" data-d="-1">−</button><span id="q_${i.id}">0</span><button data-id="${i.id}" data-d="1">+</button></div></div>`;
}
$('lanches').innerHTML = CFG.lanches.map(i => card(i, 1)).join('');
$('bebidas').innerHTML = CFG.bebidas.map(i => card(i, 0)).join('');
document.addEventListener('click', e => {
  const b = e.target.closest('[data-d]'); if (!b) return;
  const id = b.dataset.id; qtd[id] = Math.max(0, (qtd[id] || 0) + +b.dataset.d); $('q_' + id).textContent = qtd[id]; calc();
});
for (const k in CFG.cidades) $('cidade').add(new Option(k, k));
function bairro() {
  const ind = $('cidade').value === 'Indaial';
  $('bairroBox').innerHTML = ind ? `<select id="bairro"><option value="">Escolha...</option>${CFG.bairrosPerto.map(b => `<option>${b}</option>`).join('')}<option value="outro">Outro bairro</option></select><input id="bairroOutro" placeholder="Qual bairro?" style="display:none;margin-top:6px">` : '<input id="bairro">';
  const s = $('bairro'); s.onchange = s.oninput = () => { if ($('bairroOutro')) $('bairroOutro').style.display = s.value === 'outro' ? 'block' : 'none'; calc(); };
  if ($('bairroOutro')) $('bairroOutro').oninput = calc;
  calc();
}
$('cidade').onchange = bairro;
$('pags').innerHTML = Object.entries(CFG.pagamentos).map(([k, v]) => `<label class="op"><input type="radio" name="pag" value="${k}">${v}</label>`).join('');
const pag = () => (document.querySelector('[name=pag]:checked') || {}).value;
$('pags').onchange = () => { const p = pag(); $('trocoBox').style.display = p === 'dinheiro' ? 'block' : 'none'; $('pixBox').style.display = CFG.online.includes(p) ? 'block' : 'none'; };
const bairroVal = () => { const s = $('bairro'); if (!s) return ''; return s.value === 'outro' ? $('bairroOutro').value.trim() : s.value; };
$('aplicar').onclick = () => {
  cupom = cupomValido($('cupom').value);
  if (!cupom) { $('cupomMsg').className = 'msg err'; $('cupomMsg').textContent = 'Cupom inválido'; }
  calc();
};
const dados = () => ({ itens: qtd, cupom: cupom ? $('cupom').value : '', nome: $('nome').value.trim(), tel: $('tel').value.trim(), cidade: $('cidade').value, bairro: bairroVal(), rua: $('rua').value.trim(), ref: $('ref').value.trim(), obs: $('obs').value.trim(), pag: pag(), troco: $('troco').value, c });
function calc() {
  const k = calcularPedido(dados()), cp = CFG.cupom;
  if (cupom) {
    $('cupomMsg').className = 'msg ok';
    $('cupomMsg').textContent = k.desconto ? `✅ Cupom aplicado: ${R(k.desconto)} de desconto!` + (k.lanches % cp.cadaLanches ? '' : ` Mais ${cp.cadaLanches} lanches = mais ${R(cp.desconto)}.`)
      : `✅ Cupom válido: peça ${cp.cadaLanches} lanches para ganhar ${R(cp.desconto)} de desconto.`;
  }
  $('vSub').textContent = R(k.subtotal); $('lDesc').style.display = k.desconto ? 'flex' : 'none'; $('vDesc').textContent = '-' + R(k.desconto);
  $('vFrete').textContent = k.frete === undefined ? 'escolha a cidade' : R(k.frete); $('vTot').textContent = R(k.total);
}
bairro();

// ---------- acha o PC da loja (alarme + robô), se estiver ligado ----------
const comTempo = (url, op = {}, ms = 5000) => { const a = new AbortController(); setTimeout(() => a.abort(), ms); return fetch(url, { ...op, signal: a.signal }); };
async function acharPC() {
  const tenta = async u => { try { const r = await comTempo(u + '/ping', {}, 4000); return r.ok ? u : ''; } catch { return ''; } };
  if (!location.hostname.endsWith('github.io')) return tenta(location.origin); // aberto direto do PC/túnel
  try {
    const r = await comTempo(`https://api.github.com/repos/${CFG.repo}/contents/docs/pc.json?t=${Date.now()}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
    const j = await r.json();
    return j.url ? tenta(j.url) : '';
  } catch { return ''; }
}

// ---------- link de pagamento InfinitePay ----------
async function gerarLink(d, k, nsu, pc) {
  const items = [];
  // desconto do cupom sai do preço dos lanches (a InfinitePay não aceita item negativo)
  let resto = Math.round(k.desconto * 100);
  for (const [id, q] of Object.entries(k.qtd)) {
    const cheio = Math.round(k.ITENS[id].preco * 100), lanche = CFG.lanches.some(l => l.id === id);
    for (let u = 0; u < q; u++) {
      const corte = lanche ? Math.min(resto, Math.round(CFG.cupom.desconto / CFG.cupom.cadaLanches * 100), cheio - 100) : 0; resto -= corte;
      const desc = k.ITENS[id].nome + (corte ? ' (com cupom)' : ''), igual = items.find(i => i.description === desc && i.price === cheio - corte);
      if (igual) igual.quantity++; else items.push({ description: desc, quantity: 1, price: cheio - corte });
    }
  }
  items.push({ description: 'Taxa de entrega', quantity: 1, price: Math.round(k.frete * 100) });
  const body = { handle: CFG.infinitepay, items, order_nsu: nsu, redirect_url: location.origin + location.pathname + '?pago=1' };
  const fone = d.tel.replace(/\D/g, '').replace(/^55/, '');
  body.customer = { name: d.nome };
  if (/^\d{10,11}$/.test(fone)) body.customer.phone_number = '+55' + fone;
  if (pc) body.webhook_url = pc + '/pago';
  body.address = { street: d.rua, neighborhood: d.bairro, city: d.cidade, state: 'SC', complement: d.ref };
  try {
    const r = await comTempo('https://api.checkout.infinitepay.io/links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 10000);
    const j = await r.json();
    const url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link)) || Object.values(j).find(v => typeof v === 'string' && /^https:\/\/.*infinitepay/.test(v) && !/app\.infinitepay/.test(v));
    if (!url) console.warn('InfinitePay não gerou link:', j);
    return url || '';
  } catch (e) { console.warn('InfinitePay falhou:', e); return ''; }
}

// ---------- confirmar ----------
const zapLink = txt => `https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(txt)}`;
const tela = (tit, txt, btns = '', obs = '') => {
  $('form').style.display = $('rodape').style.display = 'none'; $('fim').style.display = 'block'; scrollTo(0, 0);
  $('fimTit').textContent = tit; $('fimTxt').innerHTML = txt; $('fimBtns').innerHTML = btns; $('fimObs').textContent = obs;
};
const voltar = () => { $('enviar').disabled = false; $('enviar').textContent = 'CONFIRMAR PEDIDO'; };

$('enviar').onclick = async () => {
  const d = dados();
  if (!Object.values(qtd).some(v => v > 0)) return $('erro').textContent = 'Escolha pelo menos 1 item';
  for (const [k, n] of [['nome', 'seu nome'], ['tel', 'seu WhatsApp'], ['cidade', 'a cidade'], ['bairro', 'o bairro'], ['rua', 'rua e número'], ['pag', 'a forma de pagamento']])
    if (!d[k]) return $('erro').textContent = 'Falta preencher: ' + n;
  const k = calcularPedido(d);
  $('enviar').disabled = true; $('erro').textContent = ''; $('enviar').textContent = 'ENVIANDO...';
  try {
    d.nsu = 'TB' + Date.now().toString(36).toUpperCase();
    const pc = await acharPC();
    if (CFG.online.includes(d.pag)) {
      d.link = await gerarLink(d, k, d.nsu, pc);
      if (!d.link) { $('erro').textContent = 'Não conseguimos abrir o pagamento online agora. Escolha outra forma de pagamento ou tente de novo.'; return voltar(); }
      // o PC só GUARDA o pedido (sem alarme). Ele só vira pedido depois que o pagamento for confirmado.
      if (pc) { const r = await comTempo(pc + '/pedido', { method: 'POST', body: JSON.stringify(d) }, 10000).then(r => r.json()).catch(() => ({})); if (r.erro) throw r.erro; }
      localStorage.setItem('tal_pendente', JSON.stringify(d));
      $('enviar').textContent = 'ABRINDO PAGAMENTO...';
      return location.href = d.link;
    }
    // pagamento na entrega: manda já
    let n = 0;
    if (pc) {
      try { const j = await comTempo(pc + '/pedido', { method: 'POST', body: JSON.stringify(d) }, 10000).then(r => r.json()); if (!j.ok) throw j.erro; n = j.n; }
      catch (e) { if (typeof e === 'string') throw e; } // erro de validação: mostra. PC caiu: segue pelo WhatsApp
    }
    if (n) tela('✅ Pedido enviado!', `Pedido Nº <b>${n}</b> · Total <b>${R(k.total)}</b>`, '', 'Já estamos preparando. Qualquer dúvida, chame no WhatsApp.');
    else tela('📲 Falta só 1 passo!', `Total <b>${R(k.total)}</b><br>Toque no botão abaixo para mandar o pedido no nosso WhatsApp.`,
      `<a class="btn zap" target="_blank" href="${zapLink('🍔 *PEDIDO PELO SITE*\n\n' + textoPedido('PEDIDO ' + d.nsu, d, k))}">Enviar pedido no WhatsApp</a>`,
      'Seu pedido só chega até nós depois que você enviar a mensagem no WhatsApp.');
  } catch (e) { $('erro').textContent = 'Erro: ' + e; voltar(); }
};

// ---------- voltou da InfinitePay: confere o pagamento e SÓ ENTÃO manda o pedido ----------
async function voltouDoPagamento() {
  const d = JSON.parse(localStorage.getItem('tal_pendente') || 'null');
  const ret = { order_nsu: params.get('order_nsu') || (d && d.nsu), transaction_nsu: params.get('transaction_nsu'), slug: params.get('slug'), receipt_url: params.get('receipt_url') };
  tela('⏳ Conferindo pagamento...', 'Só um instante, não feche esta página.');
  const feito = JSON.parse(localStorage.getItem('tal_feito') || '{}');
  if (feito.nsu && feito.nsu === ret.order_nsu) return tela('✅ Pago e pedido enviado!', `Pedido Nº <b>${feito.n}</b> · Total <b>${R(feito.total)}</b>`, '', 'Já estamos preparando. Qualquer dúvida, chame no WhatsApp.');
  if (!d || d.nsu !== ret.order_nsu) return tela('Pagamento recebido', 'Não encontramos os dados do pedido neste aparelho.', `<a class="btn zap" target="_blank" href="${zapLink('Olá! Paguei o pedido ' + (ret.order_nsu || '') + ' pelo site.' + (ret.receipt_url ? '\nComprovante: ' + ret.receipt_url : ''))}">Falar com a loja no WhatsApp</a>`);
  const k = calcularPedido(d);
  const pc = await acharPC();
  if (pc) {
    const j = await comTempo(pc + '/confirmar', { method: 'POST', body: JSON.stringify({ ...ret, pedido: d }) }, 20000).then(r => r.json()).catch(() => null);
    if (j && j.ok) { localStorage.removeItem('tal_pendente'); localStorage.setItem('tal_feito', JSON.stringify({ nsu: d.nsu, n: j.n, total: k.total })); return tela('✅ Pago e pedido enviado!', `Pedido Nº <b>${j.n}</b> · Total <b>${R(k.total)}</b>`, '', 'Já estamos preparando. Qualquer dúvida, chame no WhatsApp.'); }
    if (j && !j.ok) return naoPago(d, ret, j.erro);
  }
  // PC desligado: confere direto na InfinitePay e manda pelo WhatsApp
  const ck = await comTempo('https://api.checkout.infinitepay.io/payment_check', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle: CFG.infinitepay, order_nsu: ret.order_nsu, transaction_nsu: ret.transaction_nsu, slug: ret.slug }) }, 15000).then(r => r.json()).catch(() => ({}));
  if (!ck.success || !ck.paid) return naoPago(d, ret);
  d.pago = `JÁ PAGO ✅ ${R(ck.paid_amount / 100)} no ${ck.capture_method === 'pix' ? 'Pix' : 'cartão de crédito'}` + (ret.receipt_url ? '\nComprovante: ' + ret.receipt_url : '');
  tela('✅ Pagamento confirmado!', `Total <b>${R(k.total)}</b><br>Agora toque no botão para mandar o pedido no nosso WhatsApp.`,
    `<a class="btn zap" target="_blank" href="${zapLink('🍔 *PEDIDO PELO SITE*\n\n' + textoPedido('PEDIDO ' + d.nsu, d, k))}">Enviar pedido no WhatsApp</a>`,
    'Seu pedido só chega até nós depois que você enviar a mensagem no WhatsApp.');
}
function naoPago(d, ret, erro) {
  tela('⚠️ Pagamento não confirmado', (erro ? erro + '<br>' : '') + 'Se você já pagou, aguarde 1 minuto e toque em "Conferir de novo".',
    `<a class="btn pay" href="${location.href}">Conferir de novo</a>` + (d.link ? `<a class="btn pay" href="${d.link}">Voltar para o pagamento</a>` : '') +
    `<a class="btn zap" target="_blank" href="${zapLink('Olá! Tive problema no pagamento do pedido ' + d.nsu + ' pelo site.')}">Falar com a loja no WhatsApp</a>`);
}
if (params.get('pago') || params.get('order_nsu')) voltouDoPagamento();
