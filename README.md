<div align="center">

# 📈 Deep Stock Insights

**A personal research desk for markets, world events and earning online, built for me and my AI agent.**

<p>
  <img src="https://img.shields.io/badge/Python-3.13-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-0.168-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/LightGBM-4.7-02569B?style=for-the-badge&logo=microsoft&logoColor=white" alt="LightGBM" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
</p>
<p>
  <img src="https://img.shields.io/badge/range_accuracy-90.2%25-2ea44f?style=flat-square" alt="90.2% of closes inside the 90% range" />
  <img src="https://img.shields.io/badge/error_vs_old_method-−24%25-2ea44f?style=flat-square" alt="Error 24% lower than the old method" />
  <img src="https://img.shields.io/badge/model_refit-~3_seconds-blue?style=flat-square" alt="Refits in about 3 seconds" />
  <img src="https://img.shields.io/badge/direction_calls-must_pass_a_test-orange?style=flat-square" alt="Direction calls must pass a test" />
</p>

<img src="docs/images/login.png" alt="The Deep Stock Insights sign-in page: a sunrise behind mountains shaped like price lines, with the sign-in form in front" width="900" />

[The idea](#-the-idea) •
[Sections](#-whats-inside) •
[Models](#-the-models) •
[Direction test](#-the-direction-test) •
[API](#-for-ai-agents)

</div>

---

## 💡 The idea

Most market sites guess which way prices will go and never say how often they're wrong. This one works the other way round:

> **📏 Forecast what can be forecast.** How far a price could move is genuinely predictable, so that is the main forecast.
>
> **🧪 Make direction earn its place.** An up-or-down call appears only after its model beats plain guessing on prices it never saw.
>
> **📋 Show the track record.** Every range and model comes with its test results next to it.

> [!WARNING]
> A personal research project. Nothing here is financial advice.

---

## 🧭 What's inside

<table>
<tr>
<td width="50%" valign="top">

### 🎯 Markets: Forecast
Expected move over 1, 3 and 7 days, likely price ranges and warnings when a big move is more likely than usual. Includes a **risk planner** that sets stops from the forecast and sizes a position to the risk you choose.

</td>
<td width="50%" valign="top">

### ⚖️ Markets: Chart and Track record
Up to 25 years of prices with indicators and correlations, how each model scored on unseen prices, and the direction test results. Pick an asset once and switch between the three tabs.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🌍 World news
The few stories most likely to matter for markets, with the reason and the markets to watch, plus a world tension index with ten years of context.

</td>
<td width="50%" valign="top">

### 💼 Earn online
Twelve guides, led by Shopify and YouTube, with strategies, step-by-step launch plans, numbers to watch and sourced rules. Includes profit and YouTube calculators and a list of scam signs.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🤖 AI insights & Agent desk
A scanner that ranks around 50 assets, and a paper-trading agent with decision logs and equity curves.

</td>
<td width="50%" valign="top">

### 🎓 Learn
Plain explanations of the indicators and models used, and a short quiz.

</td>
</tr>
</table>

---

## 🧠 The models

| | Model | Job | Why this one |
|:-:|---|---|---|
| 📏 | **Pooled volatility** | How far a price could move | One regression shared by all assets. Refits weekly in seconds. |
| 🧭 | **Trend** | Direction over the next month | A rule with no fitting, so it cannot be tuned to the test data |
| ⚡ | **LightGBM** | Direction for the next session | Fast, and also powers the scanner |
| 🎲 | **Monte Carlo** | Simulated price paths | A comparison with no model involved |

<details>
<summary><b>📊 Results on unseen prices</b> (click to expand)</summary>
<br>

Walk-forward test on 49 assets, December 2023 to December 2026. Each forecast used only earlier prices.

| Looking ahead | Error vs the previous method | Closes inside the 90% range |
|---|:-:|:-:|
| 1 day | **17.5% lower** | 90.2% |
| 3 days | **24.2% lower** | 90.0% |
| 7 days | **24.2% lower** | 90.2% |

Better than the previous method on 48 or 49 of the 49 assets at every horizon.

</details>

<details>
<summary><b>📚 Research behind it</b></summary>
<br>

- Volatility: Bollerslev, Hood, Huss and Pedersen, ["Risk Everywhere"](https://econpapers.repec.org/RePEc:oup:rfinst:v:31:y:2018:i:7:p:2729-2773.) (2018)
- Trend: Moskowitz, Ooi and Pedersen, time-series momentum (2012)
- World tension: Caldara and Iacoviello, [Geopolitical Risk Index](https://www.matteoiacoviello.com/gpr.htm)

</details>

---

## 🧪 The direction test

Every week each direction model is tested again on every asset. A call reaches the screen only if it passes every gate:

```mermaid
flowchart LR
    A([Direction model]) --> B{Beats always guessing<br/>the more common direction?}
    B -- no --> X[🙈 Hidden<br/>'No proven edge']
    B -- yes --> C{By more than luck?<br/>under 1% chance}
    C -- no --> X
    C -- yes --> D{Still beating it<br/>in the recent half?}
    D -- no --> X
    D -- yes --> E[✅ Shown on the site<br/>and to the agent]
```

> [!NOTE]
> **Latest run:** 0 of 100 model and asset pairs passed, so no direction calls are shown. The test runs in about a minute and never slows the site.

---

## 🔌 For AI agents

Every section is also an API, so an agent reads the same numbers you see.

<details>
<summary><b>View route groups</b></summary>
<br>

| Prefix | Gives |
|---|---|
| `/api/volatility` | Expected moves, ranges, stops, warnings and position plans |
| `/api/direction` | Direction test results, and the calls that passed |
| `/api/predictions` · `/api/analytics` | Model forecasts, accuracy and backtests |
| `/api/market` · `/api/macro` | Prices, indicators and economic data |
| `/api/geopolitics` | Tension index, top stories and headlines |
| `/api/business` | Online-income guides and calculators |
| `/api/scanner` · `/api/agent` | Scanner and paper-trading agent |

</details>

---

## 🛠 Built with

<p align="center">
  <a href="https://skillicons.dev">
    <img src="https://skillicons.dev/icons?i=python,fastapi,sklearn,react,vite,tailwind,sqlite,postgres&theme=dark" alt="Python, FastAPI, scikit-learn, React, Vite, Tailwind, SQLite, PostgreSQL" />
  </a>
</p>

<sub>Data: yFinance · CoinGecko · FRED · Finnhub · Twelve Data · GPR index · BBC, Al Jazeera and UN News feeds</sub>

---

<div align="center">

Built by **Adil**, Birkbeck, University of London, Computer Science

<sub>For research and learning only. Not financial advice.</sub>

</div>
