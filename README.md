# Adventure Solitaire

A TypeScript browser solitaire adventure. Draw cards to collect energy, build descending stacks, and use Trigger to reduce scenario HP to 0. Each encounter uses two separately shuffled 54-card decks with six suits, each containing an Ace and ranks 2 through 9. Descending stacks can continue from 2 to A to 9.

## Run locally

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the URL Vite prints. Use `npm run build` to type-check and build the static site in `dist/`. Run the rules tests with `node --test` on Node.js 22.18+ with TypeScript support. Your run saves in the current browser.

## Playing cards

Drag the face-up draw card onto a highlighted column or press **1–7** to choose a column. It fits on a card one rank higher or in an empty column. A successful placement automatically draws the next card if available. To skip the visible card, click the stock or press **D**.

Drag an exposed board card to move the longest visible descending sequence that fits another column. Clicking a regular card only takes effect when targeting a power. The Door and Lock can be clicked directly.

Every suited card moved adds 1 energy to its Power button, including the face-up draw card. A stack with two Int cards and one Str card earns 2 Int and 1 Str. Drawing a suited card, including the opening card, also gives 1 energy of its suit.

Each draw after the opening deal and each move between columns triggers one scenario action, regardless of stack size. Automatic draws count. Placing the last card with no replacement does not trigger an action. Starting health is 10 HP. The four guardians deal 1, 2, 2, and 3 damage per action, respectively.

In Ancient Ruins and Treasure Chest, each scenario action adds one card from the scenario deck to a random column if available. A flame costs 1 HP when first exposed and on each draw or column move that leaves it exposed.

Drag the Fool onto a countdown to fill the next rank. A Fool placed on a 7 becomes a 6, so a 5 fits on it. Trigger counts it as one sequential card. A hidden Fool doubles the total on the final pull.

The Door lets you exit early regardless of scenario HP. Select it to stay or advance with your current HP. If you stay, the Door remains available. In Treasure Chest, select the Lock to turn the remaining starting cards into Gold cards. Slash can remove Doors but leaves Locks in place. Each Gold card removed by Slash earns 1 extra gold. Jokers award no suit energy.

| Suit | Power | Effect |
| --- | --- | --- |
| Str | Slash | Remove the selected exposed card and the top card of each adjacent column. Gain 1 energy of each removed card’s suit. |
| Int | Trigger | Choose an exposed card to remove a rising run and deal Attack Damage to the scenario. |
| Wis | Perceive | Show the rank and suit of the nearest hidden card in every stack that has one, skipping cards already revealed. |
| Dex | Equip | Spend Dex energy to give another suit 1 energy. Choose the suit by tapping its icon. |
| Con | Recover | Restore 1 HP, up to 10. |
| Cha | Dazzle | Block the extra scenario card or guardian attack on the next draw or column move. |

Each power spends a fixed amount of its own suit’s energy (Str 2, Int 1, Wis 3, Dex 3, Con 1, Cha 2). Powers leave the active card in place. Clearing an encounter automatically advances to the next encounter with newly shuffled decks and carries over your current HP.

## Trigger and scenario HP

Each scenario starts with 30 HP, shown at the bottom left of its banner. Reduce it to 0 with Trigger to clear the scenario. Emptying the tableau while scenario HP remains ends the run in defeat.

Select Trigger and click an exposed card. Remove it for 1 Attack Damage. Continue down that column while each card is face up and one rank higher. Each card adds 1 more damage than the last, so four cards deal 1 + 2 + 3 + 4 = 10 damage. The sequence wraps from 9 to Ace to 2.

Remove one more card, face up or face down. If it continues the sequence, double the total. Otherwise halve the total and round down. Stop before a Door or Lock, or at the end of the column, keeping the damage earned so far. Trigger subtracts the result from scenario HP.

Each suited card Trigger removes adds 1 energy to its Power button, including the final card even if it misses. Removing one Int card earns back the 1 Int spent on Trigger.

For example, a face-up 5 followed by a visible 6 gives 3 damage. A hidden 7 raises that to 6. A hidden 9 reduces it to 1.

## Optional guardian modifiers

Shields and blood drops are disabled. To restore either modifier for future guardian deals, set its percentage in `guardianModifierChance` in `src/game.ts` to `10`. Loading a save clears disabled modifiers while keeping the underlying cards in place.
