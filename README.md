## Trocas: origem da troca anterior e "PS Clínico P3" (v4.49, 10/12/2026)

- Quando uma troca falha porque **quem sai não tem plantão nesse horário**, o app e o banco procuram se ele era o médico da **escala original** (original_doctor_id) de um plantão que se sobrepõe ao horário e que já passou para outra pessoa por troca aplicada. Se sim, o motivo e a observação passam a dizer: "Já previsto na escala original (setor/escala, dia hora–hora); todavia [quem sai] trocou em dd/mm/aaaa com [quem assumiu] (troca id). Hoje o plantão está com [ocupante atual]."
- Vale para Aplicar, auto-aplicação (a observação de "Revisar:" traz o texto) e Aplicar com anotação. No Aplicar com anotação o banco **não cria plantão duplicado** nesse caso: grava a explicação na observação, não muda o status e devolve o texto.
- "PS Clínico P3", "P3-PS Clínico" e "Observação Clínica P3" passam a casar com PRONTO SOCORRO → "3º plantonista" (P2 → Decisão clínica, P1 → Emergência), só quando o texto diz PS/Pronto-Socorro com clínico/observação/P1–P3. Acaba o erro "Não achei a escala do setor".
- Banco: migração `supabase/migrations/20261210_v449_origem_troca_anterior.sql` (desfazer: `..._DESFAZER.sql`): funções wa_txt_alias, _wa_origem_anterior, whatsapp_swap_origem; muda _wa_plano, apply_whatsapp_swap_forcado e wa_motivo_revisar.
- Backup do app v4.48: `/workspace/escalamed_v3/app_backup_v448_20261210/`.

## Trocas: "Aplicar com anotação" não volta mais para pronta (v4.48, 10/12/2026)

- Causa (logs de 09/12 17:05): o "Aplicar com anotação" aplicou a troca da Luísa (e3913f35) e gravou aplicada; 2 s depois um "Aplicar" normal foi chamado, o banco recusou ("Registro já aplicado", HTTP 400) e o tratamento de falha do app regravou o status como pronta (importada). Depois houve 2 salvamentos de Editar (17:05:15 e 17:05:18) que também gravavam pronta se a tela estivesse desatualizada.
- Correção no app: antes de gravar uma falha do Aplicar, o app lê o status atual no banco; se já está aplicada (ou o banco respondeu "já aplicado ou descartado"), não mexe no status nem na observação. Ao salvar Editar, o status que vale é o do banco.
- Backup do app v4.47: `/workspace/escalamed_v3/app_backup_v447_20261210/`.

## Trocas: auto-aplicação e fim da aba "Prontas para aplicar" (v4.47, 10/12/2026)

- A aba **Prontas para aplicar** saiu. Ficam Todas, **A revisar**, Aplicadas, Descartadas e Problemas.
- Trocas prontas são aplicadas **na hora, pelo banco** (gatilho `whatsapp_swaps_prontas_para_revisar` → `apply_whatsapp_swap`, nunca a forçada). Se o plano falha, a troca vai para A revisar com o motivo no começo da observação; troca 72407a4b nunca é tocada. Migração: `supabase/migrations/20261210_auto_aplicar_trocas.sql` (desfazer: `..._DESFAZER.sql`).
- Revisar / Revisar todas agora devolvem a troca para **A revisar** (antes: Prontas). Qualquer troca que ainda esteja 'importada' aparece em A revisar, para nada ficar escondido.
- Ao salvar uma revisão (Editar), a mensagem mostra o resultado real: aplicada automaticamente ou enviada para A revisar com o motivo.
- Dados (10/12): as 37 trocas de Prontas foram aplicadas. Backup: `/workspace/trocas_v443/backup_*_20261210_antes_aplicar_todas.json` e tabelas `escalamed_backup.*_20261210`; desfazer: `/workspace/trocas_v443/desfazer_20261210_aplicar_todas.sql`. Backup do app v4.46: `/workspace/escalamed_v3/app_backup_v446_20261210/`.

## Trocas: falha no Aplicar leva a troca para A revisar (v4.46, 10/12/2026)

- Substitui a regra da v4.44. Quando o Aplicar falha (sobreposição, sem plantão, ambíguo, erro), a troca sai de "Prontas para aplicar" e vai para **A revisar** (status `a_revisar`), com o aviso amarelo "Não aplicada: …" e a observação existente mantida. "já refletida" continua indo para Aplicadas.
- Em A revisar a troca mostra o aviso e os botões Editar, Aplicar, Aplicar com anotação, Revisar e Problema (Problema continua levando para Problemas).
- Dados: 6 trocas que estavam em Prontas com falha registrada foram movidas para `a_revisar` (e3913f35, 3bed64a0, 38b17996, 9c1afbf1, 60ab6193, b26b5589). Backup: `/workspace/trocas_v443/backup_whatsapp_swaps_20261210_antes_v446.json`; desfazer: `/workspace/trocas_v443/desfazer_v446_a_revisar.sql`.

## Trocas: botão "Aplicar com anotação" (v4.45, 09/12/2026)

- Nas abas Prontas para aplicar, A revisar e Problemas, cada troca ganha o botão **Aplicar com anotação**, ao lado de Aplicar (mesmo perfil: MASTER).
- Abre uma janela com o campo **Anotação (obrigatória)**, já preenchido com o motivo da última falha ("Não aplicada em …"), e os botões Confirmar e Cancelar. Campo vazio é recusado.
- Confirmar chama a RPC nova `apply_whatsapp_swap_forcado(id, anotacao)` (security definer, só MASTER). Aplica só aquela troca: com sobreposição de quem entra (o trecho aplicado fica com status `conflito`, a "duplicidade na escala" que o sistema já usa, porque a regra `shifts_no_overlap` do banco não aceita exceção por sessão); sem plantão de quem sai (cria o plantão de quem entra no setor da troca, no horário dela); ambíguo (usa o plantão mais compatível com o setor da troca). A anotação, com quem aplicou e quando, fica na observação da troca e no `source_text` do plantão, e aparece em destaque verde no card em Aplicadas.
- O Aplicar normal não mudou e continua bloqueando a sobreposição.
- Banco: `supabase/migrations/20261209_v445_aplicar_com_anotacao.sql` e `..._DESFAZER.sql`.

## Trocas: falha no Aplicar mantém a troca em Prontas (v4.44, 09/12/2026)

- Quando o Aplicar falha (sobreposição, sem plantão, ambíguo, sem horário ou erro), a troca continua em "Prontas para aplicar". O motivo aparece numa janela e em destaque amarelo no status da linha ("Não aplicada: …"). Só o botão "Problema" leva a troca para Problemas.
- Aplicada e já refletida continuam indo para Aplicadas (já refletida sem mexer na escala).

## Trocas do WhatsApp: tela não quebra mais e o Aplicar tira a troca de Prontas (v4.43, 09/12/2026)

- Tela Trocas: se os dados ainda não foram carregados (S.data nulo), a tela mostra "Carregando" e carrega os dados, em vez de "Erro ao montar a tela: Cannot read properties of null (reading 'whatsapp')". Itens nulos na lista são ignorados.
- Botão Aplicar: quando o banco responde ja_refletida, a troca vai para Aplicadas (só status/observação, escala não muda). Sobreposição, sem plantão, ambíguo, sem horário ou erro: a troca vai para Problemas com o motivo, e o motivo aparece numa janela.

## Radar de Pareceres: linha "Internado desde …" em destaque amarelo (v4.42, 09/12/2026)
- Nos cartões do Radar, a linha de contexto do paciente ("Internado desde dd/mm/aaaa", e "· N evoluções de X antes do pedido" quando houver) passa a ser um selo com fundo amarelo claro (#FFF3C4), texto e borda âmbar escuro (#8A6100), em negrito e sem itálico. Só estilo; nada mais mudou.

## Trocas: virada de dia, troca parcial, médico novo e só a sobreposição bloqueia (v4.41, 09/12/2026)
- **Fim menor que o início** (ex.: 19:00–07:00) vale como dia seguinte, no Editar, no aplicar do app e na função do banco; início = fim = 24 h.
- **Troca parcial:** meio plantão ou só algumas horas (ex.: plantão 07–19, troca 07–13 ou 10–14). Ao aplicar, o plantão é **partido**: o trecho trocado vai para quem entra e o resto continua com o titular (o titular original fica nos dois pedaços). Troca que cobre **vários blocos seguidos** (07–13 + 13–19, ou 19:00–23:59 + 00:00–07:00) vale para todos os blocos.
- **Quem entra sem cadastro ou sem habilitação no setor** não bloqueia: a habilitação é incluída ao aplicar; se o nome não existir na tabela de médicos, o cadastro é criado com o nome da troca (origem 'cadastro', sem CRM/matrícula, observação pedindo para confirmar).
- **Única trava: sobreposição.** Se quem entra já tem plantão (qualquer setor/tipo) dentro do horário trocado, a troca não é aplicada e a tela mostra a mensagem com os plantões que se sobrepõem. Nada é gravado nesses casos.
- Banco (`supabase/migrations/20261209_v441_trocas_parciais.sql`, desfazer em `..._DESFAZER.sql`): `apply_whatsapp_swap` nova (retorna aplicada | sem_plantao | ja_refletida | sobreposicao | ambiguo); `whatsapp_swap_plano(id)` (só leitura, MASTER) mostra o que a troca faria; `guard_shift` deixa encurtar o plantão só dentro dessa função (flag `escalamed.particao`). Backups: `escalamed_backup.{whatsapp_swaps,shifts,swaps}_20261209`, `trocas_parciais_20261209/`, `app_backup_v440_antes_trocas_20261209/`.
- Teste: `tests/e2e_trocas_parciais.py` (demonstração) e transação revertida no banco real (partido, 24 h, vários blocos, médico novo, sobreposição).

# EscalaMed · HMPGL

Cópia estática do EscalaMed (v4.25) no GitHub Pages, para acesso na rede da prefeitura (onde `netlify.app` fica bloqueado).

- Site: https://eleicao2028foz.github.io/escalamed-hmpgl/
- O site em https://escalamed-hmpgl.netlify.app continua no ar e não foi alterado.

Os dados ficam no Supabase (com RLS). Este repositório só tem o aplicativo estático e a chave pública `anon`.
