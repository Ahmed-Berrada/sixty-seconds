export const LANGS = ['fr', 'en'] as const
export type Lang = (typeof LANGS)[number]

const fr = {
  title: 'Soixante secondes, tenir un marché',
  description: 'Un jeu d’une minute : affiche un prix d’achat et un prix de vente, sans te faire piéger.',
  brand: 'Soixante secondes',
  headline: 'Soixante secondes pour tenir un marché',
  intro: 'Affiche un prix d’achat et un prix de vente. Gagne l’écart, sans te faire piéger par ceux qui en savent plus que toi.',
  play: 'Jouer une minute',
  fractal: 'Trois traits, chacun remplacé par le même motif, six fois de suite : la courbe ressemble déjà à un marché. L’idée est de Benoît Mandelbrot.',
  fractalAlt: 'Fractale de Mandelbrot qui se dessine et devient une courbe de prix',
  simulated: 'Marché simulé. Aucun argent réel, aucun conseil.',
  briefTitle: 'Tes deux prix suivent le marché, avec du retard',
  brief1: 'Prix serrés : tu échanges souvent et tu gagnes un peu à chaque fois.',
  brief2: 'Quand les barres deviennent rouges, un saut arrive peut-être. Écarte tes prix.',
  brief3: 'Trop d’actions en stock ? Baisse tes prix pour en vendre, monte-les pour en acheter.',
  briefTouch: 'Glisse sur le graphique ou touche les boutons.',
  briefKeys: 'Flèches du clavier, souris ou molette.',
  start: 'Commencer',
  challenged: (s: string) => `On te défie sur cette minute : ${s} à battre, score déclaré par son auteur.`,
  oldChallenge: 'Ce lien ne correspond pas aux règles actuelles. Voici une minute normale.',
  gain: 'Gain', stock: 'Stock', time: 'Temps', seconds: (n: number) => `${n} s`,
  chipBuy: 'Achat', chipSell: 'Vente',
  tighter: 'Serrer', wider: 'Écarter', lower: 'Baisser', higher: 'Monter',
  hintStart: 'Reste serré tant que c’est calme.',
  hintBurst: 'Les échanges accélèrent : écarte tes prix.',
  hintLong: 'Stock plein : baisse tes prix pour vendre.',
  hintShort: 'Stock vide à l’excès : monte tes prix.',
  paused: 'En pause', resume: 'Reprendre', quit: 'Quitter',
  chartAlt: 'Graphique du marché simulé avec tes deux prix. Flèches gauche et droite : serrer et écarter. Haut et bas : monter et baisser.',
  won: (s: string) => `Tu as gagné ${s}`, lost: (s: string) => `Tu as perdu ${s}`, flat: 'Tu finis à zéro',
  whyWon: 'Tes écarts ont payé plus que les sauts ne t’ont coûté.',
  whyWonStock: 'Ton stock a pris de la valeur. De la chance, plus que des écarts gagnés.',
  whyAdverse: 'Les mieux informés t’ont pris tes prix juste avant les sauts.',
  whyStock: 'Ton stock a perdu de la valeur pendant que le prix bougeait.',
  whyIdle: 'Tes prix étaient trop loin : presque personne n’a échangé avec toi.',
  whySpread: 'Tu n’as pas assez gagné sur tes écarts.',
  spread: 'Écart gagné', spreadHelp: 'La distance entre ton prix et le marché, à chaque échange.',
  adverse: 'Sélection adverse', adverseHelp: 'Le mouvement du marché dans la seconde qui suit.',
  inventory: 'Stock', inventoryHelp: 'La valeur de ton stock ensuite, et sa revente à la fin.',
  replayTitle: 'Ton pire moment, au ralenti', replayCost: (s: string) => `${s} en deux secondes`, noWorst: 'Aucune perte marquante.',
  board: 'Sur la même minute', you: 'Toi', robot: 'robot', best: 'Ton record', challenger: 'Ton défi (déclaré)',
  still: 'Immobile', stillHelp: 'ne touche à rien',
  distant: 'Prudent', distantHelp: 'reste très loin du marché',
  balanced: 'Équilibriste', balancedHelp: 'surveille son stock, ignore les rafales',
  attentive: 'Attentif', attentiveHelp: 's’écarte quand ça accélère',
  same: 'Rejouer cette minute', fresh: 'Nouvelle minute', share: 'Bats mon score', copied: 'Lien copié',
  shareText: (s: string) => `J’ai fait ${s} en tenant un marché pendant une minute. Même minute, à toi :`,
  copyByHand: 'Copie ce lien :',
  howTitle: 'Sous le capot',
  how1Title: 'Un vrai carnet d’ordres', how1: 'Un moteur en C++20 tient chaque ordre, priorité au prix puis au temps. Tes deux prix y attendent leur tour, comme les autres.',
  how2Title: 'La même minute, au bit près', how2: 'Calcul en entiers, hasard écrit dans le projet. g++, clang et WebAssembly donnent les mêmes échanges, et chaque version le vérifie.',
  how3Title: 'Équilibré par des robots', how3: 'Des robots jouent 300 marchés neufs. Celui qui ne bouge pas perd, celui qui fuit ne gagne rien, l’attentif gagne.',
  agents: 'Conçu par Ahmed Berrada.',
  source: 'Voir le code', chartBy: 'Graphique : Lightweight Charts™ de TradingView', licence: 'licences',
  speed: 'Une seconde de jeu vaut une minute de marché.', fingerprint: 'Empreinte de la partie',
  failed: 'Le jeu n’a pas pu se charger. Recharge la page, ou essaie un navigateur plus récent.',
  language: 'English',
}

type Text = typeof fr

const en: Text = {
  title: 'Sixty Seconds, make a market',
  description: 'A one-minute game: show a price to buy and a price to sell, without getting picked off.',
  brand: 'Sixty Seconds',
  headline: 'Sixty seconds to make a market',
  intro: 'Show a price to buy and a price to sell. Earn the spread, without getting picked off by people who know more than you.',
  play: 'Play one minute',
  fractal: 'Three strokes, each replaced by the same pattern, six times over: the line already looks like a market. The idea is Benoît Mandelbrot’s.',
  fractalAlt: 'Mandelbrot’s fractal drawing itself into a price chart',
  simulated: 'Simulated market. No real money, no advice.',
  briefTitle: 'Your two prices follow the market, a little late',
  brief1: 'Tight prices: you trade often and earn a little each time.',
  brief2: 'When the bars turn red, a jump may be coming. Widen your prices.',
  brief3: 'Holding too many shares? Lower your prices to sell, raise them to buy.',
  briefTouch: 'Drag on the chart or tap the buttons.',
  briefKeys: 'Arrow keys, mouse or wheel.',
  start: 'Start',
  challenged: (s) => `You are challenged on this minute: ${s} to beat, as claimed by the sender.`,
  oldChallenge: 'This link does not match the current rules. Here is a regular minute.',
  gain: 'Profit', stock: 'Inventory', time: 'Time', seconds: (n) => `${n} s`,
  chipBuy: 'Buy', chipSell: 'Sell',
  tighter: 'Tighten', wider: 'Widen', lower: 'Lower', higher: 'Raise',
  hintStart: 'Stay tight while it is calm.',
  hintBurst: 'Trades are speeding up: widen your prices.',
  hintLong: 'Inventory full: lower your prices to sell.',
  hintShort: 'Short to the limit: raise your prices.',
  paused: 'Paused', resume: 'Resume', quit: 'Quit',
  chartAlt: 'Chart of the simulated market with your two prices. Left and right arrows: tighten and widen. Up and down: raise and lower.',
  won: (s) => `You made ${s}`, lost: (s) => `You lost ${s}`, flat: 'You end at zero',
  whyWon: 'Your spreads paid more than the jumps cost you.',
  whyWonStock: 'Your inventory gained value. Luck, more than spreads earned.',
  whyAdverse: 'Better-informed traders took your prices just before the jumps.',
  whyStock: 'Your inventory lost value while the price was moving.',
  whyIdle: 'Your prices were too far away: hardly anyone traded with you.',
  whySpread: 'You did not earn enough on your spreads.',
  spread: 'Spread earned', spreadHelp: 'The distance between your price and the market, on each trade.',
  adverse: 'Adverse selection', adverseHelp: 'How the market moved in the second that followed.',
  inventory: 'Inventory', inventoryHelp: 'What your position was worth after that, and its sale at the end.',
  replayTitle: 'Your worst moment, in slow motion', replayCost: (s) => `${s} in two seconds`, noWorst: 'No loss worth showing.',
  board: 'On the same minute', you: 'You', robot: 'robot', best: 'Your best', challenger: 'Your challenger (claimed)',
  still: 'Still', stillHelp: 'never touches anything',
  distant: 'Distant', distantHelp: 'stays far from the market',
  balanced: 'Balanced', balancedHelp: 'watches its inventory, ignores bursts',
  attentive: 'Attentive', attentiveHelp: 'steps back when trades speed up',
  same: 'Replay this minute', fresh: 'New minute', share: 'Beat my score', copied: 'Link copied',
  shareText: (s) => `I made ${s} making a market for one minute. Same minute, your turn:`,
  copyByHand: 'Copy this link:',
  howTitle: 'Under the hood',
  how1Title: 'A real order book', how1: 'A C++20 engine keeps every order, price first, then time. Your two prices queue in it like everyone else’s.',
  how2Title: 'The same minute, bit for bit', how2: 'Integer arithmetic and a random generator written in the project. g++, clang and WebAssembly produce the same trades, and every build checks it.',
  how3Title: 'Balanced by robots', how3: 'Robots play 300 fresh markets. The one that never moves loses, the one that hides earns nothing, the attentive one wins.',
  agents: 'Designed by Ahmed Berrada.',
  source: 'See the code', chartBy: 'Chart: Lightweight Charts™ by TradingView', licence: 'licences',
  speed: 'One second of play is one minute of market.', fingerprint: 'Game fingerprint',
  failed: 'The game could not load. Reload the page, or try a more recent browser.',
  language: 'Français',
}

export const TEXTS: Record<Lang, Text> = { fr, en }
export type { Text }

export function pickLang(saved: string | null, wanted: readonly string[]): Lang {
  if (saved === 'fr' || saved === 'en') return saved
  for (const w of wanted) {
    const two = w.slice(0, 2).toLowerCase()
    if (two === 'fr' || two === 'en') return two
  }
  return 'en'
}

export function money(lang: Lang, euros: number, sign = true): string {
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    style: 'currency', currency: 'EUR', maximumFractionDigits: 0, signDisplay: sign ? 'exceptZero' : 'never',
  }).format(Math.round(euros))
}
export function price(lang: Lang, ticks: number): string {
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ticks / 100)
}
