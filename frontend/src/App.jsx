import React, { useState, useMemo } from "react";
import {
  AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, ReferenceArea, ResponsiveContainer,
} from "recharts";
import {
  Activity, Calculator, Target, Percent, Database, Info,
  TrendingUp, TrendingDown, CheckCircle2, CircleDashed,
} from "lucide-react";

/* =========================================================================
   THEME — a quant-terminal identity: cool near-black base, hairline grid
   lines, monospace for every number, teal/coral duotone for call/put.
   ========================================================================= */
const C = {
  bg: "#0A0C10",
  panel: "#12151B",
  panelRaised: "#181C24",
  line: "#232833",
  lineFaint: "#1A1E27",
  textPrimary: "#EBEDF1",
  textSecondary: "#7C8494",
  textMuted: "#4B5263",
  call: "#2DD4A7",
  callDim: "rgba(45,212,167,0.14)",
  put: "#FF6E5E",
  putDim: "rgba(255,110,94,0.14)",
  signal: "#F2B84B",
  signalDim: "rgba(242,184,75,0.14)",
};
const FONT_DISPLAY = "'Space Grotesk', 'Inter', ui-sans-serif, system-ui, sans-serif";
const FONT_BODY = "'Inter', ui-sans-serif, system-ui, sans-serif";
const FONT_MONO = "'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace";

/* =========================================================================
   MATH ENGINE — mirrors black_scholes.py / expected_move.py / ev_calculator.py
   / iv_rank.py exactly, so the dashboard and the Python package agree.
   ========================================================================= */
function erf(x) {
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741,
        a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const t = 1 / (1 + p * x);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return sign * y;
}
const normCdf = (x) => 0.5 * (1 + erf(x / Math.sqrt(2)));
const normPdf = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

function d1d2(S, K, T, r, sigma) {
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  return [d1, d1 - sigma * Math.sqrt(T)];
}
function bsPrice(S, K, T, r, sigma, type) {
  const [d1, d2] = d1d2(S, K, T, r, sigma);
  return type === "call"
    ? S * normCdf(d1) - K * Math.exp(-r * T) * normCdf(d2)
    : K * Math.exp(-r * T) * normCdf(-d2) - S * normCdf(-d1);
}
function bsGreeks(S, K, T, r, sigma, type) {
  const [d1, d2] = d1d2(S, K, T, r, sigma);
  const pdfD1 = normPdf(d1);
  const gamma = pdfD1 / (S * sigma * Math.sqrt(T));
  const vega = (S * pdfD1 * Math.sqrt(T)) / 100;
  if (type === "call") {
    return {
      delta: normCdf(d1), gamma, vega,
      theta: (-(S * pdfD1 * sigma) / (2 * Math.sqrt(T)) - r * K * Math.exp(-r * T) * normCdf(d2)) / 365,
      rho: (K * T * Math.exp(-r * T) * normCdf(d2)) / 100,
    };
  }
  return {
    delta: normCdf(d1) - 1, gamma, vega,
    theta: (-(S * pdfD1 * sigma) / (2 * Math.sqrt(T)) + r * K * Math.exp(-r * T) * normCdf(-d2)) / 365,
    rho: (-K * T * Math.exp(-r * T) * normCdf(-d2)) / 100,
  };
}
function probabilityItm(S, K, T, r, sigma, type) {
  const [, d2] = d1d2(S, K, T, r, sigma);
  return type === "call" ? normCdf(d2) : normCdf(-d2);
}
function impliedVol(marketPrice, S, K, T, r, type) {
  let sigma = 0.3;
  for (let i = 0; i < 100; i++) {
    const price = bsPrice(S, K, T, r, sigma, type);
    const vega = bsGreeks(S, K, T, r, sigma, type).vega * 100;
    const diff = marketPrice - price;
    if (Math.abs(diff) < 1e-6) return sigma;
    if (vega < 1e-8) break;
    sigma += diff / vega;
    if (sigma <= 0) sigma = 1e-4;
  }
  let lo = 1e-4, hi = 5.0, mid = sigma;
  for (let i = 0; i < 200; i++) {
    mid = (lo + hi) / 2;
    const price = bsPrice(S, K, T, r, mid, type);
    if (Math.abs(price - marketPrice) < 1e-6) return mid;
    if (price > marketPrice) hi = mid; else lo = mid;
  }
  return mid;
}
function expectedMove(S, iv, dte) {
  const T = Math.max(dte, 1) / 365;
  const move = S * iv * Math.sqrt(T);
  return { move, upper: S + move, lower: S - move };
}
// Proven equivalent to full numerical integration (see ev_calculator.py check):
// EV under "your" volatility view is just Black-Scholes re-priced at that sigma.
function evFromView(S, K, T, r, premiumPaid, sigmaView, type) {
  return bsPrice(S, K, T, r, sigmaView, type) - premiumPaid;
}
function ivRankCalc(current, low, high) {
  return high === low ? 50 : ((current - low) / (high - low)) * 100;
}
function ivPercentileCalc(current, history) {
  if (!history.length) return 50;
  return (history.filter((x) => x < current).length / history.length) * 100;
}
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function buildSampleIvHistory(low, high) {
  const rand = mulberry32(42);
  const pts = [];
  let level = low + (high - low) * 0.5;
  for (let i = 0; i < 180; i++) {
    level += (rand() - 0.5) * (high - low) * 0.12;
    level = Math.max(low, Math.min(high, level));
    pts.push({ day: i, iv: level * 100 });
  }
  return pts;
}
const fmt$ = (n) => `$${n.toFixed(2)}`;
const fmtPct = (n, d = 1) => `${(n * 100).toFixed(d)}%`;

/* =========================================================================
   UI PRIMITIVES
   ========================================================================= */
function Card({ children, style }) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 10, padding: 18, ...style }}>
      {children}
    </div>
  );
}
function Label({ children, style }) {
  return (
    <div style={{ fontSize: 11, letterSpacing: "0.07em", textTransform: "uppercase",
      color: C.textSecondary, fontFamily: FONT_BODY, marginBottom: 6, ...style }}>
      {children}
    </div>
  );
}
function Stat({ label, value, sub, accent, size = 24 }) {
  return (
    <div>
      <Label>{label}</Label>
      <div style={{ fontFamily: FONT_MONO, fontSize: size, fontWeight: 600, color: accent || C.textPrimary, lineHeight: 1.1 }}>
        {value}
      </div>
      {sub && <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: C.textSecondary, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}
function NumField({ label, value, onChange, step = 0.1, suffix, min }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 110 }}>
      <Label>{label}</Label>
      <div style={{ display: "flex", alignItems: "center", background: C.panelRaised,
        border: `1px solid ${C.line}`, borderRadius: 8, padding: "7px 10px" }}>
        <input
          type="number" value={value} step={step} min={min}
          onChange={(e) => onChange(e.target.value === "" ? 0 : parseFloat(e.target.value))}
          className="omd-input"
          style={{ background: "transparent", border: "none", outline: "none", color: C.textPrimary,
            fontFamily: FONT_MONO, fontSize: 14, width: "100%" }}
        />
        {suffix && <span style={{ color: C.textMuted, fontFamily: FONT_MONO, fontSize: 12 }}>{suffix}</span>}
      </div>
    </div>
  );
}
function SectionTitle({ children, icon: Icon }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
      {Icon && <Icon size={16} color={C.textSecondary} />}
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 15, fontWeight: 600, color: C.textPrimary }}>{children}</div>
    </div>
  );
}

/* Custom semicircle gauge for IV Rank (no native recharts gauge) */
function IvGauge({ value }) {
  const cx = 110, cy = 110, R = 90;
  const angleFor = (v) => 180 - (v / 100) * 180;
  const pt = (v, rad = R) => {
    const a = (angleFor(v) * Math.PI) / 180;
    return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)];
  };
  const arcPath = (v0, v1, rad = R) => {
    const [x0, y0] = pt(v0, rad);
    const [x1, y1] = pt(v1, rad);
    return `M ${x0} ${y0} A ${rad} ${rad} 0 0 1 ${x1} ${y1}`;
  };
  const [nx, ny] = pt(value, R - 18);
  const zoneColor = value <= 30 ? C.call : value >= 60 ? C.put : C.signal;
  const zoneLabel = value <= 30 ? "buy premium" : value >= 60 ? "sell premium" : "neutral";

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <svg viewBox="0 0 220 130" width="100%" style={{ maxWidth: 260 }}>
        <path d={arcPath(0, 30)} stroke={C.call} strokeWidth="14" fill="none" strokeLinecap="round" />
        <path d={arcPath(30, 60)} stroke={C.signal} strokeWidth="14" fill="none" />
        <path d={arcPath(60, 100)} stroke={C.put} strokeWidth="14" fill="none" strokeLinecap="round" />
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={C.textPrimary} strokeWidth="3" strokeLinecap="round" />
        <circle cx={cx} cy={cy} r="6" fill={C.textPrimary} />
      </svg>
      <div style={{ fontFamily: FONT_MONO, fontSize: 30, fontWeight: 700, color: zoneColor, marginTop: -14 }}>
        {value.toFixed(0)}
      </div>
      <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: C.textSecondary, textTransform: "uppercase",
        letterSpacing: "0.06em" }}>
        IV Rank &middot; {zoneLabel}
      </div>
    </div>
  );
}

const TABS = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "pricing", label: "Pricing & Greeks", icon: Calculator },
  { id: "ev", label: "Expected Value", icon: Target },
  { id: "ivregime", label: "IV Regime", icon: Percent },
  { id: "data", label: "Data Sources", icon: Database },
];

/* =========================================================================
   MAIN COMPONENT
   ========================================================================= */
export default function OptionsModelDashboard() {
  const [tab, setTab] = useState("overview");
  const [S, setS] = useState(100);
  const [K, setK] = useState(108.6);
  const [dte, setDte] = useState(30);
  const [ivPct, setIvPct] = useState(30);
  const [rPct, setRPct] = useState(0);
  const [optionType, setOptionType] = useState("call");
  const [useModelPrice, setUseModelPrice] = useState(true);
  const [customPremium, setCustomPremium] = useState(0.81);
  const [yourIvPct, setYourIvPct] = useState(30);
  const [ivLow, setIvLow] = useState(18);
  const [ivHigh, setIvHigh] = useState(58);
  const [testMarketPrice, setTestMarketPrice] = useState(0.81);
  const [symbol, setSymbol] = useState("AAPL");
  const [expiration, setExpiration] = useState("");
  const [liveStatus, setLiveStatus] = useState({ state: "idle", message: "" });
  const [cooldown, setCooldown] = useState(0);
  const [realIvHistory, setRealIvHistory] = useState(null);
  const [ivHistoryStatus, setIvHistoryStatus] = useState({ state: "idle", message: "" });
  const [expirationOptions, setExpirationOptions] = useState([]);
  const [expirationsStatus, setExpirationsStatus] = useState({ state: "idle", message: "" });

  async function loadExpirations() {
    if (cooldown > 0) return;
    setExpirationsStatus({ state: "loading", message: "" });
    try {
      const url = `http://localhost:8000/api/expirations?symbol=${encodeURIComponent(symbol)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Backend returned ${res.status}`);
      setExpirationOptions(data.expirations);
      if (data.expirations.length > 0) setExpiration(data.expirations[0]);
      setExpirationsStatus({ state: "success", message: `${data.expirations.length} real dates loaded` });
      setCooldown(15); // this used 1 of the free plan's 5-calls/minute allowance
    } catch (err) {
      setExpirationsStatus({ state: "error", message: err.message });
      setCooldown(15);
    }
  }

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  React.useEffect(() => {
    setExpirationOptions([]);
    setExpirationsStatus({ state: "idle", message: "" });
  }, [symbol]);

  async function pullLiveData() {
    if (!expiration) {
      setLiveStatus({ state: "error", message: "Pick an expiration date first" });
      return;
    }
    if (cooldown > 0) return;
    setLiveStatus({ state: "loading", message: "" });
    try {
      const url = `http://localhost:8000/api/live-quote?symbol=${encodeURIComponent(symbol)}&expiration=${expiration}&option_type=${optionType}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Backend returned ${res.status}`);
      setS(data.S);
      setK(data.K);
      setDte(data.dte);
      setIvPct(Math.round(data.iv * 1000) / 10);
      if (data.market_price != null) {
        setUseModelPrice(false);
        setCustomPremium(data.market_price);
      }
      setLiveStatus({ state: "success", message: `Loaded ${symbol} ${data.K} ${optionType}, exp ${expiration} \u2014 previous close (free tier is EOD, not live)` });
      setCooldown(40); // this pull used 3 of the free plan's 5-calls/minute allowance -- leaves headroom, doesn't max it out
    } catch (err) {
      setLiveStatus({ state: "error", message: err.message });
      setCooldown(25);
    }
  }

  async function loadIvHistory() {
    if (!expiration) {
      setIvHistoryStatus({ state: "error", message: "Pick an expiration date first" });
      return;
    }
    if (cooldown > 0) return;
    setIvHistoryStatus({ state: "loading", message: "" });
    try {
      const url = `http://localhost:8000/api/iv-history?symbol=${encodeURIComponent(symbol)}&expiration=${expiration}&strike=${K}&option_type=${optionType}&lookback_days=90`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Backend returned ${res.status}`);
      if (!data.points || data.points.length === 0) throw new Error("No history returned for that contract");
      setRealIvHistory(data.points.map((p, i) => ({ day: i, iv: p.iv * 100, date: p.date })));
      setIvHistoryStatus({ state: "success", message: `${data.points.length} real trading days loaded for ${data.option_ticker}` });
      setCooldown(30); // this pull used 2 of the free plan's 5-calls/minute allowance
    } catch (err) {
      setIvHistoryStatus({ state: "error", message: err.message });
      setCooldown(20);
    }
  }

  const safeS = Math.max(S, 0.01);
  const safeK = Math.max(K, 0.01);
  const T = Math.max(dte, 1) / 365;
  const iv = Math.max(ivPct, 1) / 100;
  const r = rPct / 100;

  const modelPrice = useMemo(() => bsPrice(safeS, safeK, T, r, iv, optionType), [safeS, safeK, T, r, iv, optionType]);
  const premiumPaid = useModelPrice ? modelPrice : customPremium;
  const greeks = useMemo(() => bsGreeks(safeS, safeK, T, r, iv, optionType), [safeS, safeK, T, r, iv, optionType]);
  const probItm = useMemo(() => probabilityItm(safeS, safeK, T, r, iv, optionType), [safeS, safeK, T, r, iv, optionType]);
  const move = useMemo(() => expectedMove(safeS, iv, dte), [safeS, iv, dte]);
  const solvedIv = useMemo(() => impliedVol(Math.max(testMarketPrice, 0.001), safeS, safeK, T, r, optionType),
    [testMarketPrice, safeS, safeK, T, r, optionType]);

  const yourIv = Math.max(yourIvPct, 1) / 100;
  const ev = useMemo(() => evFromView(safeS, safeK, T, r, premiumPaid, yourIv, optionType),
    [safeS, safeK, T, r, premiumPaid, yourIv, optionType]);
  const yourProbItm = useMemo(() => probabilityItm(safeS, safeK, T, r, yourIv, optionType),
    [safeS, safeK, T, r, yourIv, optionType]);

  const ivHistory = realIvHistory || buildSampleIvHistory(ivLow, ivHigh);
  const usingRealIvHistory = realIvHistory !== null;
  const rank = ivRankCalc(ivPct, ivLow, ivHigh);
  const percentile = ivPercentileCalc(ivPct, ivHistory.map((p) => p.iv));

  // How many standard deviations away is the strike, right now, from spot?
  const sigmasAway = move.move > 0 ? (safeK - safeS) / move.move : 0;

  /* ---- Probability cone data (Overview hero chart) ---- */
  const coneData = useMemo(() => {
    const mu = Math.log(safeS) + (r - 0.5 * iv * iv) * T;
    const sd = iv * Math.sqrt(T);
    const lo = Math.min(safeS, safeK, move.lower) * 0.55;
    const hi = Math.max(safeS, safeK, move.upper) * 1.45;
    const pts = [];
    for (let i = 0; i <= 140; i++) {
      const ST = lo + ((hi - lo) * i) / 140;
      const z = (Math.log(ST) - mu) / sd;
      const density = normPdf(z) / (ST * sd);
      pts.push({ price: ST, density });
    }
    return pts;
  }, [safeS, safeK, iv, T, r, move]);

  /* ---- Payoff diagram (EV tab) ---- */
  const payoffData = useMemo(() => {
    const lo = Math.min(safeS, safeK) * 0.6;
    const hi = Math.max(safeS, safeK) * 1.4;
    const pts = [];
    for (let i = 0; i <= 100; i++) {
      const ST = lo + ((hi - lo) * i) / 100;
      const payoff = optionType === "call" ? Math.max(ST - safeK, 0) : Math.max(safeK - ST, 0);
      pts.push({ price: ST, pnl: payoff - premiumPaid });
    }
    return pts;
  }, [safeS, safeK, optionType, premiumPaid]);
  const breakeven = optionType === "call" ? safeK + premiumPaid : safeK - premiumPaid;
  const payoffLo = Math.min(safeS, safeK) * 0.6;
  const payoffHi = Math.max(safeS, safeK) * 1.4;

  /* ---- Delta-vs-strike curve (Pricing tab) ---- */
  const deltaCurve = useMemo(() => {
    const lo = safeS * 0.6, hi = safeS * 1.4;
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const strike = lo + ((hi - lo) * i) / 60;
      pts.push({ strike, delta: bsGreeks(safeS, strike, T, r, iv, optionType).delta });
    }
    return pts;
  }, [safeS, T, r, iv, optionType]);

  const accent = optionType === "call" ? C.call : C.put;
  const accentDim = optionType === "call" ? C.callDim : C.putDim;

  return (
    <div style={{ background: C.bg, minHeight: "100%", color: C.textPrimary, fontFamily: FONT_BODY, padding: 24 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        .omd-input::-webkit-outer-spin-button, .omd-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        .omd-navbtn { transition: background 0.15s, color 0.15s; cursor: pointer; }
        .omd-navbtn:hover { background: ${C.panelRaised} !important; }
        .omd-toggle { cursor: pointer; transition: opacity 0.15s; }
        .omd-toggle:hover { opacity: 0.85; }
        input[type=range] { accent-color: ${C.signal}; }
        ::-webkit-scrollbar { width: 8px; height: 8px; }
        ::-webkit-scrollbar-thumb { background: ${C.line}; border-radius: 4px; }
      `}</style>

      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, letterSpacing: "-0.01em" }}>
            Options Model
          </div>
          <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: C.textSecondary, marginTop: 2 }}>
            Black-Scholes &middot; Expected Move &middot; IV Regime &middot; Expected Value &mdash; computed live from the inputs below
          </div>
        </div>

        {/* Global inputs strip */}
        <Card style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
            <NumField label="Underlying Price" value={S} onChange={setS} step={0.5} suffix="$" />
            <NumField label="Strike" value={K} onChange={setK} step={0.5} suffix="$" />
            <NumField label="Days to Expiration" value={dte} onChange={setDte} step={1} min={0} suffix="d" />
            <NumField label="Implied Volatility" value={ivPct} onChange={setIvPct} step={1} min={1} suffix="%" />
            <NumField label="Risk-Free Rate" value={rPct} onChange={setRPct} step={0.25} suffix="%" />
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <Label>Position</Label>
              <div style={{ display: "flex", borderRadius: 8, overflow: "hidden", border: `1px solid ${C.line}` }}>
                <button className="omd-toggle" onClick={() => setOptionType("call")}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", border: "none",
                    fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600,
                    background: optionType === "call" ? C.callDim : C.panelRaised,
                    color: optionType === "call" ? C.call : C.textSecondary }}>
                  <TrendingUp size={14} /> CALL
                </button>
                <button className="omd-toggle" onClick={() => setOptionType("put")}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", border: "none",
                    fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600,
                    background: optionType === "put" ? C.putDim : C.panelRaised,
                    color: optionType === "put" ? C.put : C.textSecondary }}>
                  <TrendingDown size={14} /> PUT
                </button>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${C.line}`,
            display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 110 }}>
              <Label>Symbol</Label>
              <div style={{ background: C.panelRaised, border: `1px solid ${C.line}`, borderRadius: 8, padding: "7px 10px" }}>
                <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  className="omd-input" style={{ background: "transparent", border: "none", outline: "none",
                    color: C.textPrimary, fontFamily: FONT_MONO, fontSize: 14, width: "100%" }} />
              </div>
            </div>

            <button className="omd-toggle" onClick={loadExpirations} disabled={cooldown > 0}
              style={{ padding: "9px 14px", borderRadius: 8, border: `1px solid ${C.line}`,
                background: C.panelRaised, color: cooldown > 0 ? C.textMuted : C.textSecondary,
                fontFamily: FONT_BODY, fontSize: 12.5, fontWeight: 600,
                cursor: cooldown > 0 ? "not-allowed" : "pointer", alignSelf: "flex-end", height: 34 }}>
              {expirationsStatus.state === "loading" ? "Loading..." : cooldown > 0 ? `Wait ${cooldown}s` : "Load Real Dates"}
            </button>

            <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 170 }}>
              <Label>Expiration {expirationOptions.length > 0 && `(${expirationOptions.length} real dates)`}</Label>
              {expirationOptions.length > 0 ? (
                <div style={{ background: C.panelRaised, border: `1px solid ${C.line}`, borderRadius: 8, padding: "7px 10px" }}>
                  <select value={expiration} onChange={(e) => setExpiration(e.target.value)}
                    style={{ background: "transparent", border: "none", outline: "none", color: C.textPrimary,
                      fontFamily: FONT_MONO, fontSize: 13, width: "100%" }}>
                    {expirationOptions.map((d) => <option key={d} value={d} style={{ background: C.panel }}>{d}</option>)}
                  </select>
                </div>
              ) : (
                <div style={{ background: C.panelRaised, border: `1px solid ${C.line}`, borderRadius: 8, padding: "7px 10px" }}>
                  <input type="date" value={expiration} onChange={(e) => setExpiration(e.target.value)}
                    className="omd-input" style={{ background: "transparent", border: "none", outline: "none",
                      color: C.textPrimary, fontFamily: FONT_MONO, fontSize: 13, width: "100%", colorScheme: "dark" }} />
                </div>
              )}
            </div>
            <button className="omd-toggle" onClick={pullLiveData} disabled={cooldown > 0}
              style={{ padding: "9px 16px", borderRadius: 8, border: `1px solid ${C.signal}`,
                background: cooldown > 0 ? C.panelRaised : C.signalDim,
                color: cooldown > 0 ? C.textMuted : C.signal,
                fontFamily: FONT_BODY, fontSize: 13, fontWeight: 600,
                cursor: cooldown > 0 ? "not-allowed" : "pointer" }}>
              {liveStatus.state === "loading" ? "Pulling..." : cooldown > 0 ? `Wait ${cooldown}s (rate limit)` : "Pull EOD Quote (Polygon)"}
            </button>
            {liveStatus.state !== "idle" && (
              <div style={{ fontFamily: FONT_BODY, fontSize: 12, alignSelf: "center",
                color: liveStatus.state === "error" ? C.put : C.call, maxWidth: 340 }}>
                {liveStatus.message}
              </div>
            )}
            {expirationsStatus.state !== "idle" && liveStatus.state === "idle" && (
              <div style={{ fontFamily: FONT_BODY, fontSize: 12, alignSelf: "center",
                color: expirationsStatus.state === "error" ? C.put : C.call, maxWidth: 340 }}>
                {expirationsStatus.message}
              </div>
            )}
          </div>
          <div style={{ marginTop: 8, fontFamily: FONT_BODY, fontSize: 11, color: C.textMuted }}>
            Free "Options Basic" plan: end-of-day prices only, 5 calls/minute. IV shown is solved locally
            from the closing price &mdash; Polygon's free tier doesn't include Greeks/IV/Open Interest.
          </div>
        </Card>

        <div style={{ display: "flex", gap: 18, alignItems: "flex-start" }}>
          {/* Left nav rail */}
          <div style={{ width: 190, flexShrink: 0, display: "flex", flexDirection: "column", gap: 4 }}>
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button key={t.id} className="omd-navbtn" onClick={() => setTab(t.id)}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 8,
                    border: "none", textAlign: "left", background: active ? C.panelRaised : "transparent",
                    color: active ? C.signal : C.textSecondary, fontFamily: FONT_BODY,
                    fontSize: 13.5, fontWeight: active ? 600 : 500 }}>
                  <Icon size={16} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Main panel */}
          <div style={{ flex: 1, minWidth: 0 }}>
            {tab === "overview" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <Card>
                  <SectionTitle icon={Activity}>Probability Cone &mdash; where the market expects price to land</SectionTitle>
                  <ResponsiveContainer width="100%" height={260}>
                    <AreaChart data={coneData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="coneFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={accent} stopOpacity={0.45} />
                          <stop offset="100%" stopColor={accent} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke={C.lineFaint} vertical={false} />
                      <XAxis dataKey="price" tickFormatter={(v) => `$${v.toFixed(0)}`}
                        stroke={C.textMuted} tick={{ fontFamily: FONT_MONO, fontSize: 11 }} />
                      <YAxis hide />
                      <Tooltip
                        contentStyle={{ background: C.panelRaised, border: `1px solid ${C.line}`, borderRadius: 8,
                          fontFamily: FONT_MONO, fontSize: 12 }}
                        labelFormatter={(v) => `$${v.toFixed(2)}`}
                        formatter={(v) => [v.toFixed(5), "density"]} />
                      <Area type="monotone" dataKey="density" stroke={accent} fill="url(#coneFill)" strokeWidth={2} />
                      <ReferenceLine x={safeS} stroke={C.textSecondary} strokeDasharray="3 3"
                        label={{ value: "Spot", position: "top", fill: C.textSecondary, fontSize: 11 }} />
                      <ReferenceLine x={safeK} stroke={C.signal} strokeWidth={2}
                        label={{ value: "Strike", position: "top", fill: C.signal, fontSize: 11 }} />
                      <ReferenceLine x={move.upper} stroke={C.textMuted} strokeDasharray="2 4" />
                      <ReferenceLine x={move.lower} stroke={C.textMuted} strokeDasharray="2 4" />
                    </AreaChart>
                  </ResponsiveContainer>
                </Card>

                <Card style={{ background: C.signalDim, border: `1px solid rgba(242,184,75,0.3)` }}>
                  <div style={{ fontFamily: FONT_BODY, fontSize: 14, lineHeight: 1.6 }}>
                    Your strike sits{" "}
                    <span style={{ fontFamily: FONT_MONO, fontWeight: 700, color: C.signal }}>
                      {Math.abs(sigmasAway).toFixed(2)}&sigma;
                    </span>{" "}
                    {sigmasAway >= 0 ? "above" : "below"} spot &mdash; the market currently prices roughly{" "}
                    <span style={{ fontFamily: FONT_MONO, fontWeight: 700, color: C.signal }}>{fmtPct(probItm)}</span>{" "}
                    probability of finishing {optionType === "call" ? "above" : "below"} it by expiration.
                  </div>
                </Card>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 14 }}>
                  <Card><Stat label="Expected Move (1&sigma;)" value={fmt$(move.move)} sub={`${fmtPct(move.move / safeS)} of spot`} /></Card>
                  <Card><Stat label="Upper Bound" value={fmt$(move.upper)} accent={C.call} /></Card>
                  <Card><Stat label="Lower Bound" value={fmt$(move.lower)} accent={C.put} /></Card>
                  <Card><Stat label="Model Price" value={fmt$(modelPrice)} sub={`${optionType.toUpperCase()} @ ${fmt$(safeK)}`} /></Card>
                  <Card><Stat label="Prob. ITM" value={fmtPct(probItm)} accent={accent} /></Card>
                  <Card><Stat label="IV Rank" value={rank.toFixed(0)} sub={rank <= 30 ? "buy premium" : rank >= 60 ? "sell premium" : "neutral"} accent={C.signal} /></Card>
                </div>
              </div>
            )}

            {tab === "pricing" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 14 }}>
                  <Card><Stat label="Fair Value" value={fmt$(modelPrice)} /></Card>
                  <Card><Stat label="Delta" value={greeks.delta.toFixed(4)} accent={accent} /></Card>
                  <Card><Stat label="Gamma" value={greeks.gamma.toFixed(4)} /></Card>
                  <Card><Stat label="Theta / day" value={greeks.theta.toFixed(4)} accent={C.put} /></Card>
                  <Card><Stat label="Vega / 1pt IV" value={greeks.vega.toFixed(4)} /></Card>
                  <Card><Stat label="Rho" value={greeks.rho.toFixed(4)} /></Card>
                </div>

                <Card>
                  <SectionTitle icon={Calculator}>Delta across nearby strikes</SectionTitle>
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={deltaCurve} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke={C.lineFaint} vertical={false} />
                      <XAxis dataKey="strike" tickFormatter={(v) => `$${v.toFixed(0)}`}
                        stroke={C.textMuted} tick={{ fontFamily: FONT_MONO, fontSize: 11 }} />
                      <YAxis stroke={C.textMuted} tick={{ fontFamily: FONT_MONO, fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: C.panelRaised, border: `1px solid ${C.line}`, borderRadius: 8,
                        fontFamily: FONT_MONO, fontSize: 12 }} labelFormatter={(v) => `$${v.toFixed(2)} strike`} />
                      <Line type="monotone" dataKey="delta" stroke={accent} strokeWidth={2} dot={false} />
                      <ReferenceLine x={safeK} stroke={C.signal} strokeDasharray="3 3" />
                    </LineChart>
                  </ResponsiveContainer>
                </Card>

                <Card>
                  <SectionTitle icon={Info}>Solve implied volatility from an observed market price</SectionTitle>
                  <div style={{ display: "flex", gap: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
                    <NumField label="Observed Market Price" value={testMarketPrice} onChange={setTestMarketPrice} step={0.01} suffix="$" />
                    <Stat label="Solved IV" value={fmtPct(solvedIv)} accent={C.signal} />
                    <Stat label="vs. Your Assumed IV" value={`${(solvedIv * 100 - ivPct).toFixed(1)}pt`}
                      sub={solvedIv * 100 > ivPct ? "market pricing richer than your input" : "market pricing cheaper than your input"} />
                  </div>
                </Card>
              </div>
            )}

            {tab === "ev" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <Card>
                  <SectionTitle icon={Target}>Expected Value &mdash; only non-zero if your view differs from the market's</SectionTitle>
                  <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
                    <div style={{ flex: "1 1 280px", minWidth: 260 }}>
                      <Label>Your Volatility View: {yourIvPct.toFixed(0)}% (market: {ivPct.toFixed(0)}%)</Label>
                      <input type="range" min={5} max={100} step={1} value={yourIvPct}
                        onChange={(e) => setYourIvPct(parseFloat(e.target.value))}
                        style={{ width: "100%", marginTop: 8 }} />
                      <button className="omd-toggle" onClick={() => setYourIvPct(ivPct)}
                        style={{ marginTop: 10, background: "none", border: `1px solid ${C.line}`, color: C.textSecondary,
                          borderRadius: 6, padding: "5px 10px", fontFamily: FONT_BODY, fontSize: 12 }}>
                        Reset to market IV
                      </button>

                      <div style={{ marginTop: 18, display: "flex", alignItems: "center", gap: 8 }}>
                        <input type="checkbox" checked={useModelPrice} onChange={(e) => setUseModelPrice(e.target.checked)} />
                        <label style={{ fontFamily: FONT_BODY, fontSize: 13, color: C.textSecondary }}>
                          Use Black-Scholes fair value (${modelPrice.toFixed(2)}) as premium paid
                        </label>
                      </div>
                      {!useModelPrice && (
                        <div style={{ marginTop: 10 }}>
                          <NumField label="Premium You Actually Paid" value={customPremium} onChange={setCustomPremium} step={0.01} suffix="$" />
                        </div>
                      )}
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, flex: "1 1 260px" }}>
                      <Card style={{ background: C.panelRaised }}><Stat label="Market Prob. ITM" value={fmtPct(probItm)} /></Card>
                      <Card style={{ background: C.panelRaised }}><Stat label="Your Prob. ITM" value={fmtPct(yourProbItm)} accent={C.signal} /></Card>
                      <Card style={{ background: C.panelRaised, gridColumn: "1 / -1" }}>
                        <Stat label="Expected Value" value={`${ev >= 0 ? "+" : ""}${fmt$(ev)}`} size={30}
                          accent={ev > 0.01 ? C.call : ev < -0.01 ? C.put : C.textSecondary}
                          sub={Math.abs(yourIvPct - ivPct) < 0.5 ? "no edge vs. market \u2014 EV \u2248 0 as expected" : "edge only exists because your view differs from market IV"} />
                      </Card>
                    </div>
                  </div>
                </Card>

                <Card>
                  <SectionTitle icon={Target}>Payoff at expiration</SectionTitle>
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={payoffData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke={C.lineFaint} vertical={false} />
                      <XAxis dataKey="price" tickFormatter={(v) => `$${v.toFixed(0)}`}
                        stroke={C.textMuted} tick={{ fontFamily: FONT_MONO, fontSize: 11 }} />
                      <YAxis stroke={C.textMuted} tick={{ fontFamily: FONT_MONO, fontSize: 11 }}
                        tickFormatter={(v) => `$${v.toFixed(0)}`} />
                      <Tooltip contentStyle={{ background: C.panelRaised, border: `1px solid ${C.line}`, borderRadius: 8,
                        fontFamily: FONT_MONO, fontSize: 12 }} labelFormatter={(v) => `$${v.toFixed(2)}`}
                        formatter={(v) => [fmt$(v), "P/L"]} />
                      {optionType === "call" ? (
                        <>
                          <ReferenceArea x1={payoffLo} x2={breakeven} fill={C.putDim} />
                          <ReferenceArea x1={breakeven} x2={payoffHi} fill={C.callDim} />
                        </>
                      ) : (
                        <>
                          <ReferenceArea x1={payoffLo} x2={breakeven} fill={C.callDim} />
                          <ReferenceArea x1={breakeven} x2={payoffHi} fill={C.putDim} />
                        </>
                      )}
                      <ReferenceLine y={0} stroke={C.textMuted} />
                      <ReferenceLine x={breakeven} stroke={C.signal} strokeDasharray="3 3"
                        label={{ value: "Breakeven", position: "top", fill: C.signal, fontSize: 11 }} />
                      <Line type="monotone" dataKey="pnl" stroke={C.textPrimary} strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </Card>
              </div>
            )}

            {tab === "ivregime" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <Card>
                  <SectionTitle icon={Percent}>Is IV cheap or rich right now?</SectionTitle>
                  <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
                    <IvGauge value={Math.max(0, Math.min(100, rank))} />
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                      <NumField label="52-wk IV Low" value={ivLow} onChange={setIvLow} step={1} suffix="%" />
                      <NumField label="52-wk IV High" value={ivHigh} onChange={setIvHigh} step={1} suffix="%" />
                      <Stat label="IV Percentile" value={`${percentile.toFixed(0)}%`} sub="vs. sample history, right" />
                    </div>
                  </div>
                </Card>

                <Card>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                    <SectionTitle icon={Percent}>
                      {usingRealIvHistory ? "Real IV history (solved from Polygon EOD closes)" : "Sample IV history (simulated \u2014 not real data yet)"}
                    </SectionTitle>
                    <button className="omd-toggle" onClick={loadIvHistory} disabled={cooldown > 0}
                      style={{ padding: "7px 12px", borderRadius: 8, border: `1px solid ${C.signal}`,
                        background: cooldown > 0 ? C.panelRaised : C.signalDim,
                        color: cooldown > 0 ? C.textMuted : C.signal,
                        fontFamily: FONT_BODY, fontSize: 12, fontWeight: 600,
                        cursor: cooldown > 0 ? "not-allowed" : "pointer" }}>
                      {ivHistoryStatus.state === "loading" ? "Loading..." : cooldown > 0 ? `Wait ${cooldown}s` : "Load Real History (Polygon)"}
                    </button>
                  </div>
                  {ivHistoryStatus.state !== "idle" && (
                    <div style={{ fontFamily: FONT_BODY, fontSize: 12, marginBottom: 8,
                      color: ivHistoryStatus.state === "error" ? C.put : C.call }}>
                      {ivHistoryStatus.message}
                    </div>
                  )}
                  <ResponsiveContainer width="100%" height={180}>
                    <AreaChart data={ivHistory} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                      <defs>
                        <linearGradient id="ivHistFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={C.signal} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={C.signal} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke={C.lineFaint} vertical={false} />
                      <XAxis dataKey="day" hide />
                      <YAxis stroke={C.textMuted} tick={{ fontFamily: FONT_MONO, fontSize: 11 }}
                        tickFormatter={(v) => `${v.toFixed(0)}%`} domain={["auto", "auto"]} />
                      <Tooltip contentStyle={{ background: C.panelRaised, border: `1px solid ${C.line}`, borderRadius: 8,
                        fontFamily: FONT_MONO, fontSize: 12 }}
                        labelFormatter={(_, p) => p?.[0]?.payload?.date || ""}
                        formatter={(v) => [`${v.toFixed(1)}%`, "IV"]} />
                      <Area type="monotone" dataKey="iv" stroke={C.signal} fill="url(#ivHistFill)" strokeWidth={2} />
                      <ReferenceLine y={ivPct} stroke={C.textPrimary} strokeDasharray="3 3"
                        label={{ value: "Current input", position: "insideTopRight", fill: C.textPrimary, fontSize: 11 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                  {!usingRealIvHistory && (
                    <div style={{ fontFamily: FONT_BODY, fontSize: 11, color: C.textMuted, marginTop: 8 }}>
                      Requires Symbol + Expiration set above. Uses 2 of the free plan's 5 calls/minute
                      (fetches ~90 days of closes in one call each for the stock and the contract, then
                      solves IV locally per day).
                    </div>
                  )}
                </Card>
              </div>
            )}

            {tab === "data" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <Card style={{ background: C.signalDim, border: "1px solid rgba(242,184,75,0.3)" }}>
                  <div style={{ fontFamily: FONT_BODY, fontSize: 13.5, lineHeight: 1.6 }}>
                    All Greeks, IV, and probability numbers on this dashboard are <strong>computed locally</strong> by
                    the Black-Scholes engine (<code style={{ fontFamily: FONT_MONO }}>black_scholes.py</code>) &mdash;
                    never fetched pre-calculated. That's deliberate: Polygon's free "Options Basic" plan doesn't
                    include Greeks, IV, or Open Interest at all, so the engine solves IV itself from whatever raw
                    closing price it can pull, exactly like we worked through at the start of this project.
                  </div>
                </Card>

                <Card>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 15, fontWeight: 600 }}>Polygon.io &mdash; Options Basic (Free)</div>
                      <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: C.textSecondary, marginTop: 4, maxWidth: 480 }}>
                       {/* Wired up via the local FastAPI backend (main.py). */}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.call, fontSize: 12,
                      fontFamily: FONT_MONO, whiteSpace: "nowrap" }}>
                      <CheckCircle2 size={14} /> wired up
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 14 }}>
                    <div>
                      <Label style={{ color: C.call }}>Included on your plan</Label>
                      <ul style={{ margin: 0, paddingLeft: 18, fontFamily: FONT_BODY, fontSize: 12.5, color: C.textSecondary, lineHeight: 1.9 }}>
                        <li>End-of-day close (stock &amp; option) &mdash; used by "Pull EOD Quote"</li>
                        <li>Reference data / contract lists &mdash; used to find real strikes</li>
                        <li>2 years historical daily bars &mdash; used by "Load Real History"</li>
                        <li>All US options tickers, 100% market coverage</li>
                      </ul>
                    </div>
                    <div>
                      <Label style={{ color: C.put }}>Not on the free tier</Label>
                      <ul style={{ margin: 0, paddingLeft: 18, fontFamily: FONT_BODY, fontSize: 12.5, color: C.textSecondary, lineHeight: 1.9 }}>
                        <li>Greeks / IV / Open Interest &mdash; solved locally instead</li>
                        <li>Snapshot, quotes, trades (real-time)</li>
                        <li>WebSockets, second-level aggregates</li>
                      </ul>
                    </div>
                  </div>
                  <div style={{ marginTop: 12, padding: "8px 12px", background: C.panelRaised, borderRadius: 8,
                    fontFamily: FONT_MONO, fontSize: 12, color: C.textSecondary }}>
                    Rate limit: 5 calls/min &mdash; the dashboard enforces a cooldown after each pull so you don't hit it.
                  </div>
                </Card>

                <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: C.textMuted, marginTop: -6 }}>
                  Not wired up yet &mdash; stubs exist in <code style={{ fontFamily: FONT_MONO }}>data_connectors.py</code> if you want to add them later:
                </div>

                {[
                  { name: "ORATS", desc: "Pre-computed IV Rank/Percentile, earnings history, backtesting tools \u2014 paid." },
                  { name: "Financial Modeling Prep", desc: "Fundamentals & earnings history \u2014 the basis for a real edge." },
                  { name: "Tradier", desc: "Options chains with Greeks + order execution \u2014 US residents only." },
                ].map((p) => (
                  <Card key={p.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 15, fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: C.textSecondary, marginTop: 4 }}>{p.desc}</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.textMuted, fontSize: 12,
                      fontFamily: FONT_MONO, whiteSpace: "nowrap" }}>
                      <CircleDashed size={14} /> not connected
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}