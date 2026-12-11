// Tal Burguer: site de pedidos (funciona no GitHub Pages e no PC)
const $ = id => document.getElementById(id), R = reais, qtd = {};
let cupom = false, brinde = false;
const params = new URLSearchParams(location.search);
const c = params.get('c') || '';
if (c && c.endsWith('@c.us')) $('tel').value = c.split('@')[0].replace(/^55/, '');

// ---------- cardápio ----------
function card(i, foto) {
  return `<div class="item">${foto ? `<img src="${i.img}" alt="">` : ''}<div class="i"><b>${i.nome}</b>${i.desc ? `<small>${i.desc}</small>` : ''}<span class="preco">${R(i.preco)}</span></div><div class="q"><button data-id="${i.id}" data-d="-1">−</button><span id="q_${i.id}">0</span><button data-id="${i.id}" data-d="1">+</button></div></div>`;
}
$('lanches').innerHTML = CFG.lanches.map(i => card(i, 1)).join('');
$('bebidas').innerHTML = CFG.bebidas.map(i => card(i, 0)).join('') + '<div id="brindeBox"></div>';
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
  cupom = CFG.cupons.includes($('cupom').value.toUpperCase().replace(/[#\s]/g, ''));
  $('cupomMsg').className = 'msg ' + (cupom ? 'ok' : 'err');
  $('cupomMsg').textContent = cupom ? '✅ Cupom aplicado: 1 Guaraná Lata GRÁTIS!' : 'Cupom inválido';
  calc();
};
const dados = () => ({ itens: qtd, cupom: cupom ? $('cupom').value : '', brinde, nome: $('nome').value.trim(), tel: $('tel').value.trim(), cidade: $('cidade').value, bairro: bairroVal(), rua: $('rua').value.trim(), ref: $('ref').value.trim(), obs: $('obs').value.trim(), pag: pag(), troco: $('troco').value, c });
function calc() {
  $('brindeBox').innerHTML = cupom && !qtd.guarana ? `<label class="op"><input type="checkbox" id="brinde" ${brinde ? 'checked' : ''}> 🎁 Incluir meu Guaraná Lata GRÁTIS (cupom)</label>` : '';
  if ($('brinde')) $('brinde').onchange = e => { brinde = e.target.checked; calc(); };
  const k = calcularPedido(dados());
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
  for (const [id, q] of Object.entries(k.qtd)) {
    const n = id === 'guarana' && k.desconto ? q - 1 : q; // guaraná grátis do cupom não é cobrado
    if (n > 0) items.push({ description: k.ITENS[id].nome, quantity: n, price: Math.round(k.ITENS[id].preco * 100) });
  }
  items.push({ description: 'Taxa de entrega', quantity: 1, price: Math.round(k.frete * 100) });
  const body = { handle: CFG.infinitepay, items, order_nsu: nsu, redirect_url: location.origin + location.pathname + '?pago=1' };
  const fone = d.tel.replace(/\D/g, '').replace(/^55/, '');
  body.customer = { name: d.nome };
  if (/^\d{10,11}$/.test(fone)) body.customer.phone_number = '+55' + fone;
  if (pc) body.webhook_url = pc + '/pago';
  try {
    const r = await comTempo('https://api.checkout.infinitepay.io/links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 10000);
    const j = await r.json();
    const url = j.url || j.link || j.checkout_url || (j.data && (j.data.url || j.data.link)) || Object.values(j).find(v => typeof v === 'string' && /^https:\/\/.*infinitepay/.test(v) && !/app\.infinitepay/.test(v));
    if (!url) console.warn('InfinitePay não gerou link:', j);
    return url || '';
  } catch (e) { console.warn('InfinitePay falhou:', e); return ''; }
}

// ---------- confirmar ----------
$('enviar').onclick = async () => {
  const d = dados();
  if (!Object.values(qtd).some(v => v > 0) && !(cupom && brinde)) return $('erro').textContent = 'Escolha pelo menos 1 item';
  for (const [k, n] of [['nome', 'seu nome'], ['tel', 'seu WhatsApp'], ['cidade', 'a cidade'], ['bairro', 'o bairro'], ['rua', 'rua e número'], ['pag', 'a forma de pagamento']])
    if (!d[k]) return $('erro').textContent = 'Falta preencher: ' + n;
  const k = calcularPedido(d);
  $('enviar').disabled = true; $('erro').textContent = ''; $('enviar').textContent = 'ENVIANDO...';
  try {
    d.nsu = 'TB' + Date.now().toString(36).toUpperCase();
    const pc = await acharPC();
    d.link = CFG.online.includes(d.pag) ? await gerarLink(d, k, d.nsu, pc) : '';
    let n = 0;
    if (pc) {
      try { const r = await comTempo(pc + '/pedido', { method: 'POST', body: JSON.stringify(d) }, 10000), j = await r.json(); if (!j.ok) throw j.erro; n = j.n; }
      catch (e) { if (typeof e === 'string') throw e; } // erro de validação: mostra; PC caiu: segue pelo WhatsApp
    }
    localStorage.setItem('tal_ultimo', JSON.stringify({ n, nsu: d.nsu, total: k.total }));
    if (n && d.link) return location.href = d.link; // pedido já chegou na loja: vai direto pagar
    fim(n, d, k);
  } catch (e) { $('erro').textContent = 'Erro: ' + e; $('enviar').disabled = false; $('enviar').textContent = 'CONFIRMAR PEDIDO'; }
};

function fim(n, d, k) {
  $('form').style.display = $('rodape').style.display = 'none'; $('fim').style.display = 'block'; scrollTo(0, 0);
  const online = CFG.online.includes(d.pag);
  let btns = '';
  if (n) {
    $('fimTxt').innerHTML = `Pedido Nº <b>${n}</b> · Total <b>${R(k.total)}</b>` + (d.pag === 'pix' ? `<br><br>Chave Pix (celular): <b>${CFG.pix}</b>` : '');
  } else {
    $('fimTit').textContent = '📲 Falta só 1 passo!';
    $('fimObs').textContent = 'Seu pedido só chega até nós depois que você enviar a mensagem no WhatsApp.';
    $('fimTxt').innerHTML = `Total <b>${R(k.total)}</b><br>Toque no botão abaixo para mandar o pedido no nosso WhatsApp.`;
    let txt = '🍔 *PEDIDO PELO SITE*\n\n' + textoPedido('PEDIDO ' + d.nsu, d, k);
    if (online && !d.link && d.pag === 'pix') txt += '\n\nVou pagar no Pix (chave ' + CFG.pix + ') e mando o comprovante.';
    btns += `<a class="btn zap" target="_blank" href="https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(txt)}">${d.link ? '1. ' : ''}Enviar pedido no WhatsApp</a>`;
    if (!d.link && d.pag === 'pix') $('fimTxt').innerHTML += `<br><br>Chave Pix (celular): <b>${CFG.pix}</b>`;
  }
  if (d.link) btns += `<a class="btn pay" href="${d.link}">${n ? '' : '2. '}Pagar agora (Pix ou cartão)</a>`;
  $('fimBtns').innerHTML = btns;
}

// ---------- voltou da InfinitePay ----------
if (params.get('pago') || params.get('order_nsu')) {
  const u = JSON.parse(localStorage.getItem('tal_ultimo') || '{}');
  $('form').style.display = $('rodape').style.display = 'none'; $('fim').style.display = 'block';
  $('fimTit').textContent = '✅ Pagamento concluído!';
  $('fimTxt').innerHTML = (u.n ? `Pedido Nº <b>${u.n}</b>` : 'Pedido <b>' + (params.get('order_nsu') || u.nsu || '') + '</b>') + (u.total ? ` · Total <b>${R(u.total)}</b>` : '');
  const rec = params.get('receipt_url');
  if (rec && /^https:\/\//.test(rec)) $('fimBtns').innerHTML = `<a class="btn pay" target="_blank" href="${rec.replace(/"/g, '')}">Ver comprovante</a>`;
}
