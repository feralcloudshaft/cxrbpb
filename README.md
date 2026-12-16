> 📈 **free trading signals — daily picks** — [subscribe here](https://194-242-56-10.sslip.io/m/gh)

# Options_Trading_Model
A quantitative options trading platform that brings together mathematical finance, statistical modeling, and macroeconomic analysis. Built with Python, FastAPI, React, and Polygon.io, it implements Black-Scholes, implied volatility estimation, backtesting, stress testing, and a macro bias framework to produce data-driven trading recommendations.

# Options Trading Model

A personal analytics platform: a Python quant engine (Black-Scholes pricing, a Newton-Raphson IV solver, an Expected Value framework, etc.) exposed through a FastAPI backend and visualized in a custom React dashboard, running on Polygon.
## Overview

Most retail options tools either hide their math behind a black box or charge a monthly subscription for data most personal projects don't need. This project takes the opposite approach: every number on the dashboard — implied volatility, Greeks, expected move, probability of profit — is derived from first principles in code I wrote and verified against hand-worked examples, rather than pulled pre-calculated from a paid feed, which lets me measure its accuracy.

The core insight the whole project is built around: **Black-Scholes is a two-way street.** Give it volatility, and it returns a price. Give it an observed market price instead, and it returns volatility. That single idea is what makes it possible to run this entirely on a free data plan — Polygon.io's free tier provides end-of-day closing prices but no Greeks or IV, so the engine solves for IV itself from the closing price, just as a real broker's option chain does internally.

## Architecture Diagram

```mermaid
graph TD
    A[React Dashboard<br/>Vite + Recharts] -->|REST calls| B[FastAPI Backend]
    B -->|EOD close, contracts,<br/>expirations| C[Polygon.io API<br/>Options]
    B --> D[Python Quant Engine]
    D --> D1[Black-Scholes Pricing]
    D --> D2[Newton-Raphson IV Solver]
    D --> D3[Expected Move / Probability]
    D --> D4[Expected Value Framework]
    D -->|Greeks, IV, EV,<br/>probability| B
    B -->|JSON| A

    style A fill:#181C24,stroke:#F2B84B,color:#EBEDF1
    style B fill:#181C24,stroke:#2DD4A7,color:#EBEDF1
    style C fill:#181C24,stroke:#7C8494,color:#EBEDF1
    style D fill:#181C24,stroke:#F2B84B,color:#EBEDF1
```

The frontend and backend are decoupled — the dashboard communicates with the backend over plain HTTP, so either side can be swapped independently (a different data provider on the backend, a different UI framework on the frontend) without touching the other.

## Quantitative Models

### Black-Scholes Engine
- European option pricing (calls and puts)
- Full Greeks: **Delta, Gamma, Theta, Vega, Rho**
- Pure-function implementation (`black_scholes.py`) with no side effects — the same math is independently reimplemented in the dashboard's client-side JS and verified to agree to 4+ decimal places

### Implied Volatility Model
- Newton-Raphson solver with a bisection fallback for cases where vega is near zero (deep ITM/OTM) and Newton-Raphson fails to converge
- **Market IV calibration**: solves for IV directly from an observed EOD closing price, since the free data tier doesn't provide pre-computed IV

### Expected Move Model
- `S₀ × IV × √(DTE / 365)` — the 1σ price boundary that the options market is implicitly pricing in
- Cross-checked against Black-Scholes' own N(d2) at the same boundary to confirm the two independent methods agree

### Probability Engine
- Risk-neutral probability of expiring in-the-money via N(d2) (calls) / N(-d2) (puts)
- IV Rank and IV Percentile, to gauge whether current volatility is cheap or rich relative to its own history

### Expected Value Framework
- EV is proven to collapse to ≈0 when using the market's own implied probability, verified numerically against a full integration over the risk-neutral lognormal distribution
- Only becomes meaningfully non-zero when a probability estimate differs from the market's own IV, i.e., when there's an actual thesis (fundamentals, catalyst, historical mispricing pattern) behind the trade rather than just trading the market's number back to itself

## Macro Bias Framework
**Status: Planned, not yet implemented.**

The intent is a lightweight macro overlay that adjusts position sizing/conviction rather than the pricing math itself:
- **Interest rates** — Fed policy direction, since rates enter Black-Scholes directly via `r` and shift the relative value of calls vs. puts
- **VIX** — broad market volatility regime, as context for whether a stock's own IV Rank is elevated because of the stock or the market
- **Market trend** — simple regime detection (trending vs. chopping) to bias directional vs. neutral strategies
- **Economic indicators** - CPI/jobs data release dates, since these often coincide with volatility spikes independent of any single stock's earnings

## Backtesting Framework
- `backtest_scaffold.py`: a vendor-agnostic, plain-pandas backtest loop that takes historical trade opportunities and a pluggable probability model, then scores predicted EV against realized P&L
- Currently runs on illustrative sample data — real historical option chains aren't wired in yet
- **Planned**: a QuantConnect (LEAN) port of the same edge-testing logic, since QuantConnect's free tier bundles multi-year historical options data directly, avoiding the need to source and store historical chains manually

## Technology Stack

| Layer | Tools |
|---|---|
| **Backend** | Python 3.12, FastAPI, Uvicorn, NumPy, SciPy, Pandas, Requests, python-dotenv |
| **Frontend** | React (Vite), Recharts, Lucide React |
| **Market Data** | Polygon.io |
| **Math Engine** | Custom Black-Scholes / Newton-Raphson implementation, no external pricing libraries |

## Installation

**Backend:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # add your POLYGON_API_KEY
uvicorn main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The backend must be running for the "Pull EOD Quote," "Load Real Dates," and "Load Real History" features — everything else on the dashboard (Greeks, EV, payoff diagrams) computes instantly client-side from whatever's in the input fields.

## Screenshots as of Aug 07,2026

<img width="1126" height="740" alt="Screenshot 2026-08-08 at 10 03 19 AM" src="https://github.com/user-attachments/assets/c4ba9de5-bd1e-46f0-aa9f-ef74c3b3f6dc" />

<img width="1119" height="738" alt="Screenshot 2026-08-08 at 10 02 20 AM" src="https://github.com/user-attachments/assets/34577916-c9ef-4e66-a0b7-334599aada3a" />

<img width="1122" height="741" alt="Screenshot 2026-08-08 at 10 00 34 AM" src="https://github.com/user-attachments/assets/2f684f1c-53c0-4546-951a-c8e2baf8d617" />

<img width="1129" height="788" alt="Screenshot 2026-08-08 at 10 01 30 AM" src="https://github.com/user-attachments/assets/192466d6-dbc4-46d4-a62c-28ad514ed986" />



## On-going Additions & Improvements
- QuantConnect backtesting integration (see Backtesting Framework above)
- ForeCast Calibration Engine
- Financial Modeling prep API connection(to amke sure deciosn making is backed and aided theoguh deep analysis on financial statements)
- Paper-trading integration (to test model)
- Monte-Carlo Simulation Engine(allows you simulate thousands of scenarios)
- Volatility Surface Modelling(adds more variance to the implied volatilty)- instead of a single implied volatility ; it lets you detect expensive, cheap options and volatility skew.
- Bayesesian Probability Engine
- GARCH Volatility ForeCasting -(as implied in the name , forecasts future volatilty , doesnt rely solely on historical volatility)
- Macro Bias Framework implementation
- Kelly Criterion Position Sizing
- Strike/expiration pagination beyond the current single-page lookup
- Position-level and portfolio-level risk aggregation across multiple open positions
- An inbuilt reccomendations system that allows users to specify their risk level and also the exact decsion to make.



---

**📡 free trading signals — daily picks** → https://194-242-56-10.sslip.io/m/gh
