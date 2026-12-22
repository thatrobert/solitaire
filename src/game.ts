export const suits = ['str', 'int', 'wis', 'dex', 'con', 'cha'] as const
export type Suit = typeof suits[number]
export const maxHp = 10
export const maxScenarioHp = 30
export const columns = 7
export const powers = {
  str: { label: 'Str', name: 'Strike', cost: 1, detail: 'Remove an exposed card and gain 1 energy of its suit.' },
  int: { label: 'Int', name: 'Trigger', cost: 2, detail: 'Remove a rising face-up run for 1, 2, 3, 4… Attack Damage. Pull one extra card. The next rank doubles the total. A miss halves it, rounded down. The Fool fills the next rank. Shields, Doors and Locks stop the attack.' },
  wis: { label: 'Wis', name: 'Perceive', cost: 3, detail: 'Reveal the nearest hidden card in each stack that has one.' },
  dex: { label: 'Dex', name: 'Equip', cost: 3, detail: 'Give another suit 1 energy.' },
  con: { label: 'Con', name: 'Recover', cost: 1, detail: 'Restore 1 HP.' },
  cha: { label: 'Cha', name: 'Dazzle', cost: 2, detail: 'On your next move between columns, block the extra scenario card or the guardian’s attack.' },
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

const ranks = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
export type Rank = typeof ranks[number]
export type CardModifier = 'shield' | 'drop' | 'flame' | 'coin'
export type Joker = 'fool' | 'door' | 'lock'
type CardBase = { id: string; revealed: boolean }
type SuitedCard = CardBase & { suit: Suit; rank: Rank; modifier?: CardModifier; flameUncovered?: boolean; openingTableau?: boolean; joker?: never }
export type Card = SuitedCard | (CardBase & { joker: 'fool'; rank?: Rank; modifier?: never })
  | (CardBase & { joker: 'door' | 'lock'; rank?: never; modifier?: never })
export type TargetPower = 'str' | 'int'
export type Game = {
  stage: number
  hp: number
  scenarioHp: number
  dazzled: boolean
  gold: number
  energy: Record<Suit, number>
  stock: SuitedCard[]
  scenarioDeck: SuitedCard[]
  tableau: Card[][]
  active: Card | null
  spent: Card[]
  phase: 'battle' | 'door' | 'clear' | 'victory' | 'defeat'
  notice: string
}

export function nextRank(rank: Rank): Rank {
  return ranks[rank % ranks.length]
}

function previousRank(rank: Rank): Rank {
  return ranks.at(rank - 2)!
}

export function rankText(rank: Rank) {
  return rank === 1 ? 'A' : String(rank)
}

export function makeDeck(prefix = ''): SuitedCard[] {
  return suits.flatMap(suit => ranks.map(rank => ({
    id: `${prefix}${suit}-${rank}`, suit, rank, revealed: false,
  })))
}

export function restoreLegacyRanks(game: Game) {
  // Drop extra undealt ranks, but keep already dealt cards in place.
  game.stock = game.stock.filter(card => card.rank <= ranks.length)
  game.scenarioDeck = game.scenarioDeck.filter(card => card.rank <= ranks.length)
  for (const card of [game.active, ...game.tableau.flat(), ...game.spent]) {
    if (card?.rank && card.rank > ranks.length) card.rank = ranks[(card.rank - 1) % ranks.length]
  }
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
  const firstPlayable = stock.findIndex(card => tableau.some(stack => stack.length && findMove([card], stack)))
  const [active] = stock.splice(firstPlayable < 0 ? 0 : firstPlayable, 1)
  const energy = { str: 0, int: 0, wis: 0, dex: 0, con: 0, cha: 0 }
  energy[active.suit]++
  return {
    tableau,
    scenarioHp: maxScenarioHp,
    active,
    stock,
    scenarioDeck,
    spent: [],
    dazzled: false,
    energy,
    phase: 'battle' as const,
    notice: 'Drag the face-up draw card onto a card one rank higher or an empty column.',
  }
}

export function newGame(random = Math.random): Game {
  return { ...deal(0, random), stage: 0, hp: maxHp, gold: 0 }
}

export function top(game: Game, column: number) {
  return game.tableau[column]?.at(-1)
}

export function isSpecial(card: Card) {
  return card.joker === 'door' || card.joker === 'lock'
}

function findMove(source: Card[], destination: Card[]) {
  const exposed = destination.at(-1)
  if (exposed && isSpecial(exposed)) return
  let move
  let expected: Rank | undefined
  for (let index = source.length - 1; index >= 0; index--) {
    const card = source[index]
    if (index < source.length - 1 && !card.revealed) break
    if (isSpecial(card)) {
      if (!exposed && index === source.length - 1) return { start: index, above: undefined }
      break
    }
    // A moving Fool can take a new rank, but it occupies exactly one place.
    const rank: Rank | undefined = card.joker === 'fool' ? expected : card.rank
    if (expected && rank !== expected) break
    expected = rank && nextRank(rank)
    if (!exposed?.rank || !expected || exposed.rank === expected) {
      move = { start: index, above: exposed?.rank ?? expected }
    }
  }
  return move
}

function stackCards(destination: Card[], moved: Card[], rank: Rank | undefined) {
  const exposed = destination.at(-1)
  if (exposed) exposed.revealed = true
  if (exposed?.joker === 'fool') exposed.rank = rank
  for (const card of moved) {
    if (rank) rank = previousRank(rank)
    if (card.joker === 'fool') card.rank = rank
  }
  destination.push(...moved)
}

export function canPlaceActive(game: Game, to: number) {
  return Boolean(game.phase === 'battle' && game.active && game.tableau[to] && findMove([game.active], game.tableau[to]))
}

export function placeActive(game: Game, to: number) {
  const destination = game.tableau[to]
  if (game.phase !== 'battle' || !game.active || !destination) return false
  const move = findMove([game.active], destination)
  if (!move) return false

  stackCards(destination, [game.active], move.above)
  if (!game.active.joker) game.energy[game.active.suit]++
  game.active = null
  if (!draw(game)) {
    game.notice = 'Placed the last draw card.'
    finishTurn(game)
  }
  return true
}

export function moveColumn(game: Game, from: number, to: number, random = Math.random) {
  if (game.phase !== 'battle' || from === to || !game.tableau[from] || !game.tableau[to]) return false
  const move = findMove(game.tableau[from], game.tableau[to])
  if (!move) return false
  const moved = game.tableau[from].splice(move.start)
  stackCards(game.tableau[to], moved, move.above)
  game.notice = `Moved ${moved.length} card${moved.length === 1 ? '' : 's'} to column ${to + 1}.`
  for (const card of moved) {
    if (!card.joker) game.energy[card.suit]++
  }
  respondToMove(game, random)
  return true
}

function triggerTarget(stack: Card[]) {
  const card = stack.at(-1)
  return card && !isSpecial(card) && card.modifier !== 'shield' ? card : undefined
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
    case 'int': return game.tableau.some(triggerTarget)
    case 'wis': return game.tableau.some(nextCoveredCard)
    case 'con': return game.hp < maxHp
    case 'dex': return true
    case 'cha': {
      const { damage, layout } = encounters[game.stage]
      return !game.dazzled && (layout === 'ruins' ? game.scenarioDeck.length > 0 : damage > 0)
    }
  }
}

function hasStrikeTarget(game: Game) {
  return game.tableau.some(stack => stack.length > 0 && stack.at(-1)?.joker !== 'lock')
}

export function canTarget(game: Game, suit: TargetPower, column: number) {
  const card = top(game, column)
  if (!card || !canPower(game, suit)) return false
  return suit === 'int' ? Boolean(triggerTarget(game.tableau[column])) : card.joker !== 'lock'
}

function settle(game: Game) {
  const trades = Math.floor(game.energy.dex / powers.dex.cost)
  if (game.hp <= 0) {
    game.phase = 'defeat'
    game.notice = 'You ran out of HP.'
  } else if (game.phase === 'door') {
    return
  } else if (game.scenarioHp === 0) {
    game.phase = game.stage === encounters.length - 1 ? 'victory' : 'clear'
    game.notice += ` ${encounters[game.stage].name} cleared.`
  } else if (game.tableau.every(stack => !stack.length)) {
    game.phase = 'defeat'
    game.notice += ` The tableau is empty with ${game.scenarioHp} scenario HP remaining.`
  } else if (!drawPile(game).length && !(hasStrikeTarget(game) && game.energy.str + trades >= powers.str.cost) &&
    !(game.tableau.some(triggerTarget) && game.energy.int + trades >= powers.int.cost) &&
    !game.tableau.some((stack, column) => canPlaceActive(game, column) ||
      (stack.length && isSpecial(stack.at(-1)!)) ||
      game.tableau.some(other => other !== stack && findMove(stack, other)))) {
    game.phase = 'defeat'
    game.notice = 'No stock or playable cards remain.'
  }
}

function finishTurn(game: Game, moved = false) {
  let flameDamage = 0
  for (const stack of game.tableau) {
    const card = stack.at(-1)
    if (card?.modifier !== 'flame') continue
    if (moved || !card.flameUncovered) flameDamage++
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

export function openSpecial(game: Game, column: number) {
  const card = top(game, column)
  if (game.phase !== 'battle' || !card || !isSpecial(card)) return false
  if (card.joker === 'door') {
    if (game.stage + 1 >= encounters.length) return false
    game.phase = 'door'
    game.notice = 'The Door opened.'
    return true
  }
  game.tableau[column].pop()
  unlockChest(game)
  game.gold++
  game.notice = 'The Treasure Chest opened. +1 gold.'
  finishTurn(game)
  return true
}

export function drawPile(game: Game) {
  return encounters[game.stage].layout === 'ruins' ? game.stock : game.scenarioDeck
}

export function draw(game: Game) {
  if (game.phase !== 'battle') return false
  const card = drawPile(game).pop()
  if (!card) return false
  if (game.active) game.spent.push(game.active)
  game.active = card
  game.energy[card.suit]++
  game.notice = 'Drew a card.'
  settle(game)
  return true
}

function respondToMove(game: Game, random: () => number) {
  const { damage, layout } = encounters[game.stage]
  if (game.dazzled) {
    game.dazzled = false
    game.notice += layout === 'ruins' ? ' Dazzle blocked the stack addition.' : ' Dazzle blocked the damage.'
  } else if (layout === 'ruins') {
    const scenarioCard = game.scenarioDeck.pop()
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
  } else if (damage > 0) {
    game.hp = Math.max(0, game.hp - damage)
    game.notice += ` The guardian hit for ${damage} HP.`
  } else if (damage < 0) {
    const healed = Math.min(-damage, maxHp - game.hp)
    game.hp += healed
    game.notice += healed ? ` Restored ${healed} HP.` : ' HP is full.'
  }
  finishTurn(game, true)
}

function trigger(game: Game, stack: Card[]) {
  let previous = stack.pop()!.rank
  let points = 1
  let damage = points
  let result = ''
  while (true) {
    const card = triggerTarget(stack)
    if (!card) break
    stack.pop()
    const expected = previous && nextRank(previous)
    const sequential = !expected || card.joker === 'fool' || card.rank === expected
    // The first hidden card or visible mismatch is the single final pull.
    if (!card.revealed || !sequential) {
      const label = card.rank ? rankText(card.rank) : 'Fool'
      result = ` The final ${label} ${sequential ? 'doubled' : 'halved'} the damage.`
      damage = sequential ? damage * 2 : Math.floor(damage / 2)
      break
    }
    points += 1
    damage += points
    previous = card.joker === 'fool' ? expected : card.rank
  }
  game.scenarioHp = Math.max(0, game.scenarioHp - damage)
  game.notice = `Trigger dealt ${damage} Attack Damage.${result}`
}

export function cast(game: Game, suit: Suit, column?: number) {
  if (!canPower(game, suit) || suit === 'dex') return false
  if (suit === 'con') {
    game.hp++
    game.notice = 'Recover restored 1 HP.'
  } else if (suit === 'cha') {
    game.dazzled = true
    game.notice = encounters[game.stage].layout === 'ruins'
      ? 'Dazzle will block the extra card on your next column move.'
      : 'Dazzle will block the guardian’s attack on your next column move.'
  } else if (suit === 'str') {
    if (column === undefined || !canTarget(game, suit, column)) return false
    const card = top(game, column)!
    if (!breakShield(game, card)) {
      game.tableau[column].pop()
      game.notice = 'Strike removed the selected card.'
      rewardCard(game, card)
    }
  } else if (suit === 'int') {
    if (column === undefined || !canTarget(game, suit, column)) return false
    trigger(game, game.tableau[column])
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
  const next = deal(stage, random)
  if (game.phase === 'clear') next.notice = game.notice
  Object.assign(game, next, { stage })
  return true
}

export function stayInEncounter(game: Game) {
  if (game.phase !== 'door') return false
  game.phase = 'battle'
  game.notice = 'You stayed in the encounter.'
  settle(game)
  return true
}
