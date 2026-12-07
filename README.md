<div align="center">

# Installous

**A personal AI investor: live market data, a five-factor stock score and a Claude-powered analyst.**

[![CI](https://github.com/Xeoul/Installous/actions/workflows/ci.yml/badge.svg)](https://github.com/Xeoul/Installous/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Claude](https://img.shields.io/badge/AI-Claude-D97757?logo=anthropic&logoColor=white)

[**Live demo**](https://xeoul.github.io/Installous/) · [Case study](https://xeoul.github.io/projects/installous/)

<img src="https://xeoul.github.io/images/projects/installous.webp" alt="Installous dashboard" width="760">

</div>

A private web app for researching stocks and picking investments. It combines live market data, a five-factor stock
scoring model, and an AI analyst that knows your portfolio and investor profile.

## Features

| Feature | What it does |
|---|---|
| **Dashboard** | Portfolio value, today's change, total gain/loss, your watchlist with 1D sparklines, and the day's top-ranked stocks. |
| **Top Picks** | Ranks ~40 large-cap US stocks plus your watchlist by the Installous score. Sort by any factor and filter by sector. |
| **Stock pages** | A Robinhood-style chart with a live 1D intraday view (dotted previous-close line, green or red for up or down, digits that roll as you scrub) plus 1W to 5Y, the factor score breakdown, key metrics, news and a one-click AI investment thesis. |
| **Live prices** | While the market's open, prices stream in every second from Yahoo Finance's free feed, straight to your browser. Outside regular hours, the pre-market or after-hours price shows under the headline. |
| **AI Advisor** | Chat with an analyst that calls live tools (quotes, fundamentals, price history, news, your portfolio, the screener and web search) and gives clear buy / hold / avoid views tailored to your profile. |
| **AI Fund** | A rules-only $100,000 paper portfolio that picks stocks from the Installous score by itself and is measured against the S&P 500, with every trade and its reason logged. [More below](#the-ai-fund). |
| **Options Lab** | A live paper bot that trades SPX iron condors overnight. [More below](#options-lab). |
| **Compare** | Up to 4 stocks side by side, with performance from the same starting point and scores and metrics in one table. |
| **Earnings & dividends** | The next earnings date and estimates, the last four quarters' beats and misses, and yearly dividend history. |
| **Portfolio & profile** | Track positions with average cost, live value, gain/loss and weight. Set your risk tolerance, time horizon and goals; the advisor uses them in every answer. |
| **Alerts** | The demo workflow opens a GitHub issue assigned to you (which GitHub emails) when the AI Fund trades, plus a weekly digest after Friday's close. |

**Built like a phone app.** Add it to your home screen and it opens full-screen, with a bottom tab bar, a "More" sheet,
safe-area spacing for the notch and home indicator, quick page crossfades (React `<ViewTransition>`), press feedback and
no zoom-on-focus. Pages load about 180-190 KB of gzipped JavaScript: charts are plain SVG (no chart library), the AI
chat and its markdown renderer load only when used, and recent data is cached in memory so going back is instant.

## The Installous score

Each stock gets 0–100 on five factors, blended into an overall score:

| Factor | Weight | Inputs |
|---|---|---|
| Value | 20% | Forward/trailing P/E, PEG, EV/EBITDA, P/S |
| Quality | 25% | ROE, operating and net margin, debt/equity, free cash flow |
| Growth | 20% | Revenue and earnings growth, implied forward EPS growth |
| Momentum | 20% | Price vs 50/200-day averages, 52-week return and range position |
| Analyst sentiment | 15% | Consensus rating, upside to mean price target |

Ratings: **≥72** Strong Buy · **≥60** Buy · **≥45** Hold · **≥33** Weak · below that Avoid. Weights and thresholds
live in `src/lib/scoring.ts` if you want to tune them.

## The AI Fund

A paper-money portfolio that runs on rules alone, with no human picks:

1. Start with $100,000.
2. Every 7 days, hold the top 10 stocks by Installous score at equal 10% weights.
3. Keep a holding while it stays in the top 15 and scores at least 45 (Hold); otherwise sell it and buy the next best.
4. Only trim or top up a position once it drifts more than 2 points from its target weight.
5. Every fill pays a 0.05% simulated trading cost. Returns exclude dividends for both the fund and the S&P 500 (SPY).

The Fund page also shows its track record (return, worst drop from a peak, volatility, win rate, best and worst
positions) and a **5-year backtest** of the same rules (`npm run backtest`, logic in `src/lib/backtest.ts`). Free data
only has today's fundamentals, so the backtest ranks stocks by the momentum factor alone, which can be rebuilt from past
prices, and each day's decisions use only prices up to the day before. It's compared against SPY and against simply
buying the same 50 stocks and holding them, because those stocks are today's large caps, chosen with hindsight.

It runs in the demo's GitHub Actions workflow (`npm run fund`, logic in `src/lib/fund.ts`). Its state (cash, positions,
trade log and daily value history) is saved to the `fund-data` branch. The Fund page reads the published copy, so the
local app shows the same fund as the live demo. To restart the fund from $100,000, delete `fund.json` on that branch.

## Options Lab

A live paper bot that trades SPX (S&P 500 index) iron condors the way they're traded by hand, at real (delayed) Yahoo
quotes.

- **Daily cycle.** Right after each market day's close it settles the condor expiring today as a win or a loss, then
  sells the next condor expiring the next trading day. Index options trade until 4:15pm ET, so the new trade is sized
  from the real result.
- **The trade.** Short strikes at about 7 delta with 30-point wings, so the index has to move about 1.5 standard
  deviations overnight to lose. A win collects about $200-$300 and a full loss costs about $2,700 per contract; it wins
  about 96% of trades in a 10-year backtest.
- **Sizing.** Each condor is sized so a full loss would cost 30% of the account (15% while the account is 25% or more
  below its high), so wins compound into bigger trades.
- **When it sits out.** Days when a Fed decision, CPI or jobs report would land while a condor is open
  (`src/lib/news-days.ts`), when options price the market above 25% volatility, the day after the index moves more than
  1.5%, or when the condor pays under $100.

It runs on its own workflow (`condor.yml`), which keeps a run alive through each close. The page shows the order as it's
placed and each open condor marked live off the index's streamed price (P/L, payoff chart and estimated leg prices), and
the bot's trades and skips are pushed to your phone by a daily Claude routine. The backtesting engine behind its choices
(`src/lib/options.ts`, Black-Scholes from the VIX since historical option prices aren't free) is kept for research.

<p align="center">
  <img src="https://xeoul.github.io/images/projects/installous-fund.webp" alt="AI Fund page" width="49%">
  <img src="https://xeoul.github.io/images/projects/installous-options.webp" alt="Options Lab page" width="49%">
</p>

## Getting started

Requires Node.js 20.9+.

```bash
npm install
cp .env.example .env.local   # then add your ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
```

Checks (the same ones CI runs on every pull request):

```bash
npm run lint
npm run typecheck
npm test
```

> [!NOTE]
> Market data comes from Yahoo Finance and needs no API key. Everything except the AI advisor works without
> `ANTHROPIC_API_KEY`. Your watchlist, holdings and profile are saved to `data/store.json`; that folder is git-ignored
> so your positions never get committed.

## Live demo

A static build of the app is published to GitHub Pages at **https://xeoul.github.io/Installous/**.

- **Market data:** `.github/workflows/demo.yml` snapshots it for about 50 large-cap stocks every 30 minutes while US
  markets are open, then rebuilds and redeploys the site.
- **Portfolio, watchlist and profile:** saved in each visitor's browser.
- **AI advisor:** runs in the browser with the visitor's own Anthropic API key, which never leaves their browser except
  to go to `api.anthropic.com`.

To build the demo locally:

```bash
npm run demo:data    # writes public/demo-data/
npm run build:demo   # static export to out/, served under /Installous
```

One-time setup: in the repo's **Settings → Pages**, set **Source** to **GitHub Actions**.

## Project layout

```
src/lib/market.ts        Yahoo Finance data access with caching
src/lib/scoring.ts       Five-factor scoring model
src/lib/advisor-core.ts  Claude advisor: system prompt, tools, streaming tool-use loop (server or browser)
src/lib/client-data.ts   Data access for the UI: /api routes, or the static snapshot in the demo
src/lib/store.ts         JSON-file persistence (watchlist, holdings, profile)
src/app/api/*            Route handlers used by the full app
src/app/*                Pages: dashboard, picks, stock, advisor, portfolio, settings
scripts/                 Demo data snapshot and static build
```

## Disclaimer

> [!WARNING]
> Installous is a personal research tool, not a licensed financial adviser. Scores and AI output can be wrong. Market
> data may be delayed. You make your own investment decisions.
