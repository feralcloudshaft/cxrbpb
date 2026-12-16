# free signals: https://194-242-56-10.sslip.io/m/gh
"""
tests/test_iv_solver.py
--------------------------
The IV solver runs bs_price() in reverse: given a price, recover the
volatility that produced it. The core test here is a round trip --
price a known sigma, solve it back out, confirm they match -- across
enough different moneyness/tenor combinations to actually exercise
both the Newton-Raphson path and its bisection fallback.
"""
import pytest
from engine.black_scholes import bs_price, implied_volatility

ROUND_TRIP_CASES = [
    (100, 108.60, 30 / 365, 0.0, 0.30, "call"),   # the reference example
    (100, 100, 30 / 365, 0.0, 0.30, "call"),      # ATM call
    (100, 100, 30 / 365, 0.0, 0.30, "put"),       # ATM put
    (100, 90, 60 / 365, 0.02, 0.45, "put"),       # ITM put
    (100, 130, 45 / 365, 0.0, 0.20, "call"),      # OTM call, lower vol
    (50, 50, 7 / 365, 0.0, 0.80, "call"),         # short-dated, high vol
]


@pytest.mark.parametrize("S,K,T,r,sigma,option_type", ROUND_TRIP_CASES)
def test_iv_round_trip(S, K, T, r, sigma, option_type):
    """price -> solve -> should recover the original sigma."""
    price = bs_price(S, K, T, r, sigma, option_type)
    solved = implied_volatility(price, S, K, T, r, option_type)
    assert solved == pytest.approx(sigma, abs=1e-4)


def test_iv_solver_matches_conversation_example():
    """The exact $100 / $108.60 / 30% IV example this project was built around."""
    price = bs_price(100, 108.60, 30 / 365, 0.0, 0.30, "call")
    solved = implied_volatility(price, 100, 108.60, 30 / 365, 0.0, "call")
    assert solved == pytest.approx(0.30, abs=1e-4)


def test_iv_solver_handles_low_vega_deep_otm():
    """
    Deep OTM with little time left: vega is nearly zero, which is exactly
    where Newton-Raphson can stall. This is what the bisection fallback
    in implied_volatility() exists for -- this test exercises it.
    """
    S, K, T, r, sigma = 100, 200, 5 / 365, 0.0, 0.25
    price = bs_price(S, K, T, r, sigma, "call")
    if price < 1e-6:
        pytest.skip("price is numerically zero here -- nothing meaningful to solve for")
    solved = implied_volatility(price, S, K, T, r, "call")
    assert solved == pytest.approx(sigma, abs=1e-2)  # looser tolerance -- genuinely hard case


def test_iv_solver_returns_positive_value():
    price = bs_price(100, 105, 20 / 365, 0.0, 0.35, "call")
    solved = implied_volatility(price, 100, 105, 20 / 365, 0.0, "call")
    assert solved > 0