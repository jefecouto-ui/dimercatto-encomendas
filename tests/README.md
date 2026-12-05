# Testes automáticos

Testam a loja (`index.html`) e o painel (`admin.html`) num navegador de verdade, no tamanho de computador e de celular.
O Supabase é simulado: os testes não leem nem gravam nada no banco e usam só produtos e clientes fictícios (`fixtures/`).

Rodar no computador: `cd tests && npm install --no-save playwright && npx playwright install chromium && node run.js`

No GitHub, rodam sozinhos a cada envio (`.github/workflows/testes.yml`). Se falharem, o envio fica com ✗ e as telas das falhas ficam guardadas na execução.
Ao criar ou mudar uma função da loja ou do painel, acrescente ou ajuste o teste correspondente aqui.

## Segurança do banco (diária)

`seguranca-producao.js` roda todo dia no GitHub (`.github/workflows/seguranca.yml`) contra o banco real, como um visitante sem login: confere que as tabelas com dados de clientes recusam leitura, que alterações e funções da equipe são recusadas e que o cardápio continua público. Só lê; as tentativas de alteração gravam o mesmo valor que já existe ou miram um registro inexistente, e não há tentativa de cadastrar nada. Se algo ficar exposto, o GitHub avisa por e-mail.
