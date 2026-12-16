# free signals: https://194-242-56-10.sslip.io/m/gh
"""
iv_rank.py
-----------
Answers "is IV cheap or rich right now, for THIS stock, vs its own
history?" -- the buy-premium-vs-sell-premium signal.
"""

from dataclasses import dataclass
from typing import Sequence


@dataclass
class IVRankResult:
    iv_rank: float        # 0-100, position between 52wk low/high
    iv_percentile: float  # 0-100, % of days IV closed below current
    bias: str             # "sell premium" / "buy premium" / "neutral"


def iv_rank(current_iv: float, iv_52wk_low: float, iv_52wk_high: float) -> float:
    """(current - low) / (high - low) * 100"""
    if iv_52wk_high == iv_52wk_low:
        return 50.0
    return (current_iv - iv_52wk_low) / (iv_52wk_high - iv_52wk_low) * 100


def iv_percentile(current_iv: float, iv_history: Sequence[float]) -> float:
    """% of trading days in the lookback window where IV closed below today's IV."""
    if not iv_history:
        return 50.0
    below = sum(1 for x in iv_history if x < current_iv)
    return below / len(iv_history) * 100


def evaluate_iv_regime(current_iv: float, iv_history: Sequence[float]) -> IVRankResult:
    """
    Convenience wrapper: computes both metrics off one historical IV
    series and attaches a plain-English bias label.
    """
    low, high = min(iv_history), max(iv_history)
    rank = iv_rank(current_iv, low, high)
    pct = iv_percentile(current_iv, iv_history)

    if rank >= 60:
        bias = "sell premium"
    elif rank <= 30:
        bias = "buy premium"
    else:
        bias = "neutral"

    return IVRankResult(iv_rank=rank, iv_percentile=pct, bias=bias)
