# REPS

A coach finishes a draft plan and five players nod. Nobody finds out whether they understood it the same way until the third dragon is up and two of them walk in the wrong direction.

REPS tests the plan before match day. Scout the opponent, draft the Fearless series, then put your five in a real pro game that shares champions with your draft. Everyone commits to a route and a call in private. Then all five plans appear at once, and you watch what the pros really did.

![Five plans revealed together: Jungle and Support contest the dragon while Top, Mid and Bot concede it](docs/reveal.jpg)

Built for Sky's The Limit 2026, Category 2 (League of Legends: macro scouting and draft management).

**Live demo:** [reps-rehearsal.vercel.app](https://reps-rehearsal.vercel.app). No account needed, and one person can play it because stand-ins fill the empty seats.

## What it does

**Opponent.** Pick a team and get the habits worth planning for, each with its count and the games behind it. For LYON's last 20 games: first Void Grub in 17, third dragon lost in 12, Seraphine banned in 9.

The map below it shows where each player stood in those games for the third dragon, Void Grubs and Baron, and who is usually missing.

![LYON's positions as the third dragon spawned, with a count per player](docs/heatmap.jpg)

**Draft board.** Bans, picks and sides for a best of 1, 3 or 5 under global Fearless rules. A champion used in game 1 is locked for both teams from game 2 on. Suggestions come from what each current player has actually played.

**Ban planner.** Choose a champion to take away and see what that player really played without it. LYON's jungler took Nocturne in 7 of the 14 games it was available; in the 46 games it wasn't, Xin Zhao and Wukong came out 7 times each and Vi 6. One click puts the ban on the board and another adds the pick you expect. Every count opens to the games behind it, and you can turn it around to see what a ban costs Cloud9.

Under the planner, **Champions left** shows what every player still has for this game, so you can see what a pick costs you later in the series. Coaches can add champions they know from scrims.

**Rehearsal.** For every finished draft, REPS finds real fights with the closest champions: third dragon, Void Grubs or the first Baron, each with you level, ahead and behind. Players join from their own computer or by scanning a QR code, draw a route, choose contest or concede, and name the teammate they need. The reveal flags split calls and pairs who expected to meet but didn't, and shows which routes end where the opponent usually stands. Talk it through, run the same moment again, and compare: 2 of 5 agreed, now 5 of 5.

**Match brief.** The opponent's habits, your drafts, what the team settled and what's still open, ready to print.

The older parts are still here too: weekly practice sessions, a team playbook, private solo practice and a review page.

## Run it

You need Node 22.15 or newer. There are no packages to install.

GRID's licence doesn't allow match data in a public repository, so you build it from the hackathon starter repository.

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter
```

Put that folder next to this one, then run these from the REPS folder:

```bash
npm run data
```

```bash
npm run art
```

```bash
npm start
```

`npm run data` reads 728 series and took 12 seconds on the Mac it was written on. `npm run art` downloads about 5 MB of portraits from Riot's Data Dragon.

REPS then writes `outputs/Coach.html`. Open that file to reach your home page, which shows the next match and what's left to settle; it holds a private key, so don't share it. To let players join from other computers on the same network, use `npm run team` and send each player the link shown under **Invite players**.

Run the tests with `npm test`. `npm run demo` starts the public version, which gives each visitor a separate room; [docs/HOSTING.md](docs/HOSTING.md) covers putting it online.

## What's real and what isn't

- Every scenario, position, draft and count comes from GRID's 2025 and 2026 pro data. REPS doesn't generate match events.
- The feed doesn't name roles, so REPS estimates them from item purchases and lane position. It can be wrong for lane swaps.
- Baron scenarios are picked with hindsight. Teams rarely fight as it spawns, so REPS stops 45 seconds before the first one falls. Somebody always takes it.
- Stand-ins aren't an AI opponent. They copy the route the real pro took, and their call is read from where that player stood when the dragon spawned. Those rounds stay out of team history.
- Closest champions doesn't mean same matchup. The page shows which champions you share and says so.
- No pro team has used REPS yet. It has been tested with simulated players on one computer.

[docs/METHOD.md](docs/METHOD.md) explains each number and threshold. [AI_SHOWCASE.md](AI_SHOWCASE.md) covers how AI tools were used.

## Code

| Path | What's in it |
|---|---|
| `outputs/TrainingRoom.mjs` | The server: rooms, private plans, reveal, practice, playbook |
| `outputs/prep.mjs` | Scouting counts and moment matching |
| `outputs/ui/draft-rules.mjs` | Draft order and Fearless rules, shared by browser and server |
| `outputs/ui/objectives.mjs` | The three fights: names, pits, scores |
| `outputs/ui/qr.js` | QR codes, drawn in the browser so invite links stay private |
| `outputs/ui/` | Pages, plain HTML and JavaScript |
| `outputs/Demo.mjs` | One private room per visitor, on any always-on server |
| `outputs/Vercel.mjs` | The live demo: one small Vercel server per room |
| `outputs/front.mjs` | What both demos share |
| `tools/build-data.mjs` | GRID event files to scenarios and drafts |

MIT licensed. [NOTICE.md](NOTICE.md) lists the parts that belong to others, including Riot's required notice.
