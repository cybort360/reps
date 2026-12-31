# How REPS works out what it shows

## Source

GRID series-state files from the Sky's The Limit 2026 starter repository: 1,694 games from 728 series. `tools/build-data.mjs` reads each file once and keeps the draft, the first objectives, and the seconds around the third dragon.

The draft order was checked against the data. So was the Fearless rule: no champion repeats inside any series, for either team. Both checks run in `npm test`.

## Choosing scenarios

The third dragon is the first one where the score is always 1–1, 2–0 or 0–2, so contesting it is a real choice. A game qualifies when:

- the first two dragons were each taken after they spawned and before the next one did, by a known team
- all ten positions are recorded within 5 seconds of the freeze point, which is 30 seconds before the spawn
- recording continues past the spawn

That leaves 1,467 scenarios. A result recorded for the third dragon is shown as recorded; if the feed has none, REPS doesn't guess.

Match rehearsals add two fights from the top river:

- **Void Grubs, 1,340 scenarios.** Frozen 30 seconds before the first wave spawns. A team wins the wave by taking two of the three; if nobody did within two minutes, no winner is shown. In a check of 199 games, half of the first grubs fell within 33 seconds of spawning.
- **First Baron, 1,320 scenarios.** Frozen 45 seconds before it falls, with the plan due 15 seconds before. Freezing at the spawn would've been a poor drill: in 197 games where Baron spawned, only 11 teams took it within a minute. The cost is hindsight, because every scenario ends with somebody taking Baron.

For these two, level, ahead and behind mean gold: within 500 for Void Grubs, within 1,500 for Baron. Weekly practice and team history still use the third dragon only.

## Roles

GRID's feed doesn't include them. Support is whoever bought the support item. Jungle spends the most time away from lanes between 3:00 and 8:30, and the other three follow from which side of the map they stood on. A final pass leans towards the role each player usually has.

## Scouting

Counts cover the team's last 10, 20 or 40 games and always show the total. Habits are ordered by how often they happened. A few cut-offs stop weak ones from appearing:

- a player's champion needs 3 games by the current starter
- a jungle starting side needs 65% of games, read from the jungler's position at 1:45
- the third dragon needs 5 games

Twenty games is a small sample. REPS shows counts and never a predicted win rate.

## Where the opponent stands

Each dot is one current starter at the moment the plan is due: the spawn for dragon and Void Grubs, 15 seconds before the fall for Baron. Dead players and former starters are left out, so totals differ by player. The dashed ring is 4,200 units, which is close enough to join the fight and wide enough to reach the nearest lane.

After a reveal, REPS compares your five route ends with the opponent's spots from the same map side, over their last 40 games. It mentions a player who stood within 1,500 units in at least 40% of five or more games. The game being rehearsed is never counted.

## Ban planner

It covers each current starter's games within the team's last 60 official games. A champion was available to a player if nobody had banned or picked it before that player's own pick, and nobody had used it earlier in the series. Draft order matters: a ban that came after the player had already picked didn't take anything away from them.

When it wasn't available, REPS records why (banned, used earlier, or picked first by someone else) and what the player chose instead. Games are left out when an earlier game of the same series is missing from the data, because then nobody can say what was locked.

Champions are listed by times played divided by times available plus 3. The 3 stops "2 of 2" from ranking above "9 of 14". Only champions played at least three times appear.

The win records with and without a champion are plain counts. Opponents, sides and the rest of the draft changed too, so they can't show that a ban caused a loss. LYON won 32 of the 46 games their jungler played without Nocturne available. Under Fearless, many games without a champion are also later games in a series, and picks there are narrower for everyone.

## Champions left

A regular is a champion the current starter picked at least twice in the team's last 40 official games, or one the coach added. Picks in any other game of the series remove it for both teams. Scrims and solo queue aren't in the data, which is why the coach can add to the list.

## Matching a draft to a real game

Each scenario is scored from both teams' point of view.

| Match | Points |
|---|---|
| Your champion in the same role | 4 |
| Your champion in another role | 2 |
| Same champion class in that role | 0.5 |
| Opponent's champions | 75% of the above |
| Same map side | 1.5 |
| Same opponent | 1 |
| Gold difference | minus 1 per 2,500 |
| Already rehearsed | minus 20 |

The best scenario at each dragon score is shown. These weights are a judgement, not something learned from results.

## The reveal

- **Split call:** at least one player contests while another concedes.
- **Missed pair:** a player needs a teammate whose route ends more than 2,000 units away.
- **Nobody near the pit:** someone contests, but no route ends within 2,000 units of it.

Running the same moment again compares the two attempts. Agreement is the larger of the contest and concede groups; undecided counts for neither.

A plan that differs from the pros isn't marked wrong. One game shows what happened once, and REPS only checks whether your five agree.

## Stand-ins

For an empty seat, REPS takes the real player's path from the freeze to the spawn. Within 4,200 units of the pit at the spawn counts as contest, further away as concede. Rounds with stand-ins, or with the coach playing a role, are saved with the match plan and never added to team history.

## Known limits

Three fights are covered. Drafts aren't scored, and team fights aren't simulated.
