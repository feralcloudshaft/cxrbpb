# 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"""
data_connectors.py
--------------------
Stubs showing the request shape for each provider discussed. 
"""

import os
import requests  


def fetch_stock_prev_close_polygon(ticker: str) -> dict:
    """
    Previous trading day's OHLC for the underlying stock. This is a
    separate free "Stocks Basic" subscription from Options Basic -- add
    it in your Polygon/Massive dashboard if this 403s.
    Docs: https://polygon.io/docs/rest/stocks/aggregates/previous-day-bar
    """
    api_key = os.environ.get("POLYGON_API_KEY")
    if not api_key:
        raise RuntimeError("Set POLYGON_API_KEY as an environment variable")
    url = f"https://api.polygon.io/v2/aggs/ticker/{ticker}/prev"
    resp = requests.get(url, params={"apiKey": api_key}, timeout=10)
    resp.raise_for_status()
    return resp.json()


def fetch_option_contracts_polygon(ticker: str, expiration: str, contract_type: str = "call") -> dict:
    """
    Real contract tickers/strikes for a symbol+expiration -- reference
    data, included on the free Options Basic tier (unlike live snapshots).
    Docs: https://polygon.io/docs/rest/options/contracts/all-contracts
    """
    api_key = os.environ.get("POLYGON_API_KEY")
    if not api_key:
        raise RuntimeError("Set POLYGON_API_KEY as an environment variable")
    url = "https://api.polygon.io/v3/reference/options/contracts"
    params = {"underlying_ticker": ticker, "expiration_date": expiration,
              "contract_type": contract_type, "apiKey": api_key, "limit": 250}
    resp = requests.get(url, params=params, timeout=10)
    resp.raise_for_status()
    return resp.json()


def fetch_option_prev_close_polygon(option_ticker: str) -> dict:
    """
    Previous trading day's close for ONE specific contract, e.g.
    "O:AAPL260821C00230000". This EOD price is what Options Basic
    actually includes -- we solve IV from it ourselves (black_scholes.py)
    instead of relying on Polygon's pre-computed Greeks/IV, which needs
    a paid real-time tier.
    """
    api_key = os.environ.get("POLYGON_API_KEY")
    if not api_key:
        raise RuntimeError("Set POLYGON_API_KEY as an environment variable")
    url = f"https://api.polygon.io/v2/aggs/ticker/{option_ticker}/prev"
    resp = requests.get(url, params={"apiKey": api_key}, timeout=10)
    resp.raise_for_status()
    return resp.json()


def build_polygon_option_ticker(symbol: str, expiration: str, option_type: str, strike: float) -> str:
    """
    Builds Polygon's option ticker format, e.g. "O:AAPL260821C00230000".
    Needed because the free tier's range-aggregates endpoint takes a
    specific contract ticker, not a symbol + filters.
    """
    from datetime import datetime as _dt
    exp = _dt.strptime(expiration, "%Y-%m-%d").strftime("%y%m%d")
    cp = "C" if option_type == "call" else "P"
    strike_str = f"{int(round(strike * 1000)):08d}"
    return f"O:{symbol.upper()}{exp}{cp}{strike_str}"


def fetch_range_aggregates_polygon(ticker: str, start_date: str, end_date: str) -> dict:
    """
    Daily OHLC bars over a date range -- ONE call returns every day in
    the window (unlike hitting /prev repeatedly), which is what keeps
    a 90-day history pull inside the free tier's 5 calls/minute limit.
    Works for both stock tickers ("AAPL") and option tickers
    ("O:AAPL260821C00230000").
    Docs: https://polygon.io/docs/rest/stocks/aggregates/custom-bars
    """
    api_key = os.environ.get("POLYGON_API_KEY")
    if not api_key:
        raise RuntimeError("Set POLYGON_API_KEY as an environment variable")
    url = f"https://api.polygon.io/v2/aggs/ticker/{ticker}/range/1/day/{start_date}/{end_date}"
    params = {"apiKey": api_key, "adjusted": "true", "sort": "asc", "limit": 200}
    resp = requests.get(url, params=params, timeout=10)
    resp.raise_for_status()
    return resp.json()


def fetch_option_expirations_polygon(ticker: str, limit: int = 1000) -> dict:
    """
    Pulls a page of live (non-expired) contracts sorted by expiration
    date, so main.py can extract the unique expiration dates from it.
    Polygon has no dedicated "list expirations" endpoint -- this reuses
    the same reference/contracts data we already use for strike lookup,
    just sorted differently. ONE call regardless of how many expirations
    come back, which matters on the 5-calls/minute free tier.
    Docs: https://polygon.io/docs/rest/options/contracts/all-contracts
    """
    api_key = os.environ.get("POLYGON_API_KEY")
    if not api_key:
        raise RuntimeError("Set POLYGON_API_KEY as an environment variable")
    url = "https://api.polygon.io/v3/reference/options/contracts"
    params = {"underlying_ticker": ticker, "expired": "false",
              "order": "asc", "sort": "expiration_date", "limit": limit, "apiKey": api_key}
    resp = requests.get(url, params=params, timeout=10)
    resp.raise_for_status()
    return resp.json()


def fetch_option_chain_tradier(ticker: str, expiration: str, sandbox: bool = True) -> dict:
    """
    Tradier options chain (includes Greeks if greeks=true).
    Sandbox is free -- good for first-pass testing before going live.
    Docs: https://documentation.tradier.com/brokerage-api/markets/get-options-chains
    """
    api_key = os.environ.get("TRADIER_API_KEY")
    if not api_key:
        raise RuntimeError("Set TRADIER_API_KEY as an environment variable")

    base = "https://sandbox.tradier.com" if sandbox else "https://api.tradier.com"
    url = f"{base}/v1/markets/options/chains"
    headers = {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}
    params = {"symbol": ticker, "expiration": expiration, "greeks": "true"}
    resp = requests.get(url, headers=headers, params=params, timeout=10)
    resp.raise_for_status()
    return resp.json()


def fetch_stock_quote_tradier(ticker: str, sandbox: bool = True) -> dict:
    """
    Tradier stock quote (last traded price). The options chain endpoint
    above returns the ticker symbol per contract but NOT the underlying's
    live price -- that's a separate call.
    Docs: https://documentation.tradier.com/brokerage-api/markets/get-quotes
    """
    api_key = os.environ.get("TRADIER_API_KEY")
    if not api_key:
        raise RuntimeError("Set TRADIER_API_KEY as an environment variable")

    base = "https://sandbox.tradier.com" if sandbox else "https://api.tradier.com"
    url = f"{base}/v1/markets/quotes"
    headers = {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}
    params = {"symbols": ticker}
    resp = requests.get(url, headers=headers, params=params, timeout=10)
    resp.raise_for_status()
    return resp.json()


def fetch_iv_history_orats(ticker: str) -> dict:
    """
    ORATS historical IV / IV Rank / IV Percentile -- the provider that
    pre-computes most of iv_rank.py's inputs for you, plus earnings-day
    implied-vs-actual move history (the NVDA/AMD beat-rate style data).
    Docs: https://docs.orats.io/
    """
    api_key = os.environ.get("ORATS_API_KEY")
    if not api_key:
        raise RuntimeError("Set ORATS_API_KEY as an environment variable")

    url = "https://api.orats.io/datav2/hist/ivrank"
    params = {"token": api_key, "ticker": ticker}
    resp = requests.get(url, params=params, timeout=10)
    resp.raise_for_status()
    return resp.json()


def fetch_fundamentals_fmp(ticker: str) -> dict:
    """
    Financial Modeling Prep -- earnings history, revenue/margin trends.
    This is the "Step 5 edge" data source: the fundamental basis for
    believing your probability estimate should differ from the
    market's implied one.
    Docs: https://site.financialmodelingprep.com/developer/docs
    """
    api_key = os.environ.get("FMP_API_KEY")
    if not api_key:
        raise RuntimeError("Set FMP_API_KEY as an environment variable")

    url = f"https://financialmodelingprep.com/api/v3/earnings-surprises/{ticker}"
    params = {"apikey": api_key}
    resp = requests.get(url, params=params, timeout=10)
    resp.raise_for_status()
    return resp.json()
