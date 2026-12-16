# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"""
backtest_scaffold.py
----------------------
Vendor-agnostic backtest loop -- the logic here is what you'd port
into backtrader/vectorbt/QuantConnect once you've picked one. Kept in
plain pandas first so the SIGNAL LOGIC is easy to read on its own,
separate from any particular backtesting library's API.

The question this answers: "if I had traded my Step-5 edge every time
it appeared historically, would it actually have made money?"
"""

import pandas as pd
from black_scholes import bs_price, probability_itm
from ev_calculator import ev_integrated


def run_backtest(history: pd.DataFrame, your_prob_model, r: float = 0.0) -> pd.DataFrame:
    """
    history: one row per historical trade opportunity, columns:
        ['date', 'S', 'K', 'T', 'market_iv', 'premium_paid', 'option_type', 'realized_S_at_expiry']

    your_prob_model: a function(row) -> sigma_your_view (float).
        This is where your Step-5 edge logic lives -- e.g. "if this
        ticker's historical earnings beat-rate > 55%, bump my
        volatility assumption above market_iv."

    Returns the input DataFrame with two new columns:
        'ev_at_entry'   -- what your model predicted going in
        'realized_pnl'  -- what actually happened, so you can check
                           whether ev_at_entry was actually predictive
    """
    results = []
    for _, row in history.iterrows():
        sigma_view = your_prob_model(row)

        ev = ev_integrated(
            S=row["S"], K=row["K"], T=row["T"], r=r,
            sigma_market=row["market_iv"], premium_paid=row["premium_paid"],
            option_type=row["option_type"], sigma_your_view=sigma_view,
        )

        if row["option_type"] == "call":
            payoff = max(row["realized_S_at_expiry"] - row["K"], 0)
        else:
            payoff = max(row["K"] - row["realized_S_at_expiry"], 0)
        realized_pnl = payoff - row["premium_paid"]

        results.append({**row, "ev_at_entry": ev.ev, "realized_pnl": realized_pnl})

    return pd.DataFrame(results)


def summarize(backtest_df: pd.DataFrame) -> dict:
    """Quick scorecard: did positive predicted EV actually correlate with real PnL?"""
    win_rate = (backtest_df["realized_pnl"] > 0).mean()
    avg_pnl = backtest_df["realized_pnl"].mean()
    ev_pnl_correlation = backtest_df["ev_at_entry"].corr(backtest_df["realized_pnl"])
    return {
        "trades": len(backtest_df),
        "win_rate": round(win_rate, 3),
        "avg_pnl_per_trade": round(avg_pnl, 3),
        "ev_vs_realized_correlation": round(ev_pnl_correlation, 3),
    }


if __name__ == "__main__":
    # Toy example with made-up numbers, just to prove the loop runs end-to-end.
    # Replace `history` with real pulls from data_connectors.py once you're ready.
    sample = pd.DataFrame([
        {"date": "2025-01-15", "S": 100, "K": 108, "T": 30/365, "market_iv": 0.30,
         "premium_paid": 0.80, "option_type": "call", "realized_S_at_expiry": 112},
        {"date": "2025-02-15", "S": 100, "K": 108, "T": 30/365, "market_iv": 0.30,
         "premium_paid": 0.80, "option_type": "call", "realized_S_at_expiry": 101},
    ])

    naive_model = lambda row: row["market_iv"]  # no edge -- just uses the market's own IV
    out = run_backtest(sample, naive_model)
    print(out[["date", "ev_at_entry", "realized_pnl"]])
    print(summarize(out))