// Testes do painel (admin.html) com login e Supabase simulados. Nenhum dado real de cliente.
const { simularSupabase, afirmar, fixture } = require('./lib');
const LOJA = fixture('loja');
const USUARIO = papel => ({ id: 'u-teste', aud: 'authenticated', role: 'authenticated', email: papel + '@teste.local', app_metadata: {}, user_metadata: {} });
const VENDEDORES = [{ codigo: 'vendaa', nome: 'Vendedora A', ativo: true, grupo: '1' }, { codigo: 'vendab', nome: 'Vendedora B', ativo: true, grupo: '2' }];
const pedido = (id, vend, atend, total) => ({ id, numero: 'NAT-' + String(id).padStart(4, '0'), cliente_nome: 'Cliente Teste ' + id, cliente_whatsapp: '71900000000', status: 'confirmado', data_desejada: '2099-12-24', horario: '10:00', modalidade: 'retirada', criado_em: new Date().toISOString(), origem: 'site', total_centavos: total, vendedor: vend, atendente_nome: atend, atendente_em: atend ? new Date().toISOString() : null, adiantamento_centavos: 0, excluido_em: null, pedido_itens: [], pedido_historico: [], cadastros_novos: null });
const PEDIDOS = [pedido(901, 'vendaa', 'Vendedora A', 26990), pedido(902, null, null, 12000)];

async function abrirPainel(page, base, papel, opts = {}) {
  const user = USUARIO(papel);
  await page.addInitScript(([user, exp]) => {
    localStorage.setItem('sb-bovgohsmmvehqmkevsih-auth-token', JSON.stringify({ access_token: 'teste', refresh_token: 'teste', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }));
  }, [user, Math.floor(Date.now() / 1000) + 3600]);
  const estado = { expirou: false, rpc: [] };
  await simularSupabase(page, [
    ['/auth/v1/user', user],
    ['/rpc/', (u, req) => { estado.rpc.push({ u, corpo: req.postData() }); return { json: u.includes('definir_vendedor_pedido') ? { vendedor: 'vendab' } : {} }; }],
    ['/permissoes_perfil', (u, req) => { estado.perm = (estado.perm || []).concat({ u, metodo: req.method(), corpo: req.postData() }); return req.method() === 'POST' ? { json: [{ papel: 'atendente' }] } : { json: opts.permissoes || [] }; }],
    ['/equipe', [{ email: user.email, nome: 'Pessoa Teste', papel }]],
    ['/vendedores', VENDEDORES],
    ['/produtos_fornecedor', []],
    ['/produtos', LOJA.produtos],
    ['/categorias', (u, req) => { if (req.method() !== 'GET') { estado.escritas = (estado.escritas || []).concat({ t: 'categorias', u: decodeURIComponent(u), m: req.method(), corpo: req.postData() }); return { json: [{ id: 1 }] }; } return { json: LOJA.categorias }; }],
    ['/configuracoes', (u, req) => { if (req.method() !== 'GET') { estado.escritas = (estado.escritas || []).concat({ t: 'configuracoes', m: req.method(), corpo: req.postData() }); return { json: [{ chave: 'ok' }] }; } return { json: opts.config || [] }; }],
    ['/pedidos', u => { estado.urls = (estado.urls || []).concat(u); if (estado.expirou && u.includes('id=gt')) return { status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }; const v = decodeURIComponent(u).match(/vendedor=(eq\.[a-z]+|is\.null)/); let ps = opts.pedidos || PEDIDOS; if (v) ps = ps.filter(p => v[1] === 'is.null' ? !p.vendedor : p.vendedor === v[1].slice(3)); return { json: ps }; }],
  ]);
  await page.goto(base + '/admin.html');
  await page.waitForSelector('.pedido', { timeout: 10000 });
  return estado;
}
module.exports = {
  'pedidos aparecem com o vendedor (comissão)': async ({ page, base }) => {
    await abrirPainel(page, base, 'admin');
    const c1 = page.locator('.pedido', { hasText: 'NAT-0901' }), c2 = page.locator('.pedido', { hasText: 'NAT-0902' });
    afirmar(/vendedor:\s*Vendedora A/.test(await c1.innerText()), 'NAT-0901 deveria mostrar "vendedor: Vendedora A"');
    afirmar(await c2.locator('.sem-vend').count() === 1, 'NAT-0902 deveria mostrar "sem vendedor"');
  },
  'admin troca o vendedor do pedido': async ({ page, base }) => {
    const est = await abrirPainel(page, base, 'admin');
    await page.locator('[data-vendped="902"]').click();
    await page.waitForSelector('#dlgVendPed[open]');
    afirmar(await page.locator('#dlgVendPed [data-cod]').count() >= 2, 'a lista de vendedoras não apareceu');
    await page.locator('#dlgVendPed [data-cod="vendab"]').click();
    await page.waitForTimeout(400);
    afirmar(est.rpc.some(r => r.u.includes('definir_vendedor_pedido') && /"p_codigo":"vendab"/.test(r.corpo || '')), 'a troca não chamou definir_vendedor_pedido com a vendedora escolhida');
  },
  'atendente não vê o botão de trocar vendedor': async ({ page, base }) => {
    await abrirPainel(page, base, 'atendente');
    afirmar(await page.locator('[data-vendped]').count() === 0, 'atendente não deveria ver o botão de vendedor');
  },
  'sessão expirada mostra o aviso': async ({ page, base }) => {
    const est = await abrirPainel(page, base, 'admin');
    est.expirou = true;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForSelector('#alertaSessao', { timeout: 5000 });
  },
  'financeiro abre e conta só pedidos com vendedor': async ({ page, base }) => {
    await abrirPainel(page, base, 'admin');
    await page.locator('[data-aba="financeiro"]').first().click();
    await page.waitForSelector('text=Por vendedor', { timeout: 8000 });
    const linha = page.locator('.fin-vend tbody tr', { hasText: 'Vendedora A' }).first();
    afirmar(await linha.count() === 1, 'Vendedora A não aparece em Por vendedor');
    afirmar(/\b1\b/.test(await linha.innerText()), 'Vendedora A deveria ter 1 pedido');
    const larg = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    afirmar(larg <= 1, 'o Financeiro rola para o lado (' + larg + 'px)');
  },
  'exporta o TXT do ERP no formato codigo;quantidade': async ({ page, base }) => {
    const p = pedido(903, 'vendaa', 'Vendedora A', 20000);
    p.cliente_nome = 'José Teste';
    p.pedido_itens = [
      { id: 1, codigo: '900001', opcao_codigo: null, quantidade: 2, nome: 'Kit Teste', unidade: 'un', subtotal_centavos: 90000 },
      { id: 2, codigo: '900002', opcao_codigo: '900099', quantidade: 0.5, nome: 'Salgado Teste', unidade: 'kg', subtotal_centavos: 4500 }
    ];
    await abrirPainel(page, base, 'admin', { pedidos: [p] });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-exportar="903"]').click()]);
    const nome = dl.suggestedFilename();
    afirmar(/^\d{8}-\d{6}-DELIVERY-JOSE\.txt$/.test(nome), 'nome do arquivo fora do padrão: ' + nome);
    const fs = require('fs'); const txt = fs.readFileSync(await dl.path(), 'utf8');
    afirmar(txt === '900001;2000\r\n900099;0500\r\n', 'conteúdo do TXT mudou: ' + JSON.stringify(txt));
  },
  'ordem de produção abate o que já está pronto': async ({ page, base, viewport }) => {
    const ped = (id, status, q) => Object.assign(pedido(id, 'vendaa', 'Vendedora A', 1000), { status, data_desejada: '2099-12-23', horario: '09:00',
      pedido_itens: [{ codigo: '900001', nome: 'Kit Teste Ceia 6 pessoas', unidade: 'un', quantidade: q, unidades: null, opcao: null, opcao_codigo: null, observacao: null, produto_id: 1 }] });
    await abrirPainel(page, base, 'admin', { pedidos: [ped(911, 'confirmado', 2), ped(912, 'pronto', 3), ped(913, 'concluido', 1), ped(914, 'aguardando', 5)] });
    await page.locator('[data-aba="producao"]').first().click();
    await page.waitForSelector('#prPorHora', { timeout: 8000 });
    await page.uncheck('#prPorHora').catch(() => {});
    await page.waitForTimeout(300);
    const linha = page.locator('#prConteudo tbody tr', { hasText: 'Kit Teste Ceia' }).first();
    const cel = (await linha.locator('td').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
    afirmar(/^2 un/.test(cel[2]) && /^4 un/.test(cel[3]) && /^6 un/.test(cel[4]) && /^5 un/.test(cel[6]), 'colunas Falta/Já pronto/Total/Previsão erradas: ' + JSON.stringify(cel));
    const tot = await page.innerText('.total-geral');
    afirmar(/Falta produzir:\s*2 un/.test(tot) && /Já pronto \(2 pedidos\):\s*4 un/.test(tot), 'total geral sem o abatimento: ' + tot.replace(/\s+/g, ' '));
    if (process.env.PREVIA) await page.screenshot({ path: __dirname + '/previa-producao-' + viewport + '.png', fullPage: true });
  }
};
module.exports['mudar a situação abre o WhatsApp do cliente com a mensagem pronta'] = async ({ page, base }) => {
  await page.context().route(/wa\.me/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>whatsapp</p>' }));
  await abrirPainel(page, base, 'admin');
  const [aba] = await Promise.all([page.waitForEvent('popup'), page.locator('select[data-status="901"]').selectOption('pronto')]);
  await aba.waitForURL(/wa\.me/, { timeout: 8000 });
  const u = new URL(aba.url()), txt = u.searchParams.get('text') || '';
  afirmar(u.pathname === '/5571900000000', 'o WhatsApp abriu para o número errado: ' + u.pathname);
  afirmar(/NAT-0901/.test(txt) && /pronto para retirada/.test(txt), 'a mensagem pronta não fala da nova situação: ' + txt);
  await aba.close();
};
module.exports['se o navegador bloquear, aparece o botão para avisar o cliente'] = async ({ page, base }) => {
  await page.context().route(/wa\.me/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>whatsapp</p>' }));
  await page.addInitScript(() => { window.__abrir = window.open; var n = 0; window.open = function(){ return n++ === 0 ? null : window.__abrir.apply(window, arguments); }; });
  await abrirPainel(page, base, 'admin');
  await page.locator('select[data-status="901"]').selectOption('preparacao');
  const barra = page.locator('#avisoZap');
  await barra.waitFor({ state: 'visible', timeout: 5000 });
  afirmar(/NAT-0901/.test(await barra.innerText()) && /Em preparação/i.test(await barra.innerText()), 'a barra deveria dizer o pedido e a nova situação: ' + await barra.innerText());
  const caixa = await barra.boundingBox(), vw = page.viewportSize().width;
  afirmar(caixa.x >= 0 && caixa.x + caixa.width <= vw + 1, 'a barra saiu da tela');
  const [aba] = await Promise.all([page.waitForEvent('popup'), page.locator('#avisoZapBtn').click()]);
  await aba.waitForURL(/wa\.me/, { timeout: 8000 });
  afirmar(/em preparação/.test(new URL(aba.url()).searchParams.get('text') || ''), 'a mensagem do botão não fala da nova situação');
  await aba.close();
};
module.exports['filtro de vendedor vale para a lista e para a impressão'] = async ({ page, base }) => {
  const est = await abrirPainel(page, base, 'admin');
  await page.selectOption('#fVend', 'vendaa');
  await page.waitForFunction(() => /Imprimir os 1 pedido/.test((document.querySelector('#imprimirTodos') || {}).innerText || ''));
  afirmar(/pedido\(s\).*vendedor: Vendedora A/.test(await page.innerText('#listaPedidos .dica')), 'o resumo da lista não diz o vendedor filtrado');
  afirmar(est.urls.some(u => decodeURIComponent(u).includes('vendedor=eq.vendaa')), 'a busca não filtrou pelo vendedor');
  afirmar(await page.locator('#listaPedidos .pedido').count() === 1, 'deveria listar só o pedido da Vendedora A');
  afirmar(/Imprimir os 1 pedido/.test(await page.innerText('#imprimirTodos')), 'o botão de imprimir não acompanhou o filtro');
  await page.selectOption('#fVend', '__sem');
  await page.waitForFunction(() => /vendedor: sem vendedor/.test((document.querySelector('#listaPedidos .dica') || {}).innerText || ''));
  afirmar(est.urls.some(u => decodeURIComponent(u).includes('vendedor=is.null')), 'o filtro "Sem vendedor" não funcionou');
  afirmar(await page.locator('#listaPedidos .pedido').count() === 1 && /NAT-0902/.test(await page.innerText('#listaPedidos')), 'deveria listar só o pedido sem vendedor');
};
module.exports['configurações: prazo com hora e reabertura'] = async ({ page, base }) => {
  await abrirPainel(page, base, 'admin');
  await page.locator('[data-aba="config"], [data-aba="configuracoes"]').first().click();
  await page.waitForSelector('#cfgPrazoHora', { timeout: 8000 });
  afirmar(await page.locator('#cfgReabre').count() === 1, 'campo de reabertura não apareceu');
  await page.locator('#cfgPrazoHora').scrollIntoViewIfNeeded();
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/cfg-' + page.viewportSize().width + '.png' });
  await page.fill('#cfgWpp', '55' + '7199' + '8761234'); await page.fill('#cfgAntec', '1'); await page.fill('#cfgPrazoData', '2099-12-23'); await page.fill('#cfgPrazoHora', '12:00'); await page.fill('#cfgReabre', '2099-12-23T10:00');
  await page.locator('button:has-text("Salvar configurações"), #cfgSalvar').first().click();
  await page.waitForSelector('.msg.erro', { timeout: 5000 });
  afirmar(/depois da data e hora limite/.test(await page.locator('.msg.erro').first().innerText()), 'não avisou que a reabertura é antes do prazo');
};
module.exports['formulários exportam para PDF (todos, separados e por pedido)'] = async ({ page, base }) => {
  await abrirPainel(page, base, 'admin');
  await page.waitForSelector('#pdfTodos', { timeout: 8000 });
  if (process.env.FOTO) { await page.locator('#pdfTodos').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/pdfbar-' + page.viewportSize().width + '.png' }); }
  const fs = require('fs');
  const baixar = async seletor => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator(seletor).first().click()]); const p = await d.path(); return { nome: d.suggestedFilename(), buf: fs.readFileSync(p) }; };
  const t = await baixar('#pdfTodos');
  afirmar(/^formularios-\d{4}-\d{2}-\d{2}-\d{4}\.pdf$/.test(t.nome), 'nome do PDF: ' + t.nome);
  afirmar(t.buf.slice(0, 5).toString() === '%PDF-', 'o arquivo não é PDF');
  if (process.env.FOTO) fs.writeFileSync('/tmp/form-' + page.viewportSize().width + '.pdf', t.buf);
  const nPed = await page.locator('[data-pdf]').count();
  const paginas = (t.buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  afirmar(paginas === nPed, 'o PDF deveria ter ' + nPed + ' páginas e tem ' + paginas);
  const z = await baixar('#pdfSeparados');
  afirmar(/\.zip$/.test(z.nome) && z.buf.slice(0, 2).toString() === 'PK', 'o .zip não veio');
  const arqs = (z.buf.toString('latin1').match(/NAT-\d+[^\x00]*?\.pdf/g) || []);
  afirmar(new Set(arqs).size === nPed, 'o .zip deveria ter ' + nPed + ' PDFs: ' + [...new Set(arqs)].join(','));
  const u = await baixar('[data-pdf]');
  afirmar(/^NAT-\d+.*\.pdf$/.test(u.nome) && u.buf.slice(0, 5).toString() === '%PDF-', 'PDF do pedido: ' + u.nome);
  afirmar(await page.locator('#pdfTodos').isEnabled(), 'o botão ficou travado depois de gerar');
};
module.exports['permissões: perfil restrito não vê abas nem botões bloqueados'] = async ({ page, base }) => {
  await abrirPainel(page, base, 'atendente', { permissoes: [
    { chave: 'aba_produtos', permitido: false }, { chave: 'aba_config', permitido: false }, { chave: 'pedido_editar', permitido: false },
    { chave: 'pedido_exportar', permitido: false }, { chave: 'pedido_imprimir', permitido: false }, { chave: 'pedido_status', permitido: false }, { chave: 'pedido_inserir', permitido: false } ] });
  const aba = n => page.locator('[data-aba="' + n + '"]').isVisible();
  afirmar(!(await aba('produtos')) && !(await aba('config')), 'abas Produtos/Configurações deveriam sumir');
  afirmar(!(await aba('financeiro')), 'Financeiro some para atendente (padrão)');
  afirmar(await aba('producao') && await aba('avaliacoes'), 'abas liberadas deveriam aparecer');
  for (const sel of ['[data-editped]', '[data-exportar]', '[data-imprimir]', '[data-pdf]', '#imprimirTodos', '#fInserir', 'select[data-status]', '#loteBar'])
    afirmar(await page.locator(sel + ':visible').count() === 0, sel + ' deveria estar escondido');
};
module.exports['permissões: sem regras, atendente continua como antes'] = async ({ page, base }) => {
  await abrirPainel(page, base, 'atendente');
  afirmar(await page.locator('[data-aba="produtos"]').isVisible() && await page.locator('[data-aba="config"]').isVisible(), 'abas deveriam continuar');
  afirmar(!(await page.locator('[data-aba="financeiro"]').isVisible()), 'financeiro continua só para gerente');
  for (const sel of ['[data-editped]', '[data-exportar]', '[data-imprimir]', '#fInserir', 'select[data-status]'])
    afirmar(await page.locator(sel + ':visible').count() > 0, sel + ' deveria aparecer');
};
module.exports['permissões: administrador marca e desmarca na tabela'] = async ({ page, base }) => {
  const est = await abrirPainel(page, base, 'admin');
  await page.locator('[data-aba="config"]').click();
  await page.waitForSelector('[data-perm="atendente|aba_produtos"]', { timeout: 8000 });
  afirmar(await page.isChecked('[data-perm="atendente|aba_produtos"]'), 'padrão deveria vir marcado');
  afirmar(!(await page.isChecked('[data-perm="vendedor|aba_financeiro"]')), 'financeiro do vendedor vem desmarcado');
  if (process.env.FOTO) { await page.locator('#cardPerm').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/perm-' + page.viewportSize().width + '.png' }); }
  await page.uncheck('[data-perm="atendente|aba_produtos"]');
  await page.waitForFunction(() => /Salvo/.test((document.getElementById('permMsg') || {}).textContent || ''));
  const post = (est.perm || []).find(x => x.metodo === 'POST');
  afirmar(post && /"papel":"atendente"/.test(post.corpo) && /"chave":"aba_produtos"/.test(post.corpo) && /"permitido":false/.test(post.corpo), 'não gravou a permissão: ' + (post && post.corpo));
};
module.exports['lote: seleciona todos de qualquer situação'] = async ({ page, base }) => {
  await abrirPainel(page, base, 'admin');
  await page.waitForSelector('#loteDe');
  const opcoes = await page.locator('#loteDe option').evaluateAll(os => os.map(o => o.value));
  afirmar(opcoes.length >= 1, 'lista de situações vazia');
  if (process.env.FOTO) { await page.locator('#loteBar').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/lote-' + page.viewportSize().width + '.png' }); }
  for (const st of opcoes) {
    await page.locator('#loteLimpar').click();
    await page.selectOption('#loteDe', st);
    await page.locator('#loteConf').click();
    const esperado = await page.evaluate(s => [...document.querySelectorAll('select[data-status]')].filter(x => x.value === s).length, st);
    const marcados = await page.locator('[data-selped]:checked').count();
    afirmar(marcados === esperado && marcados > 0, st + ': marcou ' + marcados + ', esperado ' + esperado);
  }
};
module.exports['campanhas: guardar e ativar a loja'] = async ({ page, base }) => {
  const cats = LOJA.categorias;
  const campanha = { id: 'cteste', nome: 'Dia a dia', salvo_em: '2026-12-30T12:00:00Z', config: { tema: 'dia_a_dia', prazo_hora: '' }, categorias_ativas: [cats[0].id] };
  const est = await abrirPainel(page, base, 'admin', { config: [{ chave: 'tema', valor: 'natal_vinho' }, { chave: 'whatsapp', valor: '557100000000' }, { chave: 'campanhas', valor: [campanha] }] });
  await page.locator('[data-aba="config"]').click();
  await page.waitForSelector('[data-campativar="cteste"]', { timeout: 8000 });
  if (process.env.FOTO) { await page.locator('#cardCamp').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/camp-' + page.viewportSize().width + '.png' }); }
  page.on('dialog', d => d.type() === 'prompt' ? d.accept('Natal 2026') : d.accept());
  await page.locator('#campGuardar').click();
  await page.waitForFunction(() => /guardada/.test(document.getElementById('campMsg').textContent));
  const g = (est.escritas || []).find(x => x.t === 'configuracoes' && /"chave":"campanhas"/.test(x.corpo));
  afirmar(g && /Natal 2026/.test(g.corpo) && /"tema":"natal_vinho"/.test(g.corpo) && /Dia a dia/.test(g.corpo), 'não guardou a campanha com o retrato da loja');
  afirmar(!/"whatsapp"/.test(g.corpo.replace(/"chave":"campanhas"/, '')), 'o WhatsApp não deveria entrar na campanha');
  est.escritas = [];
  await page.locator('[data-campativar="cteste"]').click();
  await page.waitForFunction(() => /ativada/.test((document.getElementById('campMsg') || {}).textContent || ''), null, { timeout: 8000 });
  const cfg = est.escritas.find(x => x.t === 'configuracoes');
  afirmar(cfg && /"chave":"tema","valor":"dia_a_dia"/.test(cfg.corpo), 'não aplicou o tema da campanha: ' + (cfg && cfg.corpo));
  const liga = est.escritas.find(x => x.t === 'categorias' && /"ativo":true/.test(x.corpo)), desl = est.escritas.find(x => x.t === 'categorias' && /"ativo":false/.test(x.corpo));
  afirmar(liga && liga.u.includes('id=in.(' + cats[0].id + ')'), 'não colocou a categoria da campanha na loja');
  afirmar(!cats.slice(1).length || (desl && !desl.u.includes('(' + cats[0].id + ',')), 'não tirou as outras categorias');
};
