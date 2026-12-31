# How AI tools were used

> Draft. Everything marked TODO needs a true answer from the person submitting, or must be deleted. Don't describe JetBrains work that hasn't happened.

## The short version

One person chose the problem, picked the direction and reviewed the result. Claude Code (Anthropic) wrote most of the code. TODO: what was done in WebStorm, Air or Junie.

## Claude Code

It wrote the server, the pages, the data builder and the tests, following plain-language direction. Some of what the project owner decided along the way:

- turn an early dragon-drill prototype into something a Cloud9 coach could use
- replace the first look with a cleaner one, use one icon set, and make the dropdowns match the site
- remove the coloured strips along card edges
- aim the project at this hackathon, then build the draft-to-rehearsal flow

Several mistakes and one bad idea only turned up when the agent used the app or recounted the data:

- Scouting credited a former player's games to the current starter. The champion list now separates them, and a test recounts it from the raw drafts.
- Role dropdowns on the draft board did nothing when changed, because a team number was compared as text.
- "LYON takes the third dragon, 8 of 20" was true and misleading. It now reads "loses the third dragon, 12 of 20".

- Baron was first going to freeze as it spawned, like dragon. Measuring 197 games showed only 11 teams took it within a minute, so the scenario was redesigned before it was built.

## JetBrains tools

TODO. For each tool really used, write what it did, one prompt or action, and what you kept or changed. Commit `.idea`, `.junie` or `.air` if they exist.

- WebStorm: TODO
- Junie or Air: TODO

## What worked

Tests that compare the app with the original data were worth more than tests of the code alone. They check that drafts follow the order REPS assumes, and that scouting numbers match a separate count.

TODO: one thing you'd do differently, in your own words.
