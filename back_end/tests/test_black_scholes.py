# free signals: https://194-242-56-10.sslip.io/m/gh
"""
tests/test_black_scholes.py
-----------------------------
Core pricing correctness: a known reference value (the $100/$108.60
example this whole project was validated against), put-call parity,
and the theoretical bounds every option price must respect no matter
what inputs go in.
"""
import math
import pytest
from engine.black_scholes import bs_price


def test_reference_call_price():
    """The exact number from the conversation this engine was built around."""
    price = bs_price(100, 108.60, 30 / 365, 0.0, 0.30, "call")
    assert price == pytest.approx(0.8061, abs=1e-4)


@pytest.mark.parametrize("S,K,T,r,sigma", [
    (100, 108.60, 30 / 365, 0.0, 0.30),
    (50, 45, 90 / 365, 0.02, 0.45),
    (250, 250, 7 / 365, 0.05, 0.60),
    (30, 60, 365 / 365, 0.0, 0.80),
])
def test_put_call_parity(S, K, T, r, sigma):
    """C - P = S - K*exp(-rT) must hold exactly, for any valid inputs."""
    call = bs_price(S, K, T, r, sigma, "call")
    put = bs_price(S, K, T, r, sigma, "put")
    assert call - put == pytest.approx(S - K * math.exp(-r * T), abs=1e-8)


@pytest.mark.parametrize("S,K,T,r,sigma", [
    (100, 90, 0.5, 0.03, 0.25),
    (50, 55, 0.1, 0.0, 0.6),
    (200, 150, 1.0, 0.05, 0.4),
])
def test_call_price_bounds(S, K, T, r, sigma):
    """A call can never cost more than the stock, or less than its intrinsic value."""
    price = bs_price(S, K, T, r, sigma, "call")
    intrinsic = max(S - K * math.exp(-r * T), 0)
    assert intrinsic - 1e-8 <= price <= S + 1e-8


@pytest.mark.parametrize("S,K,T,r,sigma", [
    (100, 90, 0.5, 0.03, 0.25),
    (50, 55, 0.1, 0.0, 0.6),
    (200, 150, 1.0, 0.05, 0.4),
])
def test_put_price_bounds(S, K, T, r, sigma):
    price = bs_price(S, K, T, r, sigma, "put")
    intrinsic = max(K * math.exp(-r * T) - S, 0)
    assert intrinsic - 1e-8 <= price <= K + 1e-8


def test_price_increases_with_volatility():
    """More uncertainty should never make an option cheaper (vega > 0, everywhere)."""
    S, K, T, r = 100, 100, 30 / 365, 0.0
    low_vol_price = bs_price(S, K, T, r, 0.10, "call")
    high_vol_price = bs_price(S, K, T, r, 0.60, "call")
    assert high_vol_price > low_vol_price


def test_deep_itm_call_approaches_intrinsic():
    """Deep ITM with little time left: extrinsic value shrinks toward zero."""
    price = bs_price(100, 10, 7 / 365, 0.0, 0.20, "call")
    assert price == pytest.approx(90, abs=0.05)


def test_deep_otm_call_approaches_zero():
    price = bs_price(100, 500, 7 / 365, 0.0, 0.20, "call")
    assert price < 0.01