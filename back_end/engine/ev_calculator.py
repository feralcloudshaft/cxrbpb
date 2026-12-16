# free signals: https://194-242-56-10.sslip.io/m/gh
"""
ev_calculator.py
-----------------
 EV is only non-zero if YOUR probability
estimate differs from the market's own implied probability. Two
versions are given -- a simple two-point illustration, and a fully-integrated version that proves
EV converges to ~0 when you feed the market's own numbers back in.
"""

import math
from dataclasses import dataclass
from scipy import integrate  
from black_scholes import norm_pdf


@dataclass
class EVResult:
    ev: float
    edge_vs_market: float  # your probability minus the market's implied probability


def ev_two_point(prob_profit: float, gain_if_profit: float,
                  prob_loss: float, premium_paid: float) -> float:
    """
    Simplified teaching version -- matches the two-row table walkthrough.
    Real payoffs aren't binary, so treat this as illustrative, not a
    replacement for ev_integrated below.
    """
    return (prob_profit * gain_if_profit) - (prob_loss * premium_paid)


def ev_integrated(S: float, K: float, T: float, r: float, sigma_market: float,
                   premium_paid: float, option_type: str = "call",
                   sigma_your_view: float = None) -> EVResult:
    """
    Integrates the option's payoff across every possible terminal stock
    price under a lognormal distribution, weighted by YOUR probability
    view . If sigma_your_view is left as None, it
    defaults to the market's own sigma -- and EV should land at ~0,
    which is the "no edge" proof from Part 2 of the walkthrough.

    This is deliberately more rigorous than ev_two_point: real option
    payoffs are continuous, not a single "hit or miss" outcome.
    """
    sigma = sigma_your_view if sigma_your_view is not None else sigma_market
    mu = math.log(S) + (r - 0.5 * sigma ** 2) * T
    sd = sigma * math.sqrt(T)

    def payoff(ST):
        return max(ST - K, 0) if option_type == "call" else max(K - ST, 0)

    def integrand(z):
        # z is a standard-normal draw; ST = exp(mu + sd*z) is lognormal
        ST = math.exp(mu + sd * z)
        return payoff(ST) * norm_pdf(z)

    expected_payoff, _ = integrate.quad(integrand, -8, 8)
    discounted_payoff = expected_payoff * math.exp(-r * T)
    ev = discounted_payoff - premium_paid

    edge = 0.0 if sigma_your_view is None else (sigma_your_view - sigma_market)
    return EVResult(ev=ev, edge_vs_market=edge)
