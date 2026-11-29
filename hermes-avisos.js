/* Avisos falados pelo Hermes para a Bruna (e demais usuários do EscalaMed).
 *
 * Como editar
 * ───────────
 * 1. Coloque cada aviso neste array (`window.HERMES_AVISOS`).
 * 2. Campos:
 *      id          — identificador único, obrigatório. Se mudar o texto de um
 *                    aviso já ouvido, use um id novo (senão o badge não volta).
 *      texto       — o que o Hermes vai falar, obrigatório.
 *      inicio      — data/hora de início, opcional, ISO 8601
 *                    (ex.: "2026-12-01T08:00:00-03:00"). Antes disso o aviso
 *                    não aparece.
 *      fim         — data/hora de fim, opcional, no mesmo formato. Depois
 *                    disso o aviso some.
 *      prioridade  — número opcional; quanto maior, mais cedo ele é falado
 *                    (padrão 0). Em empate, vale a ordem deste arquivo.
 * 3. Aliases aceitos: dataInicio/dataFim (iguais a inicio/fim).
 * 4. Os avisos ouvidos ficam em localStorage (`escalamed.hermesAvisosOuvidos`)
 *    no aparelho de quem ouviu. Para reouvir no teste, apague essa chave.
 * 5. Troque os 2 itens de EXEMPLO abaixo pelos avisos de verdade. Deixe o
 *    texto começando com "Aviso de exemplo:" só enquanto forem recados de teste.
 */
(function (root) {
  'use strict';

  root.HERMES_AVISOS = [
    {
      id: 'exemplo-1',
      texto: 'Aviso de exemplo: Bruna, este é só um recado de teste do Hermes, para conferir o botão de ouvir avisos.',
      prioridade: 10
    },
    {
      id: 'exemplo-2',
      texto: 'Aviso de exemplo: este é o segundo recado de teste. Quando os avisos de verdade chegarem, estes dois saem da lista.',
      prioridade: 5
    }
    // Exemplo com prazo (descomente e ajuste quando for usar):
    // {
    //   id: 'troca-exemplo',
    //   texto: 'Aviso de exemplo: há uma troca pendente para conferir.',
    //   inicio: '2026-11-28T08:00:00-03:00',
    //   fim: '2026-12-31T23:59:59-03:00',
    //   prioridade: 20
    // }
  ];
})(typeof window !== 'undefined' ? window : this);
