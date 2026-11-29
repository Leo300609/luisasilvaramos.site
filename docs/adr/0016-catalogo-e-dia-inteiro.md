# ADR 0016 · Catálogo com opções e ocasiões, dia inteiro da noiva e perfil da cliente

Status: **Aceito** · Data: 2026-11-29

## Contexto

A Luísa redefiniu os serviços (nov/2026):

- **Social** (R$ 100), com uma lista de ocasiões (aniversários, confraternizações…);
- **Eventos e Festas** (R$ 280), com abas Casamento, Formatura e Aniversários, e dentro de
  cada aba a cliente diz quem ela é no evento (madrinha, formanda, parente…);
- **Noiva**, com duas opções de preço: Pré-wedding (R$ 100) e O grande dia (R$ 500);
- "teste prévio opcional" em algumas ocasiões, combinado pelo WhatsApp;
- toda make leva até 2 h (margem para refazer); **no grande dia a agenda fica inteira para a
  noiva**: ela vai ao local horas antes e fica até o fim da festa.

Ela também pediu que o passo "Seus dados" pergunte, com opções para marcar: como quer ser
chamada, idade, tipo de pele, marcas na pele e se tem alergia (e quais).

## Decisão

1. **Dados no serviço, não no código:** colunas `includes text[]`, `trial_optional`,
   `occasions jsonb` (`[{name, tagline, trialOptional, roles[]}]`) e `options jsonb`
   (`[{label, priceCents, fullDay}]`). Tudo editável em Ajustes → Serviços. O JSON é validado
   com zod na escrita e lido defensivamente (`readOptions`/`readOccasions`: dado ruim vira lista
   vazia, nunca derruba a página).
2. **O servidor resolve a escolha** (`resolveServiceChoice`): preço, nome ("Noiva · O grande
   dia"), dia inteiro, ocasião e papel vêm da linha do serviço; o navegador manda só o índice da
   opção e os nomes escolhidos, que precisam existir. O agendamento guarda o snapshot
   (`service_name`, `price_cents`, `option_label`, `occasion`, `occasion_role`,
   `trial_requested`, `full_day`).
3. **Dia inteiro:** um único "horário" por dia, de 00:00 a 00:00 do dia seguinte (local), só em
   dia aberto, respeitando a antecedência mínima a partir da abertura, sem nenhum outro
   agendamento ou bloqueio no dia. Deslocamento e folga ficam dentro do dia (gravados como 0;
   a taxa continua cobrada). A constraint EXCLUDE existente impede qualquer sobreposição, sem
   regra nova no banco. Dias fechados continuam fechados (a Luísa abre o dia em Horários ou
   agenda pelo painel).
4. **Perfil da cliente** (`profile_enc`): JSON cifrado como os demais campos sensíveis. Marcas
   na pele e alergias são dado de saúde (LGPD art. 11): exigem o mesmo consentimento expresso das
   alergias e são apagados com elas, 30 dias depois do atendimento (job horário) e na
   anonimização.
5. **Migração 0008** adiciona as colunas e aplica o catálogo novo por `slug` (social, eventos,
   noiva); "formatura" é desativada (vive dentro de Eventos e Festas). Agendamentos antigos não
   mudam: guardam o próprio snapshot.

## Consequências

- Novos tipos de opção/ocasião não exigem deploy: a Luísa cadastra no painel (até 3 opções e
  5 abas por serviço).
- Um dia com qualquer atendimento deixa de aparecer para "O grande dia", e vice-versa.
- O texto curto do cartão de Eventos e Festas e da página inicial foi escrito por nós; a Luísa
  pode trocar em Ajustes (cartão do agendamento) — a página inicial ainda é conteúdo estático
  (`src/content/site.ts`).
