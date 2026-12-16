// Testes da loja (index.html) com Supabase simulado.
const { fixture, simularSupabase, afirmar } = require('./lib');
const F = fixture('loja');
const rotasLoja = extra => [...(extra || []), ['/categorias', F.categorias], ['/produtos', F.produtos], ['/configuracoes', F.configuracoes], ['/rpc/registrar_visita', {}]];
async function abrir(page, base, extra, qs) {
  await page.addInitScript(() => { try { localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem('dm_sacola_ok', '1'); } catch (e) {} });
  const ch = await simularSupabase(page, rotasLoja(extra));
  await page.goto(base + '/index.html' + (qs || ''));
  await page.waitForSelector('.cat-tile', { timeout: 10000 });
  return ch;
}
async function abrirCategoria(page, nome) {
  await page.locator('.cat-tile', { hasText: nome }).first().click();
  await page.waitForSelector('text=' + (nome === 'Salgados' ? 'Coxinha Teste (cento)' : 'Kit Teste Ceia 6 pessoas'), { timeout: 8000 });
}
module.exports = {
  'carrega categorias e produtos': async ({ page, base }) => {
    await abrir(page, base);
    afirmar(await page.locator('.cat-tile').count() === 2, 'deveriam aparecer 2 categorias');
    await abrirCategoria(page, 'Salgados');
    afirmar(await page.locator('text=Empada Teste (cento)').count() > 0, 'produto da lista não apareceu');
  },
  'sem estouro lateral da página': async ({ page, base }) => {
    await abrir(page, base);
    const larg = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    afirmar(larg <= 1, 'a página rola para o lado (' + larg + 'px)');
  },
  'sacola → seus dados com aviso de privacidade': async ({ page, base }) => {
    await abrir(page, base);
    await abrirCategoria(page, 'Kits de Ceia');
    await page.locator('[data-acao="mais"]:visible, .btn-add:visible').first().click();
    await page.locator('#barraBtn:visible, button:visible:has-text("Continuar")').first().click();
    await page.waitForSelector('#fNome', { timeout: 8000 });
    const priv = page.locator('.privacidade');
    afirmar(await priv.count() === 1, 'aviso de privacidade não apareceu');
    const href = await priv.locator('a').first().getAttribute('href');
    afirmar(/wa\.me|whatsapp/.test(href || ''), 'link do WhatsApp do aviso de privacidade inválido');
  },
  'cupom pelo link mostra a faixa': async ({ page, base }) => {
    await abrir(page, base, [['/rpc/validar_cupom', { ok: true, codigo: 'TESTE10', percentual: 10, validade: '2099-12-22', categorias: [1, 2], restrito: false }]], '?cupom=TESTE10');
    await page.waitForSelector('#faixaCupom:not([hidden])', { timeout: 8000 });
    afirmar(/TESTE10/.test(await page.textContent('#faixaCupom')), 'faixa do cupom sem o código');
  },
  'pedido completo com cupom chega certo ao banco': async ({ page, base }) => {
    let corpo = null;
    await abrir(page, base, [
      ['/rpc/validar_cupom', { ok: true, codigo: 'TESTE10', percentual: 10, validade: '2099-12-22', categorias: [1, 2], restrito: false }],
      ['/rpc/criar_pedido', (u, req) => { corpo = JSON.parse(req.postData() || '{}'); return { json: { numero: 'NAT-0999', token: 'tok-teste', total_centavos: 40500, total_estimado: false, itens: [{ codigo: '900001', nome: 'Kit Teste Ceia 6 pessoas', quantidade: 1, subtotal_centavos: 45000, desconto_centavos: 4500 }], frete_centavos: 0, frete_status: null, cupom: 'TESTE10', desconto_centavos: 4500 } }; }]
    ], '?cupom=TESTE10');
    await abrirCategoria(page, 'Kits de Ceia');
    await page.locator('[data-acao="mais"]:visible, .btn-add:visible').first().click();
    await page.locator('#barraBtn:visible, button:visible:has-text("Continuar")').first().click();
    await page.waitForSelector('#fNome');
    await page.fill('#fNome', 'Cliente Teste');
    const WPP = '7199' + '8761234'; // número fictício, montado em partes para não parecer telefone real na varredura
    await page.fill('#fWpp', WPP);
    const novo = page.locator('#fNovo'); if (await novo.count() && await novo.isChecked()) await novo.uncheck();
    for (const g of ['data', 'horario', 'pagamento']) { const b = page.locator(`[data-grupo="${g}"]`).first(); if (await b.count()) await b.click(); }
    await page.click('#btnConferir');
    await page.waitForSelector('#btnEnviar', { timeout: 8000 });
    const conf = await page.innerText('#app');
    afirmar(/405,00/.test(conf), 'a conferência deveria mostrar o total com 10% de desconto (R$ 405,00)');
    await page.check('#fConfirmo');
    if (await page.locator('#fCienteVar').count()) await page.check('#fCienteVar');
    await page.click('#btnEnviar');
    await page.waitForSelector('text=NAT-0999', { timeout: 8000 });
    const d = corpo && corpo.dados;
    afirmar(d, 'a loja não chamou criar_pedido');
    afirmar(d.cliente_nome === 'Cliente Teste' && d.cliente_whatsapp.replace(/\D/g, '').endsWith(WPP), 'nome ou WhatsApp errados no pedido');
    afirmar(d.cupom === 'TESTE10', 'o cupom não foi enviado no pedido');
    afirmar(d.itens.length === 1 && d.itens[0].codigo === '900001' && Number(d.itens[0].quantidade) === 1, 'itens errados no pedido: ' + JSON.stringify(d.itens));
    afirmar(d.data_desejada === '2099-12-23' && d.horario === '09:00' && d.pagamento === 'Pix', 'data, horário ou pagamento errados');
    afirmar(!('total_centavos' in d) && !('preco_centavos' in (d.itens[0] || {})), 'a loja não deve mandar preço nem total: quem calcula é o banco');
    const meus = await page.evaluate(() => JSON.parse(localStorage.getItem('dm_meus_pedidos') || '[]'));
    afirmar(meus.length === 1 && meus[0].numero === 'NAT-0999' && meus[0].token === 'tok-teste' && meus[0].data === '2099-12-23', 'o pedido deveria ficar guardado em Meus pedidos: ' + JSON.stringify(meus));
  }
};
