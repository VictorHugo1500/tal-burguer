// Tal Burguer: cardápio e configurações. Usado pelo site (GitHub Pages) e pelo server.js.
// Para mudar preço, lanche, frete ou cupom, edite só aqui.
var CFG = {
  loja: 'Tal Burguer',
  site: 'https://victorhugo1500.github.io/tal-burguer/',
  repo: 'VictorHugo1500/tal-burguer', // onde o PC grava o endereço do túnel (docs/pc.json)
  whatsapp: '5547991211500', // WhatsApp da loja (recebe pedido quando o PC está desligado)
  pix: '47991211500',
  avisar: '5547988712424', // WhatsApp da Luana: recebe todo pedido
  infinitepay: 'luana-vitoria-schwarz', // InfiniteTag sem o $
  lanches: [
    { id: 'klassiker', nome: 'Tal Klassiker', preco: 26, img: 'img/Klassiker.jpg', desc: 'Pão com maionese verde tostado na chapa, blend de fraldinha 150g pré-frito coberto de queijo recheado com catupiry e batata palha.' },
    { id: 'garten', nome: 'Tal Garten', preco: 28, img: 'img/Garten.jpg', desc: 'Pão com maionese verde tostado na chapa, alface, tomate, picles e blend de fraldinha 150g pré-frito coberto de queijo recheado com catupiry.' },
    { id: 'vulkan', nome: 'Tal Vulkan', preco: 32, img: 'img/Vulkan.jpg', desc: 'Pão com maionese verde tostado na chapa, alface, tomate, geleia de pimenta, doritos, blend de fraldinha 150g pré-frito coberto de queijo recheado com catupiry e cebola caramelizada.' },
    { id: 'doppel', nome: 'Tal Doppel', preco: 35, img: 'img/Doppel.jpg', desc: 'Pão com maionese verde tostado na chapa, alface, tomate, picles e DOIS blends de fraldinha 150g pré-fritos cobertos de queijo recheados com catupiry.' },
  ],
  bebidas: [
    { id: 'guarana', nome: 'Guaraná Lata 350ml', preco: 8 },
    { id: 'pepsi', nome: 'Pepsi Garrafa 600ml', preco: 12 },
  ],
  cidades: { Indaial: 10, Blumenau: 20, 'Timbó': 15 },
  bairrosPerto: ['Carijós', 'Nações', 'Centro'], // Indaial: frete 5
  fretePerto: 5,
  cupons: ['TALCOMBO'], // dá 1 Guaraná lata grátis
  // Online (InfinitePay) aceita Pix e cartão de CRÉDITO. Débito só na entrega, na maquininha.
  pagamentos: {
    pix: 'Pix (pagar agora pelo site)',
    cartao_online: 'Cartão de crédito (pagar agora pelo site)',
    debito_entrega: 'Cartão de débito na entrega',
    credito_entrega: 'Cartão de crédito na entrega',
    dinheiro: 'Dinheiro na entrega',
  },
  online: ['pix', 'cartao_online'], // estes geram link de pagamento da InfinitePay
};

// Calcula o pedido (mesma conta no site e no PC). p = { itens: {id: qtd}, cupom, brinde, cidade, bairro }
function calcularPedido(p) {
  var ITENS = {}; CFG.lanches.concat(CFG.bebidas).forEach(function (i) { ITENS[i.id] = i; });
  var qtd = {};
  Object.keys(p.itens || {}).forEach(function (id) { var n = Math.floor(+p.itens[id]); if (ITENS[id] && n > 0 && n <= 50) qtd[id] = n; });
  var cupom = CFG.cupons.indexOf(String(p.cupom || '').toUpperCase().replace(/[#\s]/g, '')) >= 0;
  if (cupom && !qtd.guarana && p.brinde) qtd.guarana = 1;
  var subtotal = 0; Object.keys(qtd).forEach(function (id) { subtotal += ITENS[id].preco * qtd[id]; });
  var desconto = cupom && qtd.guarana ? ITENS.guarana.preco : 0;
  var frete = CFG.cidades[p.cidade];
  if (p.cidade === 'Indaial' && CFG.bairrosPerto.indexOf(p.bairro) >= 0) frete = CFG.fretePerto;
  return { qtd: qtd, cupom: cupom, subtotal: subtotal, desconto: desconto, frete: frete, total: subtotal - desconto + (frete || 0), ITENS: ITENS };
}

function reais(v) { return 'R$ ' + v.toFixed(2).replace('.', ','); }

// Texto do pedido (vai pro alarme, pra Luana e pro WhatsApp). titulo = "PEDIDO Nº 12" ou "PEDIDO TB-xxxx"
function textoPedido(titulo, p, c) {
  var L = [titulo + '   (' + new Date().toLocaleTimeString('pt-BR').slice(0, 5) + ')', ''];
  Object.keys(c.qtd).forEach(function (id) { L.push(c.qtd[id] + 'x ' + c.ITENS[id].nome + (id === 'guarana' && c.desconto ? '  (1 GRÁTIS - cupom)' : '')); });
  if (p.obs) L.push('', 'OBS: ' + p.obs);
  L.push('', 'CLIENTE: ' + p.nome + '   TEL: ' + p.tel, 'ENDEREÇO: ' + p.rua + ', ' + p.bairro + ' - ' + p.cidade);
  if (p.ref) L.push('REFERÊNCIA: ' + p.ref);
  L.push('', 'Lanches/bebidas: ' + reais(c.subtotal));
  if (c.desconto) L.push('Cupom: -' + reais(c.desconto));
  L.push('Entrega: ' + reais(c.frete), '', 'TOTAL: ' + reais(c.total), 'PAGAMENTO: ' + CFG.pagamentos[p.pag]);
  if (p.pag === 'dinheiro') L.push(p.troco ? 'LEVAR TROCO PARA ' + reais(+p.troco) + '  (troco = ' + reais(+p.troco - c.total) + ')' : 'NÃO PRECISA DE TROCO');
  if (p.pag === 'debito_entrega' || p.pag === 'cartao_entrega') L.push('LEVAR A MAQUININHA (DÉBITO)');
  if (p.pag === 'credito_entrega') L.push('LEVAR A MAQUININHA (CRÉDITO)');
  if (CFG.online.indexOf(p.pag) >= 0) L.push(p.pago ? p.pago : (p.pag === 'pix' ? 'CONFERIR SE O PIX CAIU ANTES DE ENVIAR' : 'MANDAR LINK DE PAGAMENTO PRO CLIENTE'));
  if (p.nsu) L.push('Código: ' + p.nsu);
  return L.join('\n');
}
if (typeof module !== 'undefined') module.exports = { CFG: CFG, calcularPedido: calcularPedido, textoPedido: textoPedido, reais: reais };
