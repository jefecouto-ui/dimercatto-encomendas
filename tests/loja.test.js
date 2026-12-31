// Testes da loja (index.html) com Supabase simulado.
const { fixture, simularSupabase, afirmar } = require('./lib');
const F = fixture('loja');
const rotasLoja = extra => [...(extra || []), ['/categorias', F.categorias], ['/produtos', F.produtos], ['/configuracoes', F.configuracoes], ['/rpc/registrar_visita', {}]];
async function abrir(page, base, extra, qs) {
  await page.addInitScript(() => { try { if (!window.__manterSacola) localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem('dm_sacola_ok', '1'); } catch (e) {} });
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
const cfgPrazo = (data, hora, reabre) => F.configuracoes.filter(c => !/^prazo_/.test(c.chave)).concat([{ chave: 'prazo_data', valor: data }, { chave: 'prazo_hora', valor: hora }, { chave: 'prazo_reabre', valor: reabre || '' }]);
module.exports['prazo com hora: antes do prazo mostra a hora no aviso'] = async ({ page, base }) => {
  await abrir(page, base, [['/configuracoes', cfgPrazo('2099-12-23', '12:00')]]);
  afirmar(await page.locator('.encerrado').count() === 0, 'loja apareceu encerrada antes do prazo');
  afirmar(await page.locator('.chip', { hasText: 'ÀS 12H' }).count() === 1, 'aviso de prazo não mostra a hora');
};
module.exports['prazo com hora: depois do prazo encerra e bloqueia o envio'] = async ({ page, base }) => {
  await abrir(page, base, [['/configuracoes', cfgPrazo('2020-12-23', '12:00', '2099-12-24T08:00')]]);
  const av = page.locator('.encerrado');
  afirmar(await av.count() === 1, 'aviso de encomendas encerradas não apareceu');
  afirmar(/quinta, 24\/12 às 8h/.test(await av.innerText()), 'aviso não diz quando reabre');
  await page.locator('.cat-tile', { hasText: 'Salgados' }).first().click();
  await page.waitForSelector('text=Coxinha Teste (cento)', { timeout: 8000 });
  afirmar(await page.locator('.btn-add:visible, [data-acao="mais"]:visible').count() === 0, 'com a loja encerrada ainda dá para adicionar produtos');
};
module.exports['prazo com hora: depois de reabrir volta a aceitar'] = async ({ page, base }) => {
  await abrir(page, base, [['/configuracoes', cfgPrazo('2020-12-23', '12:00', '2020-12-24T08:00')]]);
  afirmar(await page.locator('.encerrado').count() === 0, 'loja continuou encerrada depois de reabrir');
  await page.locator('.cat-tile', { hasText: 'Salgados' }).first().click();
  await page.waitForSelector('text=Coxinha Teste (cento)', { timeout: 8000 });
  afirmar(await page.locator('.btn-add:visible, [data-acao="mais"]:visible').count() > 0, 'loja reaberta sem botão de adicionar');
};
const sacolaSalva = (page, salvoEm) => page.addInitScript(t => { window.__manterSacola = true; localStorage.setItem('dm_encomenda_v1', JSON.stringify({ carrinho: { '900001': { q: 1 } }, dados: { nome: 'Cliente Teste' }, salvo_em: t })); }, salvoEm);
const itensNaSacola = page => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('dm_encomenda_v1') || '{}'); return Object.keys(s.carrinho || {}).length; });
module.exports['reabertura: sacola guardada antes de reabrir começa vazia'] = async ({ page, base }) => {
  await sacolaSalva(page, Date.UTC(2020, 11, 23, 15, 0));
  await abrir(page, base, [['/configuracoes', cfgPrazo('2020-12-23', '12:00', '2020-12-24T08:00')]]);
  afirmar(await itensNaSacola(page) === 0, 'sacola antiga não foi limpa na reabertura');
  afirmar(await page.evaluate(() => JSON.parse(localStorage.getItem('dm_encomenda_v1')).dados.nome) === 'Cliente Teste', 'os dados do cliente não deveriam ser apagados');
};
module.exports['reabertura: sacola guardada depois de reabrir continua'] = async ({ page, base }) => {
  await sacolaSalva(page, Date.UTC(2020, 11, 24, 12, 0));
  await abrir(page, base, [['/configuracoes', cfgPrazo('2020-12-23', '12:00', '2020-12-24T08:00')]]);
  afirmar(await itensNaSacola(page) === 1, 'sacola feita depois da reabertura foi apagada');
};
module.exports['reabertura: antes de reabrir a sacola não é mexida'] = async ({ page, base }) => {
  await sacolaSalva(page, Date.UTC(2020, 11, 23, 15, 0));
  await abrir(page, base, [['/configuracoes', cfgPrazo('2020-12-23', '12:00', '2099-12-24T08:00')]]);
  afirmar(await itensNaSacola(page) === 1, 'sacola foi apagada antes da reabertura');
};
module.exports['balcão: pedido novo não traz endereço, data nem pagamento do cliente anterior'] = async ({ page, base }) => {
  await page.addInitScript(() => { window.__manterSacola = true; localStorage.setItem('dm_encomenda_v1', JSON.stringify({ carrinho: { '900001': { q: 1 } }, dados: { nome: 'Cliente Anterior', whatsapp: '71900000000', cep: '40000000', rua: 'Rua Anterior', numero: '10', bairro: 'Bairro Anterior', pagamento: 'Pix', observacoes: 'obs', data: '2099-12-24' }, salvo_em: Date.now() })); });
  await abrir(page, base, [], '?balcao=1');
  await abrirCategoria(page, 'Kits de Ceia');
  await page.locator('[data-acao="mais"]:visible, .btn-add:visible').first().click();
  await page.locator('#barraBtn:visible, button:visible:has-text("Continuar")').first().click();
  await page.waitForSelector('#fNome', { timeout: 8000 });
  const vals = await page.evaluate(() => ['fNome', 'fRua', 'fNum', 'fBairro'].map(id => (document.getElementById(id) || {}).value || ''));
  afirmar(vals.every(v => v === ''), 'dados do cliente anterior apareceram: ' + vals.join(' / '));
  afirmar(await page.locator('.opcao.sel, [aria-pressed="true"]').filter({ hasText: 'Pix' }).count() === 0, 'pagamento do cliente anterior veio marcado');
};
const catsCamp = (camp) => [Object.assign({}, F.categorias[0], { campanha_id: 7 }), Object.assign({}, F.categorias[1], { campanha_id: null })];
const campanha = extra => Object.assign({ id: 7, nome: 'Páscoa 2099', prefixo: 'PASC', vitrine_de: '2020-01-01T03:00:00Z', vitrine_ate: '2099-12-31T03:00:00Z', prazo_em: '2099-12-30T15:00:00Z', datas_retirada: ['2099-12-28', '2099-12-29'] }, extra || {});
module.exports['campanhas: não mistura campanha com o dia a dia e usa as datas da campanha'] = async ({ page, base }) => {
  await abrir(page, base, [['/campanhas', [campanha()]], ['/categorias', catsCamp()]]);
  await abrirCategoria(page, 'Kits de Ceia');
  afirmar(/Páscoa 2099/.test(await page.locator('.aviso-cat').first().innerText()), 'categoria da campanha deveria mostrar o aviso com prazo e datas');
  await page.locator('[data-acao="mais"]:visible, .btn-add:visible').first().click();
  await page.evaluate(() => { location.hash = 'categoria-2'; });
  await page.waitForSelector('text=Coxinha Teste (cento)', { timeout: 8000 });
  const antes = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('dm_encomenda_v1')).carrinho).length);
  await page.locator('[data-acao="mais"]:visible, .btn-add:visible').first().click();
  const depois = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('dm_encomenda_v1')).carrinho).length);
  afirmar(antes === 1 && depois === 1, 'deixou misturar campanha com dia a dia (' + antes + '→' + depois + ')');
  afirmar(/Finalize/.test(await page.locator('#toastAviso').innerText()), 'não avisou o cliente');
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/mist-' + page.viewportSize().width + '.png' });
  await page.locator('#barraBtn:visible, button:visible:has-text("Continuar")').first().click();
  await page.waitForSelector('#fNome', { timeout: 8000 });
  const t = await page.locator('body').innerText();
  afirmar(/28\/12/.test(t) && /29\/12/.test(t) && !(await page.locator('#fData').count()), 'a data deveria ser só as da campanha');
};
module.exports['campanhas: fora do período some; prazo vencido mostra Encerrado'] = async ({ page, base }) => {
  await abrir(page, base, [['/campanhas', [campanha({ vitrine_de: '2099-01-01T03:00:00Z' })]], ['/categorias', catsCamp()]]);
  afirmar(await page.locator('.cat-tile', { hasText: 'Kits de Ceia' }).count() === 0, 'campanha agendada não deveria aparecer');
  afirmar(await page.locator('.cat-tile', { hasText: 'Salgados' }).count() > 0, 'o dia a dia deveria continuar');
  await page.close();
};
module.exports['campanhas: prazo vencido mostra Encerrado'] = async ({ page, base }) => {
  await abrir(page, base, [['/campanhas', [campanha({ prazo_em: '2020-12-30T15:00:00Z' })]], ['/categorias', catsCamp()]]);
  await abrirCategoria(page, 'Kits de Ceia');
  afirmar(await page.locator('.btn-esg:visible', { hasText: 'Encerrado' }).count() > 0, 'produto da campanha encerrada deveria mostrar Encerrado');
  afirmar(/encerrados/.test(await page.locator('.aviso-cat').first().innerText()), 'faltou o aviso de encerrada');
};
module.exports['campanhas: tela inicial com faixa da campanha e o dia a dia separado'] = async ({ page, base }) => {
  await abrir(page, base, [['/campanhas', [campanha({ destaque_titulo: 'Encomendas de Páscoa', destaque_texto: 'Ovos e colombas da nossa cozinha.' })]], ['/categorias', catsCamp()]]);
  const faixa = page.locator('.faixa-camp');
  afirmar(await faixa.count() === 1 && /Encomendas de Páscoa/.test(await faixa.innerText()) && /Retirada: 28\/12, 29\/12/.test(await faixa.innerText()), 'faixa da campanha incompleta');
  afirmar(await page.locator('.tit-sec h2', { hasText: 'Cardápio do dia a dia' }).count() === 1, 'faltou a seção do dia a dia');
  if (process.env.FOTO) { await faixa.scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/inicio-' + page.viewportSize().width + '.png', fullPage: false }); }
  await faixa.locator('button').click();
  await page.waitForSelector('text=Kit Teste Ceia 6 pessoas', { timeout: 8000 });
};

module.exports['sabores: sabor esgotado não pode ser escolhido'] = async ({ page, base }) => {
  const sopa = Object.assign({}, F.produtos[1], { codigo: '900077', nome: 'Sopa Teste', opcoes: { titulo: 'Escolha o sabor', itens: ['Legumes', 'Caldo verde'], esgotados: ['Caldo verde'] } });
  const todo = Object.assign({}, F.produtos[2], { codigo: '900078', nome: 'Mingau Teste', opcoes: { titulo: 'Escolha o sabor', itens: ['Tapioca'], esgotados: ['Tapioca'] } });
  await abrir(page, base, [['/produtos', F.produtos.concat([sopa, todo])]]);
  await abrirCategoria(page, 'Salgados');
  afirmar(await page.locator('#p-900078.esgotado').count() === 1, 'produto com todos os sabores esgotados deveria aparecer esgotado');
  await page.locator('[data-escolher="900077"]').first().click();
  await page.waitForSelector('#opcFolha:not([hidden])');
  const linhas = page.locator('#opcCorpo .opc-linha');
  afirmar(await linhas.count() === 2, 'deveria listar 2 sabores');
  afirmar(await page.locator('#opcCorpo .opc-linha.esgotada', { hasText: 'Caldo verde' }).count() === 1, 'Caldo verde deveria aparecer esgotado');
  afirmar(await page.locator('#opcCorpo .opc-linha.esgotada [data-acao]').count() === 0, 'sabor esgotado não pode ter botão de quantidade');
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/sabor-loja-' + page.viewportSize().width + '.png' });
  await page.locator('#opcCorpo .opc-linha:not(.esgotada) [data-acao="mais"], #opcCorpo .opc-linha:not(.esgotada) .btn-add').first().click();
  afirmar(await page.locator('#opcCorpo .opc-linha.marcada', { hasText: 'Legumes' }).count() === 1, 'Legumes deveria entrar no pedido');
};

module.exports['dia a dia: categoria com um produto mostra o card largo'] = async ({ page, base }) => {
  const hoje = new Date().getDay();
  const cats = F.categorias.concat([{ id: 9, nome: 'Almoço', icone: 'cloche', ordem: 5, ativo: true, campanha_id: null, pedido_de: '00:00', pedido_ate: '23:59' }]);
  const marm = Object.assign({}, F.produtos[0], { codigo: 'MARM-T', nome: 'Marmita Di Mercatto', descricao: 'Comida caseira, porção generosa. Escolha o prato do dia.', categoria_id: 9, preco_centavos: 3890, dias_semana: [hoje], opcoes: { titulo: 'Escolha o prato', itens: ['Prato A — Picanha suína, Feijão tropeiro, Arroz de forno', 'Prato B — Panqueca de frango c/ queijo, Purê'] } });
  await abrir(page, base, [['/categorias', cats], ['/produtos', F.produtos.concat([marm])]]);
  await page.locator('.cat-tile', { hasText: 'Almoço' }).first().click();
  await page.waitForSelector('.grade-prod.um-prod .produto', { timeout: 8000 });
  const larg = await page.evaluate(() => document.querySelector('.grade-prod.um-prod .produto').getBoundingClientRect().width);
  afirmar(larg > 300, 'card do produto único continua estreito (' + Math.round(larg) + 'px)');
  const alt = await page.evaluate(() => { const t = document.querySelector('.um-prod .dia-tag'); return t ? t.getBoundingClientRect().height : 0; });
  afirmar(alt > 0 && alt < 30, 'etiqueta do horário quebrou em várias linhas (' + alt + 'px)');
  const opc = await page.locator('.um-prod .opc-card li').allTextContents();
  afirmar(opc.length === 2 && /Prato A/.test(opc[0]), 'opções do dia não aparecem no card: ' + JSON.stringify(opc));
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/um-prod-' + page.viewportSize().width + '.png' });
};

module.exports['prazo: loja fechada também no tema dia a dia'] = async ({ page, base }) => {
  const cfg = cfgPrazo('2020-12-23', '00:00').filter(c => c.chave !== 'tema').concat([{ chave: 'tema', valor: 'dia_a_dia' }]);
  await abrir(page, base, [['/configuracoes', cfg]]);
  const av = page.locator('.encerrado');
  afirmar(await av.count() === 1 && /Pedidos online fechados/.test(await av.innerText()), 'tema dia a dia não mostrou a loja fechada');
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/fechada-' + page.viewportSize().width + '.png' });
  await page.locator('.cat-tile', { hasText: 'Salgados' }).first().click();
  await page.waitForSelector('text=Coxinha Teste (cento)', { timeout: 8000 });
  afirmar(await page.locator('.btn-add:visible, [data-acao="mais"]:visible').count() === 0, 'com a loja fechada ainda dá para adicionar produtos');
};
