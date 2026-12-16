# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"""
black_scholes.py
-----------------
Core pricing engine. Everything downstream (Expected Move, EV, IV Rank)
is built on top of these four functions.

Design note: this module has ZERO network dependencies. It's pure math,
so it's trivially unit-testable and safe to import into a live trading
process without worrying about rate limits or API keys.
"""

import math
from dataclasses import dataclass


def norm_cdf(x: float) -> float:
    """Standard normal CDF, N(x). Used for N(d1), N(d2)."""
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def norm_pdf(x: float) -> float:
    """Standard normal PDF, phi(x). Used for gamma/vega."""
    return math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)


@dataclass
class Greeks:
    delta: float
    gamma: float
    theta: float  # per calendar day
    vega: float   # per 1.00 (100 percentage points) change in IV
    rho: float


def _d1_d2(S: float, K: float, T: float, r: float, sigma: float):
    if T <= 0 or sigma <= 0:
        raise ValueError("T and sigma must be > 0")
    d1 = (math.log(S / K) + (r + 0.5 * sigma ** 2) * T) / (sigma * math.sqrt(T))
    d2 = d1 - sigma * math.sqrt(T)
    return d1, d2


def bs_price(S: float, K: float, T: float, r: float, sigma: float,
             option_type: str = "call") -> float:
    """
    Black-Scholes fair value.

    S: spot price, K: strike, T: years to expiration,
    r: risk-free rate (decimal), sigma: IV (decimal).
    """
    d1, d2 = _d1_d2(S, K, T, r, sigma)
    if option_type == "call":
        return S * norm_cdf(d1) - K * math.exp(-r * T) * norm_cdf(d2)
    elif option_type == "put":
        return K * math.exp(-r * T) * norm_cdf(-d2) - S * norm_cdf(-d1)
    raise ValueError("option_type must be 'call' or 'put'")


def bs_greeks(S: float, K: float, T: float, r: float, sigma: float,
              option_type: str = "call") -> Greeks:
    """Full Greek set for a single option leg."""
    d1, d2 = _d1_d2(S, K, T, r, sigma)
    pdf_d1 = norm_pdf(d1)

    gamma = pdf_d1 / (S * sigma * math.sqrt(T))
    vega = S * pdf_d1 * math.sqrt(T) / 100  # per 1 vol point (not 1.00)

    if option_type == "call":
        delta = norm_cdf(d1)
        theta = (-(S * pdf_d1 * sigma) / (2 * math.sqrt(T))
                  - r * K * math.exp(-r * T) * norm_cdf(d2)) / 365
        rho = K * T * math.exp(-r * T) * norm_cdf(d2) / 100
    else:
        delta = norm_cdf(d1) - 1
        theta = (-(S * pdf_d1 * sigma) / (2 * math.sqrt(T))
                  + r * K * math.exp(-r * T) * norm_cdf(-d2)) / 365
        rho = -K * T * math.exp(-r * T) * norm_cdf(-d2) / 100

    return Greeks(delta=delta, gamma=gamma, theta=theta, vega=vega, rho=rho)


def probability_itm(S: float, K: float, T: float, r: float, sigma: float,
                     option_type: str = "call") -> float:
    """
    Risk-neutral probability of finishing in-the-money at expiration.
    This is N(d2) for a call, N(-d2) for a put -- the same number the
    Standard Deviation / Expected Move method arrives at independently.
    """
    _, d2 = _d1_d2(S, K, T, r, sigma)
    return norm_cdf(d2) if option_type == "call" else norm_cdf(-d2)


def implied_volatility(market_price: float, S: float, K: float, T: float,
                        r: float, option_type: str = "call",
                        initial_guess: float = 0.30, tol: float = 1e-6,
                        max_iterations: int = 100) -> float:
    """
    Solve for IV given an observed market price, via Newton-Raphson
    (falls back to bisection if Newton-Raphson fails to converge --
    this happens for deep ITM/OTM options where vega is near zero).
    """
    sigma = initial_guess
    for _ in range(max_iterations):
        price = bs_price(S, K, T, r, sigma, option_type)
        vega = bs_greeks(S, K, T, r, sigma, option_type).vega * 100  # back to per-1.00
        diff = market_price - price
        if abs(diff) < tol:
            return sigma
        if vega < 1e-8:
            break
        sigma += diff / vega
        if sigma <= 0:
            sigma = 1e-4

    # Bisection fallback -- slower but guaranteed to converge if a root exists
    lo, hi = 1e-4, 5.0
    for _ in range(200):
        mid = (lo + hi) / 2
        price = bs_price(S, K, T, r, mid, option_type)
        if abs(price - market_price) < tol:
            return mid
        if price > market_price:
            hi = mid
        else:
            lo = mid
    return mid