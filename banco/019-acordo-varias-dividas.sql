-- Uma proposta pode incluir outras dívidas do mesmo credor, como duas parcelas cobradas juntas.
alter table public.negociacoes add column cobre uuid[] not null default '{}' check (cardinality(cobre) <= 50);
