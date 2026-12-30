# Cópia de segurança do banco

Todo dia, entre 4h e 5h, o script `drive.gs` pede uma cópia à função `copiar-banco` e guarda na pasta "Cópias do Fynance" do Google Drive. Ficam as dos últimos 30 dias e a primeira de cada mês. Se falhar, o Google avisa por e-mail quem instalou.

A cópia tem os dados do Fynance e as contas de acesso. Ela é compactada e trancada com a `COPIA_SENHA`. **Sem a senha, ninguém abre as cópias.** Se trocar a senha, as cópias antigas continuam com a anterior.

## Instalar
1. Em script.google.com, crie um projeto com o conteúdo de `drive.gs` e rode `preparar`.
2. No Supabase, em Edge Functions > Secrets, crie `COPIA_CHAVE` (o valor que apareceu) e `COPIA_SENHA` (sua, com 14 caracteres ou mais).
3. Rode `copiar` e veja o arquivo no Drive.

## Restaurar
Restaure em um projeto novo do Supabase, nunca direto no que está em uso: o arquivo apaga e regrava as tabelas.

1. Rode os arquivos de `banco/` em ordem, para criar as tabelas e as regras.
2. Abra e grave a cópia (o comando pede a senha):

```sh
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in fynance-AAAA-MM-DD.sql.gz.enc | gunzip > copia.sql
PGOPTIONS="-c fynance.restaurar=sim" psql "ENDERECO_DO_BANCO_NOVO" -f copia.sql
rm copia.sql
```

3. Troque o endereço e a chave pública em `config.js`, publique as funções e recrie os segredos.
4. A verificação em duas etapas não vem na cópia. Quem usava entra só com a senha e ativa de novo em Ajuda.
