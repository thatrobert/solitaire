import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, canPlaceActive, canPower, canTarget, cast, draw, encounters, makeDeck, moveColumn, newGame, openSpecial, placeActive, removeDisabledModifiers, restoreLegacyRanks, stayInEncounter, top } from '../src/game.ts'

function card(rank, revealed = false) {
  return { id: `str-${rank}`, suit: 'str', rank, revealed }
}

function joker(joker, revealed = false) {
  return { id: joker, joker, revealed }
}

// List the cards in removal order, starting with the exposed card.
function setup(...cards) {
  const game = newGame()
  game.energy.int = 1
  game.scenarioDeck = []
  game.tableau[0] = cards.reverse()
  return game
}

test('each deck ends at 9 and the opening draw card fits a stack', () => {
  const deck = makeDeck()
  assert.equal(deck.length, 54)
  assert.equal(Math.max(...deck.map(card => card.rank)), 9)
  const game = newGame()
  assert.ok(game.tableau.some((_, i) => canPlaceActive(game, i)))
})

test('playing 9 on Ace earns energy and the automatic draw adds one scenario card', () => {
  const game = setup(card(1))
  game.active = card(9)
  game.stock = [card(2), { ...card(5), suit: 'wis' }]
  game.scenarioDeck = [card(3), card(4)]
  const energy = { ...game.energy }
  assert.equal(placeActive(game, 0, () => 0.99), true)
  assert.deepEqual(game.tableau[0], [card(1, true), card(9)])
  assert.deepEqual(top(game, 6), card(4))
  assert.deepEqual(game.scenarioDeck, [card(3)])
  assert.equal(game.active.rank, 5)
  assert.deepEqual(game.stock, [card(2)])
  assert.deepEqual(game.spent, [])
  assert.deepEqual(game.energy, { ...energy, wis: energy.wis + 1, str: energy.str + 2 })
})

test('a mixed stack earns one energy per suited card and takes one guardian hit', () => {
  const game = setup(card(3), { ...card(4, true), suit: 'int' }, card(5, true))
  game.stage = 3
  game.tableau[1] = [{ ...card(6), suit: 'wis' }]
  const energy = { ...game.energy }
  assert.equal(moveColumn(game, 0, 1), true)
  assert.equal(game.hp, 8)
  assert.deepEqual(game.energy, { ...energy, str: energy.str + 2, int: energy.int + 1 })
  assert.equal(game.tableau[0].length, 0)
  assert.equal(game.tableau[1].length, 4)
})

test('only the cards that actually move earn energy and the Fool has no suit', () => {
  const game = setup(card(3), joker('fool', true), card(5, true))
  game.tableau[1] = [card(5)]
  const energy = { ...game.energy }
  assert.equal(moveColumn(game, 0, 1), true)
  assert.deepEqual(game.tableau[0], [card(5, true)])
  assert.deepEqual(game.energy, { ...energy, str: energy.str + 1 })
})

test('invalid column drags leave HP, energy and Dazzle unchanged', () => {
  const game = setup(card(3))
  game.stage = 1
  game.dazzled = true
  game.tableau[1] = [card(2)]
  const before = structuredClone(game)
  for (const to of [-1, 0, 1, 7]) assert.equal(moveColumn(game, 0, to), false)
  assert.deepEqual(game, before)
})

test('ordinary clicks and invalid placements do nothing', () => {
  const game = setup(card(4))
  game.tableau[1] = [joker('door')]
  game.tableau[2] = [joker('lock')]
  game.active = card(5)
  const before = structuredClone(game)
  assert.equal(openSpecial(game, 0), false)
  for (const column of [-1, 0, 1, 2, 7]) {
    assert.equal(canPlaceActive(game, column), false)
    assert.equal(placeActive(game, column), false)
  }
  assert.deepEqual(game, before)
})

test('automatic draws trigger one attack each but placing the last card preserves Dazzle', () => {
  const game = setup()
  game.stage = 3
  game.active = card(6)
  game.scenarioDeck = [card(4), card(5)]
  game.dazzled = true
  assert.equal(placeActive(game, 0), true)
  assert.equal(game.hp, 10)
  assert.equal(game.dazzled, false)
  assert.equal(placeActive(game, 0), true)
  assert.equal(game.hp, 8)
  assert.equal(game.active.rank, 4)
  game.energy.cha = 2
  assert.equal(cast(game, 'cha'), true)
  assert.equal(placeActive(game, 0), true)
  assert.equal(game.active, null)
  assert.equal(draw(game), false)
  assert.equal(game.dazzled, true)
  assert.equal(game.hp, 8)
  assert.equal(placeActive(game, 0), false)
  assert.deepEqual(game.tableau[0], [card(6, true), card(5, true), card(4)])
  game.tableau[1] = []
  assert.equal(moveColumn(game, 0, 1), true)
  assert.equal(game.hp, 8)
  assert.equal(game.dazzled, false)
  assert.equal(moveColumn(game, 1, 0), true)
  assert.equal(game.hp, 6)
  game.energy.cha = 2
  assert.equal(canPower(game, 'cha'), true)
})

test('manual draws trigger guardian attacks unless Dazzle blocks them', () => {
  const game = setup(card(4))
  game.stage = 5
  game.scenarioDeck = [card(8), card(7)]
  assert.equal(draw(game), true)
  assert.equal(game.hp, 7)
  game.energy.cha = 2
  assert.equal(cast(game, 'cha'), true)
  assert.equal(draw(game), true)
  assert.equal(game.dazzled, false)
  assert.equal(game.hp, 7)
})

test('a lethal attack on a draw ends the run immediately', () => {
  const game = setup(card(4))
  game.stage = 5
  game.hp = 2
  game.scenarioDeck = [card(8), card(7)]
  assert.equal(draw(game), true)
  assert.equal(game.hp, 0)
  assert.equal(game.phase, 'defeat')
  assert.equal(draw(game), false)
  assert.deepEqual(game.scenarioDeck, [card(8)])
})

test('ruins and chest add one card and tick exposed flames on draws and column moves', () => {
  for (const stage of [0, 2]) {
    const game = setup(card(4), card(5, true))
    game.stage = stage
    game.tableau[1] = [card(6)]
    game.tableau[2] = [{ ...card(7), modifier: 'flame', flameUncovered: true }]
    game.scenarioDeck = [card(3), card(8), card(9)]
    assert.equal(draw(game, () => 0.99), true)
    assert.equal(game.hp, 9)
    assert.deepEqual(top(game, 6), card(9))
    assert.equal(game.scenarioDeck.length, 2)
    assert.equal(moveColumn(game, 0, 1, () => 0.99), true)
    assert.equal(game.hp, 8)
    assert.deepEqual(top(game, 6), card(8))
    assert.equal(game.scenarioDeck.length, 1)
    game.energy.cha = 2
    assert.equal(cast(game, 'cha'), true)
    assert.equal(moveColumn(game, 1, 0), true)
    assert.equal(game.scenarioDeck.length, 1)
    assert.equal(game.hp, 7)
    assert.equal(game.dazzled, false)
  }
})

test('a playable final draw prevents defeat until placed', () => {
  const game = newGame()
  game.stage = 1
  game.tableau = game.tableau.map(() => [card(5)])
  game.energy = { str: 0, int: 0, wis: 0, dex: 0, con: 0, cha: 0 }
  game.scenarioDeck = [{ ...card(4), suit: 'wis' }]
  assert.equal(draw(game), true)
  assert.equal(game.phase, 'battle')
  assert.equal(placeActive(game, 0), true)
  assert.equal(game.phase, 'battle')
  assert.equal(moveColumn(game, 0, 1), true)
})

test('the Lock still gives gold and marks the starting cards', () => {
  const game = setup(joker('lock'), { ...card(7), openingTableau: true })
  assert.equal(openSpecial(game, 0), true)
  assert.equal(game.gold, 1)
  assert.equal(top(game, 0).modifier, 'coin')
})

test('every scenario deals ordinary cards in place of shields and blood drops', () => {
  for (const roll of [0.1, 0.2]) {
    const random = () => roll
    const game = newGame(random)
    for (const [stage, encounter] of encounters.entries()) {
      if (stage > 0) {
        game.phase = 'clear'
        assert.equal(advance(game, random), true)
      }
      const cards = game.tableau.flat()
      assert.equal(cards.length, encounter.rows * encounter.filledColumns)
      assert.ok(cards.every(card => card.modifier !== 'shield' && card.modifier !== 'drop'))
      if (encounter.layout !== 'ruins') assert.ok(cards.every(card => card.suit))
    }
  }
})

test('loading a save strips disabled modifiers without changing cards or other modifiers', () => {
  const game = setup(card(1), card(2), { ...card(3), modifier: 'flame' }, { ...card(4), modifier: 'coin' })
  game.scenarioDeck = [card(5)]
  game.spent = [card(6)]
  const before = structuredClone(game)
  top(game, 0).modifier = 'shield'
  game.tableau[0][2].modifier = 'drop'
  game.active.modifier = 'drop'
  game.stock[0].modifier = 'shield'
  game.scenarioDeck[0].modifier = 'drop'
  game.spent[0].modifier = 'shield'
  removeDisabledModifiers(game)
  assert.deepEqual(game, before)
})

test('older saves drop extra undealt ranks and wrap cards already in play', () => {
  const game = setup(card(10), { ...joker('fool'), rank: 18 }, joker('door'))
  game.active = card(19)
  game.spent = [card(11)]
  game.stock = [card(9), card(10), card(1)]
  game.scenarioDeck = [card(12), card(8)]
  restoreLegacyRanks(game)
  assert.deepEqual(game.stock, [card(9), card(1)])
  assert.deepEqual(game.scenarioDeck, [card(8)])
  assert.equal(game.active.rank, 1)
  assert.equal(game.spent[0].rank, 2)
  assert.deepEqual(game.tableau[0].map(card => card.rank), [undefined, 9, 1])
})

test('Slash costs 2 Str once and rewards the top card of each of three columns', () => {
  const game = setup()
  game.tableau = [
    [card(1)], [card(2), { ...card(3), suit: 'wis', modifier: 'coin' }],
    [card(4), { ...card(5), suit: 'int' }], [card(6), { ...card(7), modifier: 'coin' }],
    [card(8)], [], [],
  ]
  game.energy.str = 1
  const before = structuredClone(game)
  assert.equal(canPower(game, 'str'), false)
  assert.equal(cast(game, 'str', 2), false)
  assert.deepEqual(game, before)

  game.energy.str = 2
  assert.equal(canPower(game, 'str'), true)
  assert.equal(cast(game, 'str', 2), true)
  assert.deepEqual(game.tableau, [[card(1)], [card(2)], [card(4)], [card(6)], [card(8)], [], []])
  const { energy } = before
  assert.deepEqual(game.energy, { ...energy, int: energy.int + 1, wis: energy.wis + 1 })
  assert.equal(game.gold, 2)
  assert.deepEqual(game.active, before.active)
  assert.deepEqual(game.stock, before.stock)
})

test('Slash stops at both board edges and never reaches across an empty column', () => {
  for (const column of [0, 6]) {
    const game = setup()
    game.tableau = [[card(1)], [card(2)], [], [card(4)], [card(5)], [], [card(7)]]
    game.energy.str = 2
    assert.equal(cast(game, 'str', column), true)
    assert.deepEqual(game.tableau.map(stack => stack.length),
      column === 0 ? [0, 0, 0, 1, 1, 0, 1] : [1, 1, 0, 1, 1, 0, 0])
  }
})

test('Slash needs a valid center and skips Locks while shields absorb only their own hit', () => {
  const game = setup()
  game.tableau = [[joker('lock')], [{ ...card(4), modifier: 'shield' }], [joker('door')], [], [], [], []]
  game.energy.str = 2
  const before = structuredClone(game)
  for (const column of [undefined, -1, 0, 3, 7]) {
    assert.equal(cast(game, 'str', column), false)
  }
  assert.deepEqual(game, before)
  assert.equal(cast(game, 'str', 1), true)
  assert.deepEqual(game.tableau, [[joker('lock')], [card(4)], [], [], [], [], []])
  assert.equal(game.energy.str, 0)
})

test('Slash resolves newly exposed flames together without triggering a scenario draw', () => {
  const game = setup()
  game.tableau = [1, 2, 3].map(rank => [{ ...card(rank), modifier: 'flame' }, card(rank + 3)])
  game.scenarioDeck = [card(9)]
  game.energy.str = 2
  assert.equal(cast(game, 'str', 1), true)
  assert.equal(game.hp, 7)
  assert.deepEqual(game.scenarioDeck, [card(9)])
})

test('Trigger needs a valid target and costs 1 Int only on use', () => {
  const game = setup(card(5), card(6, true), card(7), card(8))
  const before = structuredClone(game)
  assert.equal(canPower(game, 'int'), true)
  assert.equal(canTarget(game, 'int', 0), true)
  assert.equal(cast(game, 'int'), false)
  assert.equal(cast(game, 'int', -1), false)
  assert.deepEqual(game, before)
  assert.equal(cast(game, 'int', 0), true)
  assert.equal(game.scenarioHp, 24)
  assert.deepEqual(game.tableau[0], [card(8)])
  assert.deepEqual(game.tableau.slice(1), before.tableau.slice(1))
  assert.deepEqual(game.active, before.active)
  assert.equal(game.hp, before.hp)
  assert.equal(game.energy.int, 0)
  assert.equal(canPower(game, 'int'), false)
})

test('Trigger rewards every suited card, including repeated suits and the final pull', () => {
  for (const last of [card(6), card(9), card(9, true)]) {
    const game = setup(
      { ...card(2), suit: 'int' }, card(3, true), joker('fool', true),
      { ...card(5, true), suit: 'int' }, { ...last, suit: 'wis' }, card(7),
    )
    const energy = { ...game.energy }
    assert.equal(cast(game, 'int', 0), true)
    assert.deepEqual(game.tableau[0], [card(7)])
    assert.deepEqual(game.energy, { ...energy, int: energy.int + 1, str: energy.str + 1, wis: energy.wis + 1 })
    assert.equal(canPower(game, 'int'), true)
  }
})

test('four face-up cards deal 1 + 2 + 3 + 4 = 10 damage', () => {
  const game = setup(card(5, true), card(6, true), card(7, true), card(8, true))
  cast(game, 'int', 0)
  assert.equal(game.scenarioHp, 20)
  assert.match(game.notice, /10 Attack Damage/)
})

test('only a visible sequence adds 1 + 2 + 3 before the last pull', () => {
  for (const [extra, damage] of [[card(8), 12], [card(2), 3], [card(2, true), 3]]) {
    const game = setup(card(5), card(6, true), card(7, true), extra, card(9))
    cast(game, 'int', 0)
    assert.equal(game.scenarioHp, 30 - damage)
    assert.deepEqual(game.tableau[0], [card(9)])
    assert.match(game.notice, new RegExp(`${damage} Attack Damage`))
  }
})

test('the first hidden card ends the attack even if it continues the run', () => {
  const game = setup(card(5), card(6), card(7, true), card(9))
  cast(game, 'int', 0)
  assert.equal(game.scenarioHp, 28)
  assert.equal(top(game, 0).rank, 7)
  game.energy.int = 2
  cast(game, 'int', 0)
  assert.equal(game.scenarioHp, 28)
  assert.deepEqual(game.tableau[0], [])
})

test('a run can wrap through Ace and end without an extra card', () => {
  const game = setup(card(9), card(1, true), card(2, true))
  cast(game, 'int', 0)
  assert.equal(game.scenarioHp, 24)
  game.energy.int = 2
  game.tableau[1] = [card(4)]
  cast(game, 'int', 1)
  assert.equal(game.scenarioHp, 23)
})

test('Perceive and stacking both expose cards for Trigger', () => {
  const game = setup(card(6), card(7), card(8))
  game.tableau[1] = [card(5)]
  game.energy.wis = 3
  assert.equal(cast(game, 'wis'), true)
  assert.equal(moveColumn(game, 1, 0), true)
  assert.equal(cast(game, 'int', 0), true)
  assert.equal(game.scenarioHp, 18)
  assert.deepEqual(game.tableau[0], [])
})

test('emptying a tableau loses unless the last attack kills the scenario', () => {
  for (const stage of [0, 1, 2]) {
    for (const remaining of [30, 1]) {
      const game = setup(card(5))
      game.stage = stage
      game.scenarioHp = remaining
      game.tableau.slice(1).forEach(stack => { stack.length = 0 })
      assert.equal(cast(game, 'int', 0), true)
      assert.equal(game.scenarioHp, remaining - 1)
      assert.equal(game.phase, remaining === 1 ? 'clear' : 'defeat')
    }
  }
})

test('shields, Doors and Locks stop Trigger and cannot be targeted', () => {
  const shield = { ...card(6), modifier: 'shield' }
  for (const special of [shield, joker('door'), joker('lock', true)]) {
    const game = setup(card(5), special)
    const energy = { ...game.energy }
    cast(game, 'int', 0)
    assert.deepEqual(game.energy, { ...energy, int: 0, str: energy.str + 1 })
    assert.equal(game.scenarioHp, 29)
    assert.deepEqual(game.tableau[0], [special])
    game.energy.int = 2
    assert.equal(canTarget(game, 'int', 0), false)
    assert.equal(cast(game, 'int', 0), false)
    assert.equal(game.energy.int, 2)
  }
})

test('the Door still offers an early exit after staying', () => {
  const game = setup(joker('door'))
  game.scenarioHp = 22
  assert.equal(openSpecial(game, 0), true)
  assert.equal(stayInEncounter(game), true)
  assert.equal(game.scenarioHp, 22)
  assert.equal(openSpecial(game, 0), true)
  assert.equal(advance(game), true)
  assert.equal(game.stage, 1)
  assert.equal(game.scenarioHp, 30)
})

test('dragging a Fool fills one rank and allows the countdown to continue', () => {
  const game = setup(card(7))
  game.tableau[1] = [joker('fool')]
  game.tableau[2] = [card(4)]
  game.tableau[3] = [card(5)]
  assert.equal(moveColumn(game, 1, 0), true)
  assert.equal(top(game, 0).rank, 6)
  assert.equal(moveColumn(game, 2, 0), false)
  assert.equal(moveColumn(game, 3, 0), true)
  assert.equal(cast(game, 'int', 0), true)
  assert.equal(game.scenarioHp, 24)
})

test('a descending 9–8 stack moves together onto an Ace', () => {
  const game = setup(card(8), card(9, true))
  game.tableau[1] = [card(1)]
  assert.equal(moveColumn(game, 0, 1), true)
  assert.deepEqual(game.tableau[1].map(card => card.rank), [1, 9, 8])
})

test('a Fool can change ranks when moved and start an attack', () => {
  const game = setup(joker('fool'))
  game.tableau[1] = [card(8)]
  game.tableau[2] = [card(1)]
  assert.equal(moveColumn(game, 0, 1), true)
  assert.equal(top(game, 1).rank, 7)
  assert.equal(moveColumn(game, 1, 2), true)
  assert.equal(top(game, 2).rank, 9)
  assert.equal(cast(game, 'int', 2), true)
  assert.equal(game.scenarioHp, 27)
})

test('a visible Fool advances one rank and a hidden Fool doubles the damage', () => {
  const game = setup(card(5), joker('fool', true), card(9, true), card(1))
  cast(game, 'int', 0)
  assert.equal(game.scenarioHp, 29)
  assert.deepEqual(game.tableau[0], [card(1)])
  game.energy.int = 2
  game.tableau[0] = [card(9), joker('fool'), card(6, true), card(5)]
  cast(game, 'int', 0)
  assert.equal(game.scenarioHp, 23)
  assert.deepEqual(game.tableau[0], [card(9)])
})

test('Trigger is still a legal move when the stock runs out and no cards fit', () => {
  const game = setup(card(5))
  game.stage = 1
  game.tableau = game.tableau.map(() => [card(5)])
  game.scenarioDeck = [{ ...card(9), suit: 'wis' }]
  game.energy.str = 0
  game.scenarioHp = 1
  assert.equal(draw(game), true)
  assert.equal(game.phase, 'battle')
  assert.equal(cast(game, 'int', 0), true)
  assert.equal(game.phase, 'clear')
})

test('lethal damage clears each scenario and wins the last one', () => {
  const game = newGame()
  game.hp = 7
  for (let stage = 0; stage < encounters.length; stage++) {
    assert.equal(game.stage, stage)
    assert.equal(game.hp, 7)
    assert.equal(game.scenarioHp, 30)
    game.energy.int = 2
    game.tableau[0] = [9, 8, 7, 6, 5, 4, 3, 2].map(rank => card(rank, true))
    assert.equal(cast(game, 'int', 0), true)
    assert.equal(game.scenarioHp, 0)
    if (stage < encounters.length - 1) {
      assert.equal(game.phase, 'clear')
      assert.equal(advance(game), true)
    } else {
      assert.equal(game.phase, 'victory')
    }
  }
})
