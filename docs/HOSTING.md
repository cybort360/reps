# Putting the demo online

The live demo runs on Vercel at [reps-rehearsal.vercel.app](https://reps-rehearsal.vercel.app).

## How it works on Vercel

A REPS room lives in one server's memory, and Vercel spreads visitors over many copies of a function. In the first version, about 9 in 10 room requests failed with four visitors at once.

So each visitor now gets a small server of their own, a [Vercel Sandbox](https://vercel.com/docs/sandbox). `outputs/Vercel.mjs` starts it, then passes requests to it. The room's address travels in a signed cookie, or in the invite link for players, so any copy of the function can find it.

- The match data sits in a private image that rooms start from. The public side has only pages, the map and champion icons.
- Rooms can't reach the internet.
- A room closes about 15 minutes after the coach's last open page, and always within 45 minutes. That's the limit on Vercel's free plan.

The free plan allows 10 rooms at once and 420 GB-hours of memory a month, about 210 hours of open rooms. Past that, new rooms stop opening and nothing is billed.

## Publishing a change

Build the data and images as the README describes, on a Mac. Then:

```bash
vercel env pull .env.local
```

```bash
node --env-file=.env.local tools/build-vercel.mjs && vercel deploy --prebuilt --prod
```

A new project also needs `vercel link` and a long random `REPS_SECRET` in its production settings. Don't connect the GitHub repository to Vercel: it has no match data, so an automatic deployment would replace the demo with a broken one.

## After judging

Judging ends on 3 February 2027. Delete the Vercel project after that, along with its sandbox snapshots, because they contain GRID data.

## Another host

`node outputs/Demo.mjs` does the same job on one always-on server. A room uses roughly 140 MB of memory and closes after 30 idle minutes. `REPS_ROOMS` sets how many can be open (8 by default), so plan for 2 GB. Run a single copy, put HTTPS in front, and pass on `X-Forwarded-Proto` and the original `Host` header. The `Dockerfile` builds a container for it, which must stay in a private registry because it contains GRID data. The container hasn't been test-built.
