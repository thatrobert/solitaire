export const suits = ['str', 'int', 'wis', 'dex', 'con', 'cha'] as const
export type Suit = typeof suits[number]
export const maxHp = 10
export const columns = 7
export const powers = {
  str: { label: 'Str', name: 'Strike', cost: 1, detail: 'Remove an exposed card and gain 1 energy of its suit.' },
  int: { label: 'Int', name: 'Cleave', cost: 2, detail: 'Move the top half of the leftmost longest stack to the first empty column. Round down for odd stacks.' },
  wis: { label: 'Wis', name: 'Perceive', cost: 3, detail: 'Reveal the nearest hidden card in each stack that has one.' },
  dex: { label: 'Dex', name: 'Equip', cost: 3, detail: 'Give another suit 1 energy.' },
  con: { label: 'Con', name: 'Recover', cost: 1, detail: 'Restore 1 HP.' },
  cha: { label: 'Cha', name: 'Dazzle', cost: 2, detail: 'Block the next draw’s stack addition in Ancient Ruins or Treasure Chest, or damage in a guardian encounter.' },
} as const

type Encounter = {
  name: string
  art: string
  rows: number
  filledColumns: number
  damage: number
  door?: boolean
  lock?: boolean
  layout?: 'ruins'
}
export const encounters: readonly Encounter[] = [
  { name: 'Ancient Ruins', art: 'ancient-ruins', rows: 2, filledColumns: 7, damage: 0, layout: 'ruins' },
  { name: 'The Brass Sentinel', art: 'sentinel', rows: 4, filledColumns: 5, damage: 1 },
  { name: 'Treasure Chest', art: 'treasure-chest', rows: 3, filledColumns: 7, damage: 0, layout: 'ruins', lock: true },
  { name: 'The Tide Keeper', art: 'keeper', rows: 5, filledColumns: 5, damage: 2 },
  { name: 'The Eclipse Regent', art: 'regent', rows: 6, filledColumns: 5, damage: 2 },
  { name: 'The Obsidian Wyrm', art: 'wyrm', rows: 7, filledColumns: 5, damage: 3 },
]

const ranks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19] as const
export type Rank = typeof ranks[number]
export type CardModifier = 'shield' | 'drop' | 'flame' | 'coin'
export type Joker = 'fool' | 'door' | 'lock'
type CardBase = { id: string; revealed: boolean }
type SuitedCard = CardBase & { suit: Suit; rank: Rank; modifier?: CardModifier; flameUncovered?: boolean; openingTableau?: boolean; joker?: never }
export type Card = SuitedCard | (CardBase & { joker: 'fool' | 'lock'; modifier?: never })
  | (CardBase & { joker: 'door'; opened?: boolean; modifier?: never })
export type TargetPower = 'str'
export type Game = {
  stage: number
  hp: number
  dazzled: boolean
  gold: number
  streak: number
  best: number
  energy: Record<Suit, number>
  stock: SuitedCard[]
  scenarioDeck: SuitedCard[]
  tableau: Card[][]
  active: Card
  spent: Card[]
  phase: 'battle' | 'door' | 'clear' | 'victory' | 'defeat'
  notice: string
}

export function nextRank(rank: Rank): Rank {
  return ranks[rank % ranks.length]
}

export function rankText(rank: Rank) {
  return rank === 1 ? 'A' : String(rank)
}

function ranksMatch(active: Card, candidate: Card) {
  if (active.joker || candidate.joker) return true
  return nextRank(active.rank) === candidate.rank || nextRank(candidate.rank) === active.rank
}

export function makeDeck(prefix = ''): SuitedCard[] {
  return suits.flatMap(suit => ranks.map(rank => ({
    id: `${prefix}${suit}-${rank}`, suit, rank, revealed: false,
  })))
}

export function expandLegacyDecks(game: Game, random = Math.random) {
  // Insert the new ranks without changing the order of the saved cards.
  function expand(pile: SuitedCard[], prefix: string) {
    for (const card of makeDeck(prefix)) {
      if (card.rank > 9) pile.splice(Math.floor(random() * (pile.length + 1)), 0, card)
    }
  }
  expand(game.stock, '')
  expand(game.scenarioDeck, 'scenario-')
}

function shuffle(deck: SuitedCard[], random: () => number) {
  for (let n = deck.length - 1; n > 0; n--) {
    const index = Math.floor(random() * (n + 1))
    const card = deck[n]
    deck[n] = deck[index]
    deck[index] = card
  }
  return deck
}

function deal(stage: number, random: () => number) {
  const scenarioDeck = shuffle(makeDeck('scenario-'), random)
  const { rows, filledColumns, door, layout, lock } = encounters[stage]
  const firstFilledColumn = (columns - filledColumns) / 2
  const specialIndex = layout === 'ruins'
    ? Math.floor(random() * filledColumns) * rows + (lock ? Math.floor(random() * (rows - 1)) : 0)
    : door && stage + 1 < encounters.length ? Math.floor(random() * rows * filledColumns) : -1
  const foolChance = 5
  const shieldChance = 10
  const dropChance = 10
  const tableau = Array.from({ length: columns }, (_, column) => {
    const filledColumn = column - firstFilledColumn
    if (filledColumn < 0 || filledColumn >= filledColumns) return []
    return scenarioDeck.splice(0, rows).map((card, depth): Card => {
      if (filledColumn * rows + depth === specialIndex) {
        const joker = lock ? 'lock' : 'door'
        return { id: joker, joker, revealed: false }
      }
      if (lock) card.openingTableau = true
      if (layout === 'ruins') {
        if (depth < rows - 1) card.modifier = 'flame'
        return card
      }
      const roll = random() * 100
      if (roll < foolChance) return { id: `fool-${card.id}`, joker: 'fool', revealed: false }
      if (roll < foolChance + shieldChance) card.modifier = 'shield'
      else if (roll < foolChance + shieldChance + dropChance) card.modifier = 'drop'
      return card
    })
  })
  const stock = shuffle(makeDeck(), random)
  const firstMatch = stock.findIndex(card => tableau.some(stack =>
    stack.length > 0 && ranksMatch(card, stack[stack.length - 1]),
  ))
  const [active] = stock.splice(firstMatch < 0 ? 0 : firstMatch, 1)
  const energy = { str: 0, int: 0, wis: 0, dex: 0, con: 0, cha: 0 }
  energy[active.suit]++
  return {
    tableau,
    active,
    stock,
    scenarioDeck,
    spent: [],
    streak: 0,
    dazzled: false,
    energy,
    phase: 'battle' as const,
    notice: 'Match an exposed card one rank above or below the active card.',
  }
}

export function newGame(random = Math.random): Game {
  return { ...deal(0, random), stage: 0, hp: maxHp, gold: 0, best: 0 }
}

export function top(game: Game, column: number) {
  return game.tableau[column]?.at(-1)
}

export function canMatch(game: Game, card: Card) {
  return game.phase === 'battle' && (card.modifier === 'coin' || ranksMatch(game.active, card))
}

function followsInCountdown(above: Card, below: Card) {
  return !above.joker && !below.joker && above.rank === nextRank(below.rank)
}

function moveStart(game: Game, from: number, to: number) {
  const source = game.tableau[from]
  const destination = game.tableau[to]
  if (game.phase !== 'battle' || from === to || !source?.length || !destination) return -1

  const exposed = destination.at(-1)
  let start = -1
  for (let index = source.length - 1; index >= 0; index--) {
    const card = source[index]
    if (index < source.length - 1 && (!card.revealed || !followsInCountdown(card, source[index + 1]))) break
    if (!exposed || followsInCountdown(exposed, card)) start = index
  }
  return start
}

export function moveColumn(game: Game, from: number, to: number) {
  const start = moveStart(game, from, to)
  if (start < 0) return false

  const destination = game.tableau[to]
  const exposed = destination.at(-1)
  if (exposed) exposed.revealed = true
  const moved = game.tableau[from].splice(start)
  destination.push(...moved)
  game.notice = `Moved ${moved.length} card${moved.length === 1 ? '' : 's'} to column ${to + 1}.`
  finishTurn(game)
  return true
}

function hasCleaveMove(game: Game) {
  return game.tableau.some(stack => !stack.length) && game.tableau.some(stack => stack.length > 1)
}

function nextCoveredCard(stack: Card[]) {
  for (let index = stack.length - 2; index >= 0; index--) {
    if (!stack[index].revealed) return stack[index]
  }
}

export function canPower(game: Game, suit: Suit) {
  if (game.phase !== 'battle') return false
  if (game.energy[suit] < powers[suit].cost) return false
  switch (suit) {
    case 'str': return hasStrikeTarget(game)
    case 'int': return hasCleaveMove(game)
    case 'wis': return game.tableau.some(nextCoveredCard)
    case 'con': return game.hp < maxHp
    case 'dex': return true
    case 'cha': {
      const { damage, layout } = encounters[game.stage]
      return (layout === 'ruins' || damage > 0) && !game.dazzled && game.scenarioDeck.length > 0 && drawPile(game).length > 0
    }
  }
}

function hasStrikeTarget(game: Game) {
  return game.tableau.some(stack => stack.length > 0 && stack.at(-1)?.joker !== 'lock')
}

export function canTarget(game: Game, suit: TargetPower, column: number) {
  const card = top(game, column)
  return canPower(game, suit) && Boolean(card && card.joker !== 'lock')
}

function settle(game: Game) {
  const trades = Math.floor(game.energy.dex / powers.dex.cost)
  if (game.hp <= 0) {
    game.phase = 'defeat'
    game.notice = 'You ran out of HP.'
  } else if (game.phase === 'door') {
    return
  } else if (game.tableau.every(stack => !stack.length || (stack.length === 1 && stack[0].joker === 'door' && stack[0].opened))) {
    game.phase = game.stage === encounters.length - 1 ? 'victory' : 'clear'
    game.notice = 'Every column cleared.'
  } else if (!drawPile(game).length && !(hasStrikeTarget(game) && game.energy.str + trades >= powers.str.cost) &&
    !(hasCleaveMove(game) && game.energy.int + trades >= powers.int.cost) &&
    !game.tableau.some((_, from) => game.tableau.some((_, to) => moveStart(game, from, to) >= 0)) &&
    !game.tableau.some(stack => stack.length && canMatch(game, stack[stack.length - 1]))) {
    game.phase = 'defeat'
    game.notice = 'No stock or playable cards remain.'
  }
}

function finishTurn(game: Game, drew = false) {
  let flameDamage = 0
  for (const stack of game.tableau) {
    const card = stack.at(-1)
    if (card?.modifier !== 'flame') continue
    if (drew || !card.flameUncovered) flameDamage++
    card.flameUncovered = true
  }
  if (flameDamage) {
    game.hp = Math.max(0, game.hp - flameDamage)
    game.notice += ` ${flameDamage === 1 ? 'Flame' : 'Flames'} cost ${flameDamage} HP.`
  }
  settle(game)
}

function rewardCard(game: Game, card: Card) {
  if (card.joker) return
  game.energy[card.suit]++
  if (card.modifier === 'coin') {
    delete card.modifier
    game.gold++
    game.notice += ' +1 gold.'
  }
}

function playAsActive(game: Game, card: Card) {
  game.spent.push(game.active)
  game.active = card
}

function unlockChest(game: Game) {
  for (const card of game.tableau.flat()) {
    if (card.joker || !card.openingTableau) continue
    card.modifier = 'coin'
    delete card.flameUncovered
  }
}

function breakShield(game: Game, card: Card) {
  if (card.modifier !== 'shield') return false
  delete card.modifier
  game.notice = 'The shield broke.'
  return true
}

export function match(game: Game, column: number) {
  const card = top(game, column)
  if (!card || !canMatch(game, card)) return false
  if (card.joker === 'door' && game.stage + 1 < encounters.length) {
    card.opened = true
    game.phase = 'door'
    game.notice = 'The Door opened.'
    return true
  }
  if (card.joker === 'lock') {
    game.tableau[column].pop()
    unlockChest(game)
    game.gold++
    game.notice = 'The Treasure Chest opened. +1 gold.'
    finishTurn(game)
    return true
  }
  if (breakShield(game, card)) {
    game.spent.push(game.active)
    game.active = { ...card, id: `shield-copy-${card.id}` }
    finishTurn(game)
    return true
  }
  const matched = ranksMatch(game.active, card)
  game.tableau[column].pop()
  if (card.joker === 'door') {
    game.notice = 'The Door opened.'
  } else {
    playAsActive(game, card)
    game.notice = card.joker === 'fool' ? 'The Fool can match any card.' : matched ? 'Matched.' : 'Collected a Gold card.'
  }
  game.streak = matched ? game.streak + 1 : 0
  game.best = Math.max(game.best, game.streak)
  if (card.modifier === 'drop') {
    delete card.modifier
    game.hp = Math.max(0, game.hp - 1)
    game.notice = 'Matched. Blood drop cost 1 HP.'
  } else if (card.modifier === 'flame') {
    delete card.modifier
    delete card.flameUncovered
  }
  rewardCard(game, card)
  const goldEarned = Math.max(0, game.streak - 5)
  if (goldEarned) {
    game.gold += goldEarned
    game.notice += ` Streak bonus: +${goldEarned} gold.`
  }
  finishTurn(game)
  return true
}

export function drawPile(game: Game) {
  return encounters[game.stage].layout === 'ruins' ? game.stock : game.scenarioDeck
}

export function draw(game: Game, random = Math.random) {
  if (game.phase !== 'battle') return false
  const card = drawPile(game).pop()
  if (!card) return false
  game.streak = 0
  const { damage, layout } = encounters[game.stage]
  const blocked = game.dazzled
  game.dazzled = false
  const healed = damage < 0 ? Math.max(0, Math.min(-damage, maxHp - game.hp)) : 0
  if (damage < 0) game.hp += healed
  else if (!blocked) game.hp = Math.max(0, game.hp - damage)
  playAsActive(game, card)
  if (layout === 'ruins') {
    game.notice = blocked ? 'Dazzle blocked the stack addition.' : 'Drew a card.'
    const scenarioCard = blocked ? undefined : game.scenarioDeck.pop()
    if (scenarioCard) {
      const destinations = game.tableau.map((_, column) => column).filter(column => {
        const exposed = top(game, column)
        return exposed?.joker !== 'door' && exposed?.joker !== 'lock'
      })
      const column = destinations[Math.floor(random() * destinations.length)]
      game.tableau[column].push(scenarioCard)
      game.notice += ` Added a scenario card to column ${column + 1}.`
      game.energy[scenarioCard.suit]++
    }
  } else if (damage < 0) {
    game.notice = healed ? `Drew a card and restored ${healed} HP.` : 'Drew a card. HP is full.'
  } else {
    game.notice = blocked ? 'Dazzle blocked the damage.' : `The guardian hit for ${damage} HP.`
  }
  game.energy[card.suit]++
  finishTurn(game, true)
  return true
}

export function cast(game: Game, suit: Suit, column?: number) {
  if (!canPower(game, suit) || suit === 'dex') return false
  if (suit === 'con') {
    game.hp++
    game.notice = 'Recover restored 1 HP.'
  } else if (suit === 'cha') {
    game.dazzled = true
    game.notice = encounters[game.stage].layout === 'ruins'
      ? 'Dazzle will block the stack addition on your next draw.'
      : 'Dazzle will block damage on your next draw.'
  } else if (suit === 'str') {
    if (column === undefined || !canTarget(game, suit, column)) return false
    const card = top(game, column)!
    if (!breakShield(game, card)) {
      game.tableau[column].pop()
      game.notice = 'Strike removed the selected card.'
      rewardCard(game, card)
    }
  } else if (suit === 'int') {
    const longest = game.tableau.reduce((leftmost, stack) => stack.length > leftmost.length ? stack : leftmost)
    const destination = game.tableau.findIndex(stack => !stack.length)
    const count = Math.floor(longest.length / 2)
    game.tableau[destination] = longest.splice(-count)
    game.notice = `Cleave moved ${count} card${count === 1 ? '' : 's'} to column ${destination + 1}.`
  } else {
    for (const stack of game.tableau) {
      const card = nextCoveredCard(stack)
      if (card) card.revealed = true
    }
    game.notice = 'Perceive revealed the next hidden card in each stack.'
  }
  game.energy[suit] -= powers[suit].cost
  finishTurn(game)
  return true
}

export function equip(game: Game, suit: Suit) {
  if (suit === 'dex' || !canPower(game, 'dex')) return false
  const cost = powers.dex.cost
  game.energy.dex -= cost
  game.energy[suit]++
  game.notice = `Equip spent ${cost} Dex to add 1 ${powers[suit].label} energy.`
  finishTurn(game)
  return true
}

export function advance(game: Game, random = Math.random) {
  if (game.phase !== 'clear' && game.phase !== 'door') return false
  const stage = game.stage + 1
  if (stage >= encounters.length) return false
  Object.assign(game, deal(stage, random), { stage })
  return true
}

export function stayInEncounter(game: Game) {
  if (game.phase !== 'door') return false
  game.phase = 'battle'
  game.notice = 'You stayed in the encounter.'
  settle(game)
  return true
}
