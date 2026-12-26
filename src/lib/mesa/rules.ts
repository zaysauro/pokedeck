/**
 * Quick rules, written for this table in our own words. The same pages feed the book on the page and
 * the one inside the headset, so keep each page short: a title and up to seven lines.
 */
export interface RulePage { title: string; lines: string[] }
export const RULES: RulePage[] = [
  { title: "Como se vence", lines: [
    "Pegue todos os seus 6 prêmios. A cada Pokémon do adversário que você nocauteia, pega prêmios.",
    "Ou deixe o adversário sem nenhum Pokémon em jogo.",
    "Ou o adversário precisa comprar no começo do turno e o baralho dele acabou.",
    "O baralho tem 60 cartas, com até 4 de mesmo nome (energia básica não tem limite) e pelo menos 1 Pokémon Básico.",
  ] },
  { title: "Preparação", lines: [
    "A mesa embaralha, dá 7 cartas a cada um e sorteia quem começa.",
    "Coloque um Pokémon Básico como Ativo e, se quiser, até 5 no Banco. Eles ficam virados para baixo.",
    "Sem Básico na mão? Use Trocar mão: ela volta ao baralho e você compra 7 novas. O adversário pode comprar 1 carta extra.",
    "Toque em Estou pronto. Com os dois prontos, a mesa separa 6 prêmios para cada um e vira os Pokémon.",
  ] },
  { title: "O seu turno", lines: [
    "1. Compre uma carta. A mesa já faz isso por você.",
    "2. Faça, na ordem que quiser, o que a página seguinte explica.",
    "3. Ataque, se puder: toque no nome do ataque ou arraste o seu Ativo até o Ativo do adversário.",
    "4. O ataque encerra o turno. Sem atacar, toque em Passar turno.",
    "No primeiro turno da partida, quem começa não ataca e não usa Apoiador.",
  ] },
  { title: "O que fazer no turno", lines: [
    "Energia: ligue 1 carta da mão a um dos seus Pokémon, uma vez por turno.",
    "Básicos: coloque quantos quiser no Banco, até o limite de 5.",
    "Evoluir: coloque a evolução sobre o Pokémon. Não vale no primeiro turno de cada jogador, nem para quem entrou em jogo neste turno.",
    "Treinador: Itens e Ferramentas à vontade, 1 Apoiador e 1 Estádio por turno.",
    "Recuar: uma vez por turno, descarte a energia do custo e troque o Ativo por um do Banco.",
    "Habilidades: use as que a carta permitir.",
  ] },
  { title: "Atacar", lines: [
    "O Ativo precisa ter ligadas as energias pedidas pelo ataque. Elas continuam ligadas, a menos que a carta mande descartar.",
    "Dano: comece pelo valor do ataque e some os bônus das cartas.",
    "Fraqueza: em geral dobra o dano (×2). Resistência: em geral tira 30. Não valem para Pokémon no Banco.",
    "A mesa confere a energia, calcula o dano e joga as moedas. Você só informa o que ela não consegue contar.",
    "Se o dano chega ao PS, ele é nocauteado.",
  ] },
  { title: "Nocaute e prêmios", lines: [
    "O Pokémon e tudo que está ligado a ele vão sozinhos para o descarte.",
    "Quem nocauteou recebe 1 prêmio. São 2 se o Pokémon for ex, EX, GX ou V, e 3 se for VMAX ou Mega Evolução ex. A carta diz quantos.",
    "O dono do nocauteado escolhe um Pokémon do Banco para ser o novo Ativo.",
    "Sem Pokémon para colocar no lugar, perde a partida.",
  ] },
  { title: "Condições especiais", lines: [
    "Envenenado: 10 de dano entre os turnos.",
    "Queimado: 20 de dano entre os turnos. Depois jogue a moeda: com cara, sara.",
    "Adormecido: não ataca nem recua. Entre os turnos, jogue a moeda: com cara, acorda.",
    "Paralisado: não ataca nem recua no próximo turno do dono. Sara no fim desse turno.",
    "Confuso: ao atacar, jogue a moeda. Com coroa, o ataque falha e ele recebe 30 de dano.",
    "Ir para o Banco ou evoluir cura todas. Dormir, paralisar e confundir se substituem.",
  ] },
  { title: "Usar esta mesa", lines: [
    "Arraste a carta até o lugar dela, ou toque nela para ver as opções. No headset, pegue e solte.",
    "Item ou Apoiador solto sobre a mesa é usado e vai para o descarte.",
    "Arraste um Pokémon do Banco até o Ativo para trocar os dois.",
    "Procurar abre o seu baralho. Ao fechar, ele é embaralhado.",
    "A mesa aplica o dano e os efeitos comuns dos ataques. Habilidades, Treinadores e textos raros, vocês resolvem.",
    "Se uma carta contradiz as regras, vale o que está na carta.",
  ] },
];
