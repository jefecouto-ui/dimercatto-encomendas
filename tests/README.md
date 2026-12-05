# Testes automáticos

Testam a loja (`index.html`) e o painel (`admin.html`) num navegador de verdade, no tamanho de computador e de celular.
O Supabase é simulado: os testes não leem nem gravam nada no banco e usam só produtos e clientes fictícios (`fixtures/`).

Rodar no computador: `cd tests && npm install --no-save playwright && npx playwright install chromium && node run.js`

No GitHub, rodam sozinhos a cada envio (`.github/workflows/testes.yml`). Se falharem, o envio fica com ✗ e as telas das falhas ficam guardadas na execução.
Ao criar ou mudar uma função da loja ou do painel, acrescente ou ajuste o teste correspondente aqui.
