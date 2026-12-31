# Putting the demo online

`node outputs/Demo.mjs` serves the public home page (`outputs/ui/home.html`) and gives each visitor a private room with a sample LYON plan. A room uses roughly 140 MB of memory and closes after 30 idle minutes. `REPS_ROOMS` sets how many can be open at once (8 by default), so plan for 2 GB, or lower the limit on a smaller machine.

Use a host that runs a normal, always-on Node process or a container. Serverless platforms won't work, because rooms live in memory, and neither will running two copies behind a load balancer.

Vercel was tried on 31 December 2026. One visitor could finish a round, but with four at once most room requests failed, because Vercel spread them over several servers. `tools/build-vercel.mjs` packs the demo for it, with the match data inside a private function, but rooms need shared storage before that version is usable.

1. Build the data and images as the README describes. They aren't in git, so a host that deploys straight from GitHub won't have them. Deploy from your computer instead.
2. Build the container from the project folder:

   ```bash
   docker build -t reps .
   ```

3. Push it to a **private** registry only. The image contains GRID data.
4. Run it with port 8080 exposed and HTTPS in front. The host must pass on `X-Forwarded-Proto` and the original `Host` header.
5. Open `/health`; it should say `ok`. Then open the site in a private window and play a full round.

Keep it running until judging ends on 4 February 2027, then delete the service and the image.
