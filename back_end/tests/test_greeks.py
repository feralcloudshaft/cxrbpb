# 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"""
tests/test_greeks.py
----------------------
Greeks have theoretical identities that must hold regardless of the
specific inputs -- these catch sign errors and formula bugs that a
single reference-value test would miss. The finite-difference tests
are the most valuable ones here: they cross-check the closed-form
Greek formulas against a numerical bump of bs_price() itself, so a
bug has to fool two independent code paths to slip through.
"""
import pytest
from engine.black_scholes import bs_price, bs_greeks

CASES = [
    (100, 108.60, 30 / 365, 0.0, 0.30),
    (50, 45, 90 / 365, 0.02, 0.45),
    (250, 250, 7 / 365, 0.05, 0.60),
    (30, 60, 200 / 365, 0.0, 0.80),
]


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_call_delta_bounds(S, K, T, r, sigma):
    assert 0.0 <= bs_greeks(S, K, T, r, sigma, "call").delta <= 1.0


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_put_delta_bounds(S, K, T, r, sigma):
    assert -1.0 <= bs_greeks(S, K, T, r, sigma, "put").delta <= 0.0


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_delta_parity_identity(S, K, T, r, sigma):
    """From put-call parity: delta_call - delta_put == 1, exactly, always."""
    call_delta = bs_greeks(S, K, T, r, sigma, "call").delta
    put_delta = bs_greeks(S, K, T, r, sigma, "put").delta
    assert call_delta - put_delta == pytest.approx(1.0, abs=1e-8)


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_gamma_positive_and_type_independent(S, K, T, r, sigma):
    call_gamma = bs_greeks(S, K, T, r, sigma, "call").gamma
    put_gamma = bs_greeks(S, K, T, r, sigma, "put").gamma
    assert call_gamma > 0
    assert call_gamma == pytest.approx(put_gamma, abs=1e-10)


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_vega_positive_and_type_independent(S, K, T, r, sigma):
    call_vega = bs_greeks(S, K, T, r, sigma, "call").vega
    put_vega = bs_greeks(S, K, T, r, sigma, "put").vega
    assert call_vega > 0
    assert call_vega == pytest.approx(put_vega, abs=1e-10)


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_delta_matches_finite_difference(S, K, T, r, sigma):
    """delta ~= (price(S+h) - price(S-h)) / (2h) -- must match the closed form."""
    h = 0.01
    numerical = (bs_price(S + h, K, T, r, sigma, "call") - bs_price(S - h, K, T, r, sigma, "call")) / (2 * h)
    analytical = bs_greeks(S, K, T, r, sigma, "call").delta
    assert numerical == pytest.approx(analytical, abs=1e-3)


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_vega_matches_finite_difference(S, K, T, r, sigma):
    """Same idea, bumping sigma instead of S. Our vega is scaled per 1 vol point (/100)."""
    h = 0.0001
    numerical = (bs_price(S, K, T, r, sigma + h, "call") - bs_price(S, K, T, r, sigma - h, "call")) / (2 * h)
    analytical = bs_greeks(S, K, T, r, sigma, "call").vega * 100
    assert numerical == pytest.approx(analytical, rel=1e-2)