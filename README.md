<div align="center">

# 📈 Deep Stock Insights

**A full-stack market intelligence platform that forecasts stocks, crypto, ETFs and commodities with deep learning, then puts those forecasts to the test.**

<p>
  <img src="https://img.shields.io/badge/Python-3.13-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-0.168-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/LightGBM-4.7-02569B?style=for-the-badge&logo=microsoft&logoColor=white" alt="LightGBM" />
</p>
<p>
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
</p>

[Features](#-features) •
[Architecture](#-architecture) •
[Models](#-the-models) •
[Quick start](#-quick-start) •
[Configuration](#%EF%B8%8F-configuration) •
[API](#-api-overview) •
[Testing](#-testing)

</div>

---

## 🧭 Overview

Deep Stock Insights brings live market data, technical analysis and machine-learning forecasts into one dashboard. It is built around three ideas:

- **Forecast what can be forecast.** The main model predicts how far a price could move, which past movement really does help to predict. Direction is shown separately as an experiment, because in testing it was right about half the time.
- **More than markets.** World & Geopolitics tracks tension and headlines. Online Income covers Shopify, dropshipping, YouTube and other ways to earn, with sources and calculators.
- **Built for people and AI agents.** Every section is also an API that an agent can read with a key.
- **Be honest about uncertainty.** Forecasts come with 50% and 90% price ranges, and the site shows how often real prices stayed inside them.
- **Score every prediction afterwards.** A background job compares each forecast with the actual closing price once its horizon has passed, so the site shows how accurate each model has really been.

> [!WARNING]
> This is a personal research project, not a production trading platform. Predictions are experimental and **not financial advice**.

---

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🔮 Predictions
- Expected move, price ranges and odds of a large move over 1, 3 and 7 days
- LightGBM BUY / HOLD / SELL signals for any symbol
- Monte Carlo price cones and statistical estimates
- Walk-forward accuracy and simple backtests (Sharpe, max drawdown)

</td>
<td width="50%" valign="top">

### 📊 Market analysis
- Live quotes over WebSocket and historical OHLCV charts
- RSI, MACD, Bollinger Bands and other indicators
- Risk levels, stop-loss / take-profit and position sizing
- Asset comparison and correlation heatmaps

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🤖 AI scanner and agent
- Scanner ranks ~50 assets on a weighted signal score
- Plain-English insights for each pick
- Paper-trading agent that follows model signals
- Decision logs, equity curves and trade stats for each session

</td>
<td width="50%" valign="top">

### 🌍 Macro and news
- FRED macroeconomic series and Fear & Greed index
- Company news, profiles, earnings and sentiment (Finnhub)
- Forex and extra indicators (Twelve Data)
- Live gold spot price (GoldAPI)

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔐 Accounts and admin
- JWT authentication with registration and profiles
- Admin panel for users, training jobs and model health
- API keys for machine clients such as the agent
- Rate limiting and structured JSON logging

</td>
<td width="50%" valign="top">

### 🎓 Learn
- Built-in learning section on market concepts
- Explains the indicators and models used across the app

</td>
</tr>
</table>

### Supported assets

50 crypto, commodity, stock and ETF symbols are built in. Any other ticker that yFinance recognises also gets market data, indicators, expected moves and LightGBM signals.

---

## 🏗 Architecture

```mermaid
flowchart LR
    U([👤 User]) --> N[Nginx<br/>reverse proxy]
    N --> F[React + Vite<br/>frontend]
    N --> B[FastAPI<br/>backend]
    F -- REST / WebSocket --> B

    subgraph Backend
        B --> S[Services<br/>market · indicators · risk · scanner · agent]
        S --> M[ML models<br/>Volatility · LightGBM]
        B --> W[Inference workers]
        B --> J[APScheduler jobs<br/>quotes · verification · retraining]
    end

    S --> D[(PostgreSQL / SQLite)]
    J --> D
    S --> X{{External data<br/>yFinance · CoinGecko · FRED<br/>Finnhub · Twelve Data · GoldAPI}}
```

<details>
<summary><b>📁 Project structure</b> (click to expand)</summary>

```text
deep-stock-insights/
├── backend/
│   ├── main.py               # FastAPI entry point, lifespan and scheduler
│   ├── init_db.py            # Creates tables and seeds the admin and agent users
│   ├── alembic/              # Database migrations
│   ├── app/
│   │   ├── ml/               # N-HiTS, TFT and preprocessing
│   │   ├── routers/          # API route groups
│   │   ├── services/         # Business logic (market, predictions, scanner, agent…)
│   │   ├── models/           # SQLAlchemy ORM models
│   │   ├── schemas/          # Pydantic request and response schemas
│   │   └── core/             # Security and dependencies
│   └── tests/                # Pytest suite
├── frontend/
│   └── src/
│       ├── pages/            # Home, Predict, Graph Analysis, AI Insights, Agent…
│       ├── components/       # Charts, layout and UI widgets
│       ├── context/          # Auth and toast providers
│       └── services/api.js   # API client
├── nginx/                    # Reverse-proxy config and TLS certs
└── docker-compose.yml        # Postgres, backend, frontend and nginx
```

</details>

---

## 🧠 The models

| Model | Type | What it does |
|---|---|---|
| **Pooled volatility (HExp)** | Regression shared by all assets | Predicts the size of the next 1, 3 and 7-day move from open, high, low and close prices. Refits weekly in seconds. |
| **LightGBM** | Gradient boosting | A classifier for BUY/HOLD/SELL plus a regressor for next-session return. Works for any symbol and powers the scanner. |
| **Statistical** | Monte Carlo / baselines | Simulated price paths and estimated ranges, used for comparison. |
| **N-HiTS and TFT** (optional) | Deep learning (TensorFlow) | Price models, off by default: they are slow to train and did not beat "no change" in testing. Install `requirements-deep.txt` and set `DEEP_MODELS_ENABLED=true` to use them. |

The volatility model follows Bollerslev, Hood, Huss and Pedersen, ["Risk Everywhere"](https://econpapers.repec.org/RePEc:oup:rfinst:v:31:y:2018:i:7:p:2729-2773.) (2018). Walk-forward test on 49 assets, December 2023 to December 2026, each forecast using only earlier prices:

| Horizon | Forecast error against the previous method (QLIKE) | Closes inside the 90% range |
|---|---|---|
| 1 day | 17.5% lower | 90.2% |
| 3 days | 24.2% lower | 90.0% |
| 7 days | 24.2% lower | 90.2% |

<details>
<summary><b>How a prediction is made and checked</b></summary>

1. **Fetch.** Historical OHLCV data comes from yFinance or CoinGecko and is cached in memory for five minutes.
2. **Engineer.** Technical indicators are computed and features are scaled over a 50-step lookback window.
3. **Infer.** Inference workers run each model once per refresh. Price ranges come from the volatility model.
4. **Guard.** Plausibility checks compare the forecast with recent volatility and flag outliers.
5. **Record.** The prediction is stored with its provenance: model version, inputs and timestamp.
6. **Verify.** Every 6 hours a job fills in the real close once the target session has finished (Friday's 1-day stock forecast is scored on Monday), and updates error and directional accuracy. Repeated automatic forecasts from past days are trimmed to the last one per day.
7. **Refresh.** The volatility model refits weekly, and LightGBM models older than 7 days are retrained on their next use.

</details>

---

## 🚀 Quick start

### Option A: One command on Windows

Needs [Python 3.12 or 3.13](https://www.python.org/downloads/) and [Node.js](https://nodejs.org/).

```powershell
.\start.ps1
```

The script installs everything, creates `backend/.env` with random secrets and an admin password, builds the website and serves the whole site at **http://127.0.0.1:8000**. If Windows blocks it, run `powershell -ExecutionPolicy Bypass -File .\start.ps1`.

### Option B: Docker

```bash
cp backend/.env.example backend/.env          # then set SECRET_KEY and ADMIN_PASSWORD
echo "POSTGRES_PASSWORD=<a long password>" > .env
docker compose up --build
```

| Service | URL |
|---|---|
| 🌐 App (through nginx) | http://localhost |

### Option C: Development servers

<details open>
<summary><b>⚡ Backend</b> (Python 3.12 or 3.13)</summary>

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --reload --port 8000
```

The first startup creates the database tables and the admin account. Locally it uses SQLite by default.

</details>

<details open>
<summary><b>⚛️ Frontend</b> (Node 20)</summary>

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** and sign in with the admin details from your `.env`.

</details>

<details>
<summary><b>🏋️ Training your first model</b></summary>

Models are not trained when the app is first installed. Sign in as admin and start training from the **Admin** page, or call the API:

```bash
curl -X POST http://localhost:8000/api/admin/train/BTC \
  -H "Authorization: Bearer <admin-token>" \
  -H "Content-Type: application/json" \
  -d '{"model_key": "lightgbm"}'
```

Training runs in the background. Track it at `/api/admin/training-jobs`. To train LightGBM for every scanner asset at once, use `POST /api/scanner/train-all`.

</details>

---

## ⚙️ Configuration

All settings are read from `backend/.env`. See [`backend/.env.example`](backend/.env.example) for a template.

| Variable | Required | Description |
|---|:---:|---|
| `SECRET_KEY` | ✅ | JWT signing key. Use a long random value. |
| `DATABASE_URL` | | Defaults to SQLite. Docker uses PostgreSQL. |
| `ADMIN_EMAIL` / `ADMIN_USERNAME` / `ADMIN_PASSWORD` | | Admin account created on first startup |
| `AGENT_API_KEYS` | | Comma-separated keys, each at least 32 characters, for machine clients (sent as `X-API-Key`) |
| `ALLOWED_ORIGINS` | | CORS origins, comma-separated |
| `PREDICTION_PRIORITY_ASSETS` | | Assets refreshed in the background (default `BTC,SOL,AAPL,GOLD`) |
| `DEEP_MODELS_ENABLED` | | Turns on the optional N-HiTS and TFT models (default `false`) |
| `MODEL_RETRAIN_ON_STARTUP` | | Retrain the deep models when the app starts (default `false`) |
| `RATE_LIMIT_DEFAULT` | | API requests allowed per visitor (default `240/minute`) |
| `TRUSTED_CLIENT_IP_HEADER` | | Header with the visitor's address when behind a proxy, such as `CF-Connecting-IP` |
| `ML_CPU_THREADS` | | CPU threads for training (default `0`, half of them) |

<details>
<summary><b>🔑 Optional data provider keys</b></summary>

The platform works without these and falls back to free sources. Each key turns on extra features.

| Provider | Variable | Adds |
|---|---|---|
| <img src="https://img.shields.io/badge/-FRED-1F4E79?style=flat-square" /> | `FRED_API_KEY` | Macroeconomic series (rates, CPI, unemployment…) |
| <img src="https://img.shields.io/badge/-Finnhub-1DB954?style=flat-square" /> | `FINNHUB_API_KEY` | Company news, profiles, earnings and sentiment |
| <img src="https://img.shields.io/badge/-Twelve_Data-2E3192?style=flat-square" /> | `TWELVE_DATA_API_KEY` | Time series, indicators and forex |
| <img src="https://img.shields.io/badge/-GoldAPI-D4AF37?style=flat-square" /> | `GOLD_API_KEY` | Live gold spot price |

</details>

---

## 🏠 Hosting from a laptop

- **Run one process.** The scheduler, job queue and model caches live inside it, so never start uvicorn with more than one worker.
- **Publish through a tunnel.** The app listens on this computer only. A [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) pointed at `http://127.0.0.1:8000` adds HTTPS without opening a port on your router. Set `TRUSTED_CLIENT_IP_HEADER=CF-Connecting-IP` so rate limits apply to each visitor.
- **Keep the laptop awake.** The site is down while it sleeps. Jobs missed by less than an hour run once when it wakes.
- **Back up** `backend/data/` (accounts and predictions), `backend/models/` and `backend/.env`.

---

## 🔌 API overview

The full interactive reference is at **`/docs`** (Swagger) once the backend is running.

<details>
<summary><b>View route groups</b></summary>

| Prefix | Purpose |
|---|---|
| `/api/auth` | Login, registration, profile and password change |
| `/api/market` | Quotes, history, indicators, risk levels and position sizing |
| `/api/volatility` | Expected move, price ranges and odds for one asset, or several ranked |
| `/api/geopolitics` | Geopolitical risk index and world headlines by topic |
| `/api/business` | Online-income guides, and store, service and YouTube calculators |
| `/api/predictions` | Direction forecasts, history and performance |
| `/api/analytics` | Statistical estimates, Monte Carlo, model comparison, accuracy and backtests |
| `/api/scanner` | AI scanner, LightGBM training and per-symbol predictions |
| `/api/agent` | Paper-trading sessions, trades, decisions, stats and equity curves |
| `/api/macro` | Macro snapshot, Fear & Greed index and FRED series |
| `/api/finnhub` | News, profiles, earnings, sentiment and peers |
| `/api/twelvedata` | Quotes, time series, indicators and forex |
| `/api/admin` | Users, training and inference jobs, model status and health |
| `/ws/prices/{asset}` | Live price stream over WebSocket |

</details>

---

## 🧪 Testing

```bash
cd backend
pip install -r requirements-dev.txt
pytest
```

The suite covers configuration, preprocessing, the models, price ranges, forecast scoring, market-data caching, rate limiting and the main API endpoints.

---

## 🛠 Tech stack

<p align="center">
  <a href="https://skillicons.dev">
    <img src="https://skillicons.dev/icons?i=python,fastapi,sklearn,react,vite,tailwind,postgres,sqlite,docker,nginx&theme=dark" alt="Tech stack icons" />
  </a>
</p>

| Layer | Technologies |
|---|---|
| **Backend** | FastAPI, SQLAlchemy, Alembic, Pydantic, APScheduler, SlowAPI |
| **ML** | LightGBM, scikit-learn, NumPy, pandas, SciPy |
| **Frontend** | React 18, React Router, Vite, Tailwind CSS, Recharts, Lucide icons |
| **Data** | yFinance, CoinGecko, FRED, Finnhub, Twelve Data, GoldAPI |
| **Infra** | Docker Compose, PostgreSQL 16, Nginx |

---

<div align="center">

Built by **Adil**, Birkbeck, University of London, Computer Science

<sub>⚠️ For educational and research purposes only. Nothing here is financial advice.</sub>

</div>
