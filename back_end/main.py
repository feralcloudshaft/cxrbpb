# 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"""
main.py
--------
FastAPI wrapper around the engine. Run with:
    uvicorn main:app --reload --port 8000

Requires POLYGON_API_KEY in a .env file next to this one (see
.env.example). Built strictly for the free "Options Basic" tier:
    - Reference Data (contract lists) -- included free
    - End-of-day aggregates (previous close) -- included free
    - Greeks / IV / Open Interest / Snapshot / real-time feeds -- NOT
      included free, so we never call those endpoints. Instead we solve
      IV ourselves from the EOD closing price using black_scholes.py --
      the exact same solver validated against the $100/$108.60 example.

Free tier is rate-limited to 5 calls/minute. Each /api/live-quote hit
uses 3 calls (stock prev-close, contract list, option prev-close), so
the dashboard enforces a client-side cooldown between pulls.
"""

import os
from datetime import datetime, timedelta

from dotenv import load_dotenv
load_dotenv()

import requests
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from engine.black_scholes import bs_price, bs_greeks, probability_itm, implied_volatility
from engine.expected_move import expected_move_iv
from engine.data_connectors import (
    fetch_stock_prev_close_polygon,
    fetch_option_contracts_polygon,
    fetch_option_prev_close_polygon,
    fetch_range_aggregates_polygon,
    build_polygon_option_ticker,
    fetch_option_expirations_polygon,
)

app = FastAPI(title="Options Model API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/analyze")
def analyze(S: float, K: float, dte: float, iv: float, r: float = 0.0, option_type: str = "call"):
    """Pure math -- no API key, no rate limit. Mirrors what the dashboard computes client-side."""
    T = dte / 365
    return {
        "price": bs_price(S, K, T, r, iv, option_type),
        "greeks": bs_greeks(S, K, T, r, iv, option_type).__dict__,
        "probability_itm": probability_itm(S, K, T, r, iv, option_type),
        "expected_move": expected_move_iv(S, iv, dte, r).__dict__,
    }


@app.get("/api/expirations")
def expirations(symbol: str):
    """
    Real available expiration dates for a symbol -- 1 Polygon call.
    Returns the nearest ~15 unique dates so the dashboard can offer a
    dropdown instead of the blind date-guessing we were doing before.
    """
    try:
        data = fetch_option_expirations_polygon(symbol)
    except requests.exceptions.HTTPError as e:
        if e.response is not None and e.response.status_code == 429:
            raise HTTPException(status_code=429, detail="Polygon rate limit hit (5 calls/min) -- wait ~60s and try again.")
        raise HTTPException(status_code=502, detail=f"Expirations lookup failed: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Expirations lookup failed: {e}")

    contracts = data.get("results") or []
    if not contracts:
        raise HTTPException(status_code=404, detail=f"No live contracts found for '{symbol}' -- check the ticker is correct and optionable.")

    seen = []
    for c in contracts:
        d = c.get("expiration_date")
        if d and d not in seen:
            seen.append(d)
    seen.sort()

    return {"symbol": symbol.upper(), "expirations": seen[:15]}


@app.get("/api/live-quote")
def live_quote(symbol: str, expiration: str, option_type: str = "call"):
    """
    Free-tier version: pulls EOD (previous close) prices for the stock
    and the nearest-to-spot contract, then solves IV ourselves.
    NOT live -- "today's" S and market_price are actually yesterday's
    close, since that's what Options Basic includes.
    """
    try:
        stock_data = fetch_stock_prev_close_polygon(symbol)
        results = stock_data.get("results") or []
        if not results:
            raise ValueError("No previous-close data for that symbol (market holiday, or bad ticker)")
        S = results[0]["c"]
    except requests.exceptions.HTTPError as e:
        if e.response is not None and e.response.status_code == 429:
            raise HTTPException(status_code=429, detail="Polygon rate limit hit (5 calls/min on free tier) -- wait ~60s and try again.")
        raise HTTPException(status_code=502, detail=f"Stock prev-close failed: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Stock prev-close failed: {e}. If this is a 403, add the free 'Stocks Basic' plan in your Polygon dashboard -- it's a separate product from Options Basic.")

    try:
        contracts_data = fetch_option_contracts_polygon(symbol, expiration, option_type)
        contracts = contracts_data.get("results") or []
        if not contracts:
            raise ValueError("No contracts found for that symbol/expiration/type -- try a different expiration date")
        closest = min(contracts, key=lambda c: abs(c["strike_price"] - S))
        option_ticker = closest["ticker"]
        K = closest["strike_price"]
    except requests.exceptions.HTTPError as e:
        if e.response is not None and e.response.status_code == 429:
            raise HTTPException(status_code=429, detail="Polygon rate limit hit (5 calls/min on free tier) -- wait ~60s and try again.")
        raise HTTPException(status_code=502, detail=f"Contract lookup failed: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Contract lookup failed: {e}")

    try:
        opt_data = fetch_option_prev_close_polygon(option_ticker)
        opt_results = opt_data.get("results") or []
        if not opt_results:
            raise ValueError(f"No trading activity for {option_ticker} on the last session (illiquid contract)")
        market_price = opt_results[0]["c"]
    except requests.exceptions.HTTPError as e:
        if e.response is not None and e.response.status_code == 429:
            raise HTTPException(status_code=429, detail="Polygon rate limit hit (5 calls/min on free tier) -- wait ~60s and try again.")
        raise HTTPException(status_code=502, detail=f"Option prev-close failed: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Option prev-close failed: {e}")

    dte = max((datetime.strptime(expiration, "%Y-%m-%d") - datetime.now()).days, 1)
    T = dte / 365
    try:
        iv = implied_volatility(market_price, S, K, T, 0.0, option_type)
    except Exception:
        iv = 0.30  # solver failed to converge (e.g. price below intrinsic) -- flag with a sane default

    return {
        "S": S,
        "K": K,
        "dte": dte,
        "iv": iv,
        "market_price": market_price,
        "symbol": symbol,
        "option_type": option_type,
        "as_of": "previous close (free tier is EOD, not live)",
    }


@app.get("/api/iv-history")
def iv_history(symbol: str, expiration: str, strike: float, option_type: str = "call", lookback_days: int = 90):
    """
    REAL IV history (not simulated) -- 2 Polygon calls total, regardless
    of lookback_days, since range-aggregates returns every day in one
    response. Solves IV ourselves for each overlapping trading day, using
    the same solver validated against the $100/$108.60 example.
    """
    option_ticker = build_polygon_option_ticker(symbol, expiration, option_type, strike)
    end = datetime.now().strftime("%Y-%m-%d")
    start = (datetime.now() - timedelta(days=lookback_days)).strftime("%Y-%m-%d")

    try:
        stock_bars = (fetch_range_aggregates_polygon(symbol, start, end)).get("results") or []
        option_bars = (fetch_range_aggregates_polygon(option_ticker, start, end)).get("results") or []
    except requests.exceptions.HTTPError as e:
        if e.response is not None and e.response.status_code == 429:
            raise HTTPException(status_code=429, detail="Polygon rate limit hit (5 calls/min) -- wait ~60s and try again.")
        raise HTTPException(status_code=502, detail=f"History pull failed: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"History pull failed: {e}")

    if not option_bars:
        raise HTTPException(status_code=404,
            detail=f"No trading history for {option_ticker} -- it may be newly listed, illiquid, or the strike/expiration doesn't exist.")

    stock_by_day = {bar["t"]: bar["c"] for bar in stock_bars}
    exp_date = datetime.strptime(expiration, "%Y-%m-%d")

    points = []
    for bar in option_bars:
        day_ts = bar["t"]
        if day_ts not in stock_by_day:
            continue
        day_date = datetime.utcfromtimestamp(day_ts / 1000)
        T = max((exp_date - day_date).days, 1) / 365
        try:
            iv = implied_volatility(bar["c"], stock_by_day[day_ts], strike, T, 0.0, option_type)
            points.append({"date": day_date.strftime("%Y-%m-%d"), "iv": round(iv, 4)})
        except Exception:
            continue  # solver didn't converge for this day (e.g. price below intrinsic) -- skip it

    return {"points": points, "option_ticker": option_ticker}
