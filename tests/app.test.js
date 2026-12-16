// App: menu fixo embaixo (só no celular) e "Meus pedidos" guardados no aparelho.
const { fixture, simularSupabase, afirmar } = require('./lib');
const F = fixture('loja');
const rotas = [['/rpc/acompanhar_pedido', { status: 'confirmado' }], ['/categorias', F.categorias], ['/produtos', F.produtos], ['/configuracoes', F.configuracoes], ['/rpc/registrar_visita', {}]];
async function abrir(page, base, meus) {
  await page.addInitScript(m => { try { localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem('dm_sacola_ok', '1'); if (m) localStorage.setItem('dm_meus_pedidos', JSON.stringify(m)); } catch (e) {} }, meus || null);
  await simularSupabase(page, rotas);
  await page.goto(base + '/index.html');
  await page.waitForSelector('.cat-tile', { timeout: 10000 });
}
module.exports = {
  'menu embaixo: só no celular, com Meus pedidos': async ({ page, base, viewport }) => {
    await abrir(page, base, [{ numero: 'NAT-0901', token: 'a'.repeat(32), total: 45000, estimado: false, data: '2099-12-23', horario: '09:00', modalidade: 'retirada', em: 1 }]);
    const menu = page.locator('#abas');
    if (viewport === 'computador') { afirmar(!(await menu.isVisible()), 'o menu de baixo não deve aparecer no computador'); return; }
    afirmar(await menu.isVisible(), 'o menu de baixo não apareceu no celular');
    afirmar(await page.locator('#abas [data-aba="inicio"].ativa').count() === 1, 'Início deveria estar marcado');
    afirmar(await page.locator('#espacoAbas').isVisible(), 'com a sacola vazia, o fim da página precisa de espaço para o menu');
    await page.locator('#abas [data-aba="cardapio"]').click();
    await page.waitForSelector('text=Kit Teste Ceia 6 pessoas', { timeout: 8000 });
    afirmar(await page.locator('#abas [data-aba="cardapio"].ativa').count() === 1, 'Cardápio deveria estar marcado');
    await page.locator('[data-acao="mais"]:visible, .btn-add:visible').first().click();
    afirmar((await page.locator('#abasQtd').textContent()).trim() === '1', 'a bolinha da sacola deveria mostrar 1');
    const barra = await page.locator('#barra').boundingBox(), nav = await menu.boundingBox();
    afirmar(barra.y + barra.height <= nav.y + 1, 'a barra do pedido ficou por cima do menu');
    await page.locator('#abas [data-aba="pedidos"]').click();
    await page.waitForSelector('text=NAT-0901', { timeout: 8000 });
    await page.waitForSelector('.mp-st:has-text("Confirmado")', { timeout: 8000 });
    afirmar(/acompanhar\.html\?c=a{32}/.test(await page.locator('.meu-ped').first().getAttribute('href')), 'o pedido deveria abrir o acompanhamento');
    afirmar(await page.locator('#barra').isHidden(), 'a barra do pedido não deve aparecer em Meus pedidos');
    await page.locator('#abas [data-aba="sacola"]').click(); await page.waitForTimeout(300);
    afirmar(!/#pedidos/.test(page.url()), 'ao abrir a sacola, o endereço não deve continuar em #pedidos');
    afirmar(await page.locator('.meus-ped').count() === 0, 'a sacola deveria abrir sobre o cardápio');
    await page.keyboard.press('Escape'); await page.locator('#abas [data-aba="pedidos"]').click({ force: true }); await page.waitForSelector('.meus-ped', { timeout: 8000 });
    await page.goBack(); await page.waitForTimeout(300);
    afirmar(await page.locator('.meus-ped').count() === 0, 'voltar deveria sair de Meus pedidos');
    const larg = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    afirmar(larg <= 1, 'a página rola para o lado (' + larg + 'px)');
  },
  'Meus pedidos vazio': async ({ page, base, viewport }) => {
    if (viewport === 'computador') return;
    await abrir(page, base);
    await page.locator('#abas [data-aba="pedidos"]').click();
    await page.waitForSelector('text=Você ainda não fez pedidos neste aparelho', { timeout: 8000 });
    await page.locator('#app [data-aba="cardapio"]').click();
    await page.waitForSelector('text=Kit Teste Ceia 6 pessoas', { timeout: 8000 });
  }
};
module.exports['tela do produto: abre, adiciona, guarda observação e fecha'] = async ({ page, base }) => {
  await abrir(page, base);
  await page.locator('.cat-tile', { hasText: 'Kits de Ceia' }).first().click();
  await page.waitForSelector('text=Kit Teste Ceia 6 pessoas', { timeout: 8000 });
  await page.locator('.ver-prod', { hasText: 'Kit Teste Ceia 6 pessoas' }).first().click();
  const folha = page.locator('#prodFolha');
  await folha.waitFor({ state: 'visible', timeout: 5000 });
  afirmar((await page.locator('#prodTit').textContent()).includes('Kit Teste Ceia 6 pessoas'), 'a tela do produto mostrou outro nome');
  afirmar(/450,00/.test(await page.locator('#prodCorpo .pf-preco').textContent()), 'preço errado na tela do produto');
  await page.locator('#prodCorpo [data-acao="mais"]').click();
  await page.locator('#pfObs').fill('Cortar em fatias');
  const salvo = await page.evaluate(() => JSON.parse(localStorage.getItem('dm_encomenda_v1') || '{}'));
  const itens = salvo.carrinho || {};
  afirmar(itens['900001'] && itens['900001'].q === 1 && itens['900001'].obs === 'Cortar em fatias', 'o item ou a observação não foram guardados: ' + JSON.stringify(itens));
  await page.locator('#prodOk').click();
  await folha.waitFor({ state: 'hidden', timeout: 5000 });
  afirmar((await page.locator('#p-900001 .ctrl').textContent()).includes('1'), 'o cartão deveria mostrar 1 no pedido');
  await page.locator('.ver-prod', { hasText: 'Kit Teste Ceia 6 pessoas' }).first().click();
  await folha.waitFor({ state: 'visible', timeout: 5000 });
  afirmar(await page.locator('#pfObs').inputValue() === 'Cortar em fatias', 'a observação deveria aparecer de novo');
  await page.goBack();
  await folha.waitFor({ state: 'hidden', timeout: 5000 });
  afirmar(await page.locator('text=Kit Teste Ceia 6 pessoas').count() > 0, 'voltar deveria fechar só a tela do produto');
  const larg = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  afirmar(larg <= 1, 'a página rola para o lado (' + larg + 'px)');
};
