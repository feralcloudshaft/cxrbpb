# 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
"""
tests/test_probability.py
----------------------------
probability_itm() is N(d2) for a call / N(-d2) for a put -- the same
number the Expected Move / Standard Deviation method arrives at
independently. These tests check the identities that must hold no
matter what inputs go in, plus the exact reference value from the
$100/$108.60 example.
"""
import pytest
from engine.black_scholes import probability_itm

CASES = [
    (100, 108.60, 30 / 365, 0.0, 0.30),
    (50, 45, 90 / 365, 0.02, 0.45),
    (250, 250, 7 / 365, 0.05, 0.60),
]


def test_reference_probability():
    """The exact ~15.81% from the example this project started with."""
    p = probability_itm(100, 108.60, 30 / 365, 0.0, 0.30, "call")
    assert p == pytest.approx(0.1581, abs=1e-4)


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_probability_bounds(S, K, T, r, sigma):
    assert 0.0 <= probability_itm(S, K, T, r, sigma, "call") <= 1.0
    assert 0.0 <= probability_itm(S, K, T, r, sigma, "put") <= 1.0


@pytest.mark.parametrize("S,K,T,r,sigma", CASES)
def test_call_and_put_probabilities_sum_to_one(S, K, T, r, sigma):
    """A contract finishes ITM as a call XOR as a put -- never both, never neither."""
    call_p = probability_itm(S, K, T, r, sigma, "call")
    put_p = probability_itm(S, K, T, r, sigma, "put")
    assert call_p + put_p == pytest.approx(1.0, abs=1e-10)


def test_probability_decreases_as_strike_rises():
    """A higher bar to clear should never become MORE likely, all else held fixed."""
    S, T, r, sigma = 100, 30 / 365, 0.0, 0.30
    probs = [probability_itm(S, K, T, r, sigma, "call") for K in [90, 100, 110, 120, 130]]
    assert probs == sorted(probs, reverse=True)


def test_deep_itm_call_probability_near_one():
    assert probability_itm(100, 10, 7 / 365, 0.0, 0.20, "call") > 0.999


def test_deep_otm_call_probability_near_zero():
    assert probability_itm(100, 500, 7 / 365, 0.0, 0.20, "call") < 0.001