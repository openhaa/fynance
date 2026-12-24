# Fynance

Controle financeiro familiar, item a item. Site estático (GitHub Pages) com login e banco no Supabase: https://fynance.ynfra.pro

## Permissões
Cada controle pertence a quem o criou. O dono convida pessoas como administrador, só lançamento ou só leitura.
As regras ficam no banco (`banco/`), com RLS em todas as tabelas. O repositório é público: nunca envie planilhas, extratos ou chaves secretas.

## Detalhado no lugar do genérico
Extratos e faturas entram como transações genéricas. Quando a compra detalhada aparece, ela substitui a genérica (valor igual e até 3 dias de diferença).
Se houver mais de uma compra possível, o lançamento vai para **Conferir**.

## Testes
- `node --test tests/regras.test.mjs tests/metricas.test.mjs`
- `node tests/tela.test.mjs` (precisa do Playwright)
- `psql -f tests/banco.sql` em um Postgres 16 vazio e descartável

Inspirado no [broke](https://github.com/nextwork-projects/broke), da NextWork.
