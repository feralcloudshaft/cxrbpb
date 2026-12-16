"""
expected_move.py
-----------------
The Standard Deviation / Expected Move layer. Two independent ways to
get the same 1-sigma boundary, kept separate so you can sanity-check
one against the other on real data (they should agree closely).
"""

from dataclasses import dataclass
from engine.black_scholes import probability_itm


@dataclass
class ExpectedMove:
    move: float
    upper_bound: float
    lower_bound: float
    prob_above_upper: float   # right-tail probability, e.g. ~0.16 at 1 sigma
    prob_below_lower: float   # left-tail probability


def expected_move_iv(S: float, iv: float, days_to_expiration: float,
                      r: float = 0.0, sigma_multiple: float = 1.0) -> ExpectedMove:
    """
    Classic formula: Expected Move = S * IV * sqrt(DTE / 365).
    sigma_multiple lets you get 2-sigma bounds (95%) by passing 2.0.
    """
    T = days_to_expiration / 365.0
    move = S * iv * (T ** 0.5) * sigma_multiple
    upper = S + move
    lower = S - move

    # Cross-check the boundary against Black-Scholes' own N(d2)/N(-d2).
    # Only meaningful at 1 sigma; at 2/3 sigma this is illustrative only
    # since d2 isn't literally "the sigma-multiple boundary" in BS.
    prob_above = probability_itm(S, upper, T if T > 0 else 1e-6, r, iv, "call")
    prob_below = probability_itm(S, lower, T if T > 0 else 1e-6, r, iv, "put")

    return ExpectedMove(move=move, upper_bound=upper, lower_bound=lower,
                         prob_above_upper=prob_above, prob_below_lower=prob_below)


def expected_move_straddle(call_price: float, put_price: float, S: float) -> float:
    """
    Trader shortcut: skips solving for IV entirely.
    Expected Move ~= 0.85 * (ATM call + ATM put).
    Useful as a cross-check against expected_move_iv when you have live
    option chain prices but haven't run the IV solver yet.
    """
    return 0.85 * (call_price + put_price)