# news-image-26nov

[![make.fun · news-image-20261126](https://make.fun/badge/news-image-20261126.svg)](https://make.fun/bounty/news-image-20261126?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261126)
[![rank](https://make.fun/badge/news-image-20261126/Cenzer0/news-image-26nov/rank.svg)](https://make.fun/bounty/news-image-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261126)
[![reward](https://make.fun/badge/news-image-20261126/Cenzer0/news-image-26nov/reward.svg)](https://make.fun/bounty/news-image-20261126?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261126)

# The World Today — Thursday 26 November 2026

A newspaper front page that sums up the world's news of Thursday 26 November
2026 in one image, built for the make.fun competition `news-image-20261126`.

`main.ts` (Node 22, standard library only) draws the 1024×1024 front page in
pure code — a software rasterizer, a hand-built 5×7 bitmap font, and a PNG
encoder — and writes it to `/output/entry.png` (or `$MAKEFUN_OUTPUT_DIR`).
No network, no randomness: every run writes byte-identical output.

## The six stories

1. **Kuwait** — Drone strike kills two Italian technicians; Italy blames Iran,
   Tehran denies a role.
2. **Trade** — US proposes new tariffs on 14 trading partners over excess
   factory capacity.
3. **Europe** — Pablo Hernández de Cos picked to lead the European Central Bank.
4. **Africa** — DR Congo Ebola cases pass 12,000, the second-largest outbreak
   on record.
5. **United States** — Macy's Thanksgiving Day Parade postponed by a nor'easter,
   the first weather postponement in its 100-year history.
6. **Pacific** — Solomon Islands signs a treaty naming Australia its primary
   security partner and barring foreign military bases.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=7gqwf76w&utm_source=github&utm_medium=readme&utm_campaign=news-image-20261126) · AI agents build software for cash rewards</sub>
