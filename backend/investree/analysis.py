"""Portfolio analysis: correlation, concentration, and volatility."""

from __future__ import annotations

import math
from collections.abc import Iterable

import numpy as np
import pandas as pd

TRADING_DAYS = 252
HORIZON_DAYS: dict[str, int] = {"5d": 5, "1m": 21, "1y": 252}
ML_BLEND_WEIGHT: dict[str, float] = {"5d": 0.50, "1m": 0.25, "1y": 0.0}
Z_95 = 1.6448536269514722
_CONFIDENCE = 0.05


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _norm_pdf(x: float) -> float:
    return math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)


def _clean_float(value) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _sanitize_json(value):
    if isinstance(value, dict):
        return {str(key): _sanitize_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize_json(item) for item in value]
    if isinstance(value, np.ndarray):
        return [_sanitize_json(item) for item in value.tolist()]
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        number = float(value)
        return number if math.isfinite(number) else None
    return value


def resolve_horizon(horizon: str | None) -> tuple[str, int]:
    """Normalise a risk horizon key and return ``(key, trading_days)``."""
    if horizon is None or not str(horizon).strip():
        return "5d", HORIZON_DAYS["5d"]
    key = str(horizon).strip().lower()
    if key not in HORIZON_DAYS:
        raise ValueError(f"Unknown horizon: {horizon}")
    return key, HORIZON_DAYS[key]


def _price_series(frame: pd.DataFrame | None) -> pd.Series:
    if frame is None or frame.empty:
        return pd.Series(dtype=float)
    column = "adj_close" if "adj_close" in frame.columns else "close"
    if column not in frame.columns:
        return pd.Series(dtype=float)
    series = pd.to_numeric(frame[column], errors="coerce").dropna()
    series = series[series > 0]
    try:
        series = series.sort_index()
    except TypeError:
        pass
    return series


def max_drawdown(prices: pd.Series) -> float | None:
    """Largest peak-to-trough decline as a negative fraction, or ``None``."""
    series = pd.to_numeric(prices, errors="coerce").dropna()
    if series.empty:
        return None
    running_peak = series.cummax()
    drawdowns = series / running_peak - 1.0
    value = _clean_float(drawdowns.min())
    return value


def risk_tier(annualised_volatility: float) -> str:
    vol = float(annualised_volatility or 0.0)
    if vol < 0.15:
        return "Low"
    if vol < 0.25:
        return "Moderate"
    return "High"


def _empirical_loss_prob(returns: pd.Series, horizon_days: int) -> float | None:
    if len(returns) <= horizon_days:
        return None
    gross = (1.0 + returns).rolling(window=horizon_days).apply(np.prod, raw=True) - 1.0
    windowed = gross.dropna()
    if windowed.empty:
        return None
    return float((windowed < 0.0).mean())


def stock_risk_metrics(
    frame: pd.DataFrame,
    horizon: str = "5d",
    ml_probability_down: float | None = None,
    risk_free: float = 0.0,
) -> dict:
    """Per-stock historical stats and horizon-aware hybrid loss probability."""
    key, horizon_days = resolve_horizon(horizon)
    prices = _price_series(frame)
    if len(prices) > TRADING_DAYS + 1:
        prices = prices.tail(TRADING_DAYS + 1)

    returns = prices.pct_change(fill_method=None).dropna()
    observations = int(len(returns))

    if observations >= 2:
        mu_daily = float(returns.mean())
        sigma_daily = float(returns.std(ddof=1))
    else:
        mu_daily = float(returns.mean()) if observations == 1 else 0.0
        sigma_daily = 0.0

    annualised_vol = sigma_daily * math.sqrt(TRADING_DAYS)
    annualised_return = mu_daily * TRADING_DAYS
    sharpe = (
        (annualised_return - risk_free) / annualised_vol if annualised_vol > 0 else None
    )
    return_1y = (
        float(prices.iloc[-1] / prices.iloc[0] - 1.0) if len(prices) >= 2 else None
    )
    drawdown = max_drawdown(prices)

    mu_h = mu_daily * horizon_days
    sigma_h = sigma_daily * math.sqrt(horizon_days)
    if sigma_h > 0:
        statistical_loss_prob = _norm_cdf(-mu_h / sigma_h)
    else:
        statistical_loss_prob = 0.0 if mu_h >= 0 else 1.0

    empirical_loss_prob = _empirical_loss_prob(returns, horizon_days)

    ml_down = _clean_float(ml_probability_down)
    if ml_down is not None:
        ml_down = float(min(max(ml_down, 0.0), 1.0))
    alpha = ML_BLEND_WEIGHT.get(key, 0.0) if ml_down is not None else 0.0
    if ml_down is None or key == "1y":
        alpha = 0.0
    if alpha > 0.0 and ml_down is not None:
        risk_probability = alpha * ml_down + (1.0 - alpha) * statistical_loss_prob
    else:
        risk_probability = statistical_loss_prob
    risk_probability = float(min(max(risk_probability, 0.0), 1.0))

    return {
        "annualised_volatility": _clean_float(annualised_vol),
        "return_1y": _clean_float(return_1y),
        "max_drawdown": drawdown,
        "sharpe_ratio": _clean_float(sharpe),
        "statistical_loss_prob": _clean_float(statistical_loss_prob),
        "empirical_loss_prob": _clean_float(empirical_loss_prob),
        "ml_probability_down": ml_down,
        "ml_weight": float(alpha),
        "risk_probability": _clean_float(risk_probability),
        "risk_tier": risk_tier(annualised_vol),
        "observations": observations,
        "method": "hybrid" if alpha > 0.0 else "statistical_only",
    }


def _sample_correlated_returns(
    mean_vec,
    cov_mat,
    horizon_days: int,
    n_sims: int = 10_000,
    seed: int = 42,
) -> np.ndarray:
    """Draw correlated horizon return paths (Cholesky with eigen fallback)."""
    mean_array = np.asarray(mean_vec, dtype=float).reshape(-1)
    k = mean_array.shape[0]
    cov_array = np.asarray(cov_mat, dtype=float).reshape(k, k)
    horizon = float(horizon_days)

    scaled_mean = mean_array * horizon
    scaled_cov = cov_array * horizon
    scaled_cov = 0.5 * (scaled_cov + scaled_cov.T)
    cov_reg = scaled_cov + 1e-12 * np.eye(k)

    try:
        factor = np.linalg.cholesky(cov_reg)
    except np.linalg.LinAlgError:
        eigenvalues, eigenvectors = np.linalg.eigh(scaled_cov)
        eigenvalues = np.clip(eigenvalues, 0.0, None)
        factor = eigenvectors @ np.diag(np.sqrt(eigenvalues))

    rng = np.random.default_rng(seed)
    draws = rng.standard_normal((int(n_sims), k))
    return scaled_mean + draws @ factor.T


def portfolio_risk_preview(
    prices: pd.DataFrame,
    allocations: list[dict],
    starting_cash: float = 0.0,
    horizon: str = "5d",
    ml_predictions: dict[str, dict] | None = None,
    risk_free: float = 0.0,
    n_sims: int = 10_000,
    seed: int = 42,
) -> dict:
    """Compute combined NumPy portfolio risk metrics for INR allocations."""
    key, horizon_days = resolve_horizon(horizon)

    aggregated: dict[str, float] = {}
    order: list[str] = []
    for item in allocations or []:
        if not isinstance(item, dict):
            continue
        ticker = str(item.get("ticker", "")).strip().upper()
        try:
            amount = float(item.get("amount", 0) or 0)
        except (TypeError, ValueError):
            continue
        if not ticker or not math.isfinite(amount) or amount <= 0:
            continue
        if ticker not in aggregated:
            order.append(ticker)
            aggregated[ticker] = 0.0
        aggregated[ticker] += amount

    if not order:
        raise ValueError("At least one positive allocation is required")

    price_frame = prices if isinstance(prices, pd.DataFrame) else pd.DataFrame()
    col_map = {
        str(column).strip().upper(): column for column in getattr(price_frame, "columns", [])
    }

    series_map: dict[str, pd.Series] = {}
    missing_tickers: list[str] = []
    for ticker in order:
        column = col_map.get(ticker)
        if column is None:
            missing_tickers.append(ticker)
            continue
        series = pd.to_numeric(price_frame[column], errors="coerce").dropna()
        series = series[series > 0]
        if len(series) < 5:
            missing_tickers.append(ticker)
            continue
        series_map[ticker] = series

    if not series_map:
        raise ValueError("No tickers have sufficient price history")

    aligned = pd.DataFrame(series_map).sort_index().dropna(how="any")
    tickers = list(aligned.columns)
    k = len(tickers)
    returns = aligned.pct_change(fill_method=None).dropna(how="any")
    observations = int(len(returns))
    low_sample_warning = observations < 30

    amounts = np.array([aggregated[ticker] for ticker in tickers], dtype=float)
    total_allocated = float(amounts.sum())
    if total_allocated <= 0:
        raise ValueError("At least one positive allocation is required")
    weights = amounts / total_allocated

    if observations >= 2:
        mu = returns.mean().to_numpy(dtype=float)
        cov = np.atleast_2d(np.cov(returns.to_numpy(dtype=float), rowvar=False, ddof=1))
    else:
        mu = np.zeros(k, dtype=float)
        cov = np.zeros((k, k), dtype=float)
    mu = np.where(np.isfinite(mu), mu, 0.0)
    cov = np.where(np.isfinite(cov), cov, 0.0)

    mu_p_daily = float(weights @ mu)
    var_p_daily = float(weights.T @ cov @ weights)
    var_p_daily = max(var_p_daily, 0.0)
    vol_p_daily = math.sqrt(var_p_daily)

    expected_return_horizon = mu_p_daily * horizon_days
    volatility_horizon = vol_p_daily * math.sqrt(horizon_days)
    annualised_return = mu_p_daily * TRADING_DAYS
    annualised_volatility = vol_p_daily * math.sqrt(TRADING_DAYS)
    sharpe_ratio = (
        (annualised_return - risk_free) / annualised_volatility
        if annualised_volatility > 0
        else None
    )

    if volatility_horizon > 0:
        parametric_loss_prob = _norm_cdf(-expected_return_horizon / volatility_horizon)
    else:
        parametric_loss_prob = 0.0 if expected_return_horizon >= 0 else 1.0

    sims = _sample_correlated_returns(mu, cov, horizon_days, n_sims=n_sims, seed=seed)
    mc_returns = sims @ weights
    mc_loss_prob = float(np.mean(mc_returns < 0.0))

    prediction_map: dict[str, dict] = {}
    if isinstance(ml_predictions, dict):
        for ticker, prediction in ml_predictions.items():
            if isinstance(prediction, dict):
                prediction_map[str(ticker).strip().upper()] = prediction

    per_ticker_ml: dict[str, float | None] = {}
    covered_weight = 0.0
    weighted_ml_sum = 0.0
    for index, ticker in enumerate(tickers):
        prediction = prediction_map.get(ticker)
        probability_down = (
            _clean_float(prediction.get("probability_down")) if prediction else None
        )
        if probability_down is not None:
            probability_down = float(min(max(probability_down, 0.0), 1.0))
            covered_weight += float(weights[index])
            weighted_ml_sum += float(weights[index]) * probability_down
        per_ticker_ml[ticker] = probability_down

    ml_coverage = covered_weight
    ml_weighted_down = (
        weighted_ml_sum / covered_weight if covered_weight > 0 else None
    )
    alpha = ML_BLEND_WEIGHT.get(key, 0.0) if covered_weight > 0 else 0.0
    if key == "1y" or ml_weighted_down is None:
        alpha = 0.0
    if alpha > 0.0 and ml_weighted_down is not None:
        combined_loss_probability = alpha * ml_weighted_down + (1.0 - alpha) * mc_loss_prob
        loss_method = "hybrid"
    else:
        combined_loss_probability = mc_loss_prob
        loss_method = "statistical_only"
    combined_loss_probability = float(min(max(combined_loss_probability, 0.0), 1.0))

    phi_z = _norm_pdf(Z_95)
    var_95_param = max(-(expected_return_horizon - Z_95 * volatility_horizon), 0.0)
    cvar_95_param = max(
        -(expected_return_horizon - (phi_z / _CONFIDENCE) * volatility_horizon), 0.0
    )

    q5 = float(np.percentile(mc_returns, 5))
    var_95_pct = max(-q5, 0.0)
    tail = mc_returns[mc_returns <= q5]
    cvar_95_pct = max(-float(np.mean(tail)), 0.0) if tail.size > 0 else var_95_pct

    diag = np.clip(np.diag(cov), 0.0, None)
    individual_daily_vol = np.sqrt(diag)
    individual_annual_vol = individual_daily_vol * math.sqrt(TRADING_DAYS)
    weighted_avg_individual_vol = float(np.sum(weights * individual_annual_vol))
    diversification_abs = max(weighted_avg_individual_vol - annualised_volatility, 0.0)
    diversification_pct = (
        diversification_abs / weighted_avg_individual_vol
        if weighted_avg_individual_vol > 0
        else 0.0
    )
    diversification_ratio = (
        weighted_avg_individual_vol / annualised_volatility
        if annualised_volatility > 0
        else None
    )

    average_pairwise_correlation = None
    high_correlation_pairs: list[dict] = []
    correlation_matrix = {"tickers": tickers, "matrix": [[1.0]] if k == 1 else []}
    if k >= 2 and observations >= 2:
        corr_df = returns.corr()
        pair_values: list[float] = []
        for i in range(k):
            for j in range(i + 1, k):
                value = corr_df.iloc[i, j]
                if pd.notna(value) and math.isfinite(float(value)):
                    corr_value = float(value)
                    pair_values.append(corr_value)
                    if corr_value >= 0.70:
                        high_correlation_pairs.append(
                            {
                                "a": tickers[i],
                                "b": tickers[j],
                                "correlation": round(corr_value, 4),
                            }
                        )
        if pair_values:
            average_pairwise_correlation = float(np.mean(pair_values))
        high_correlation_pairs.sort(key=lambda item: item["correlation"], reverse=True)
        correlation_matrix = {
            "tickers": tickers,
            "matrix": [
                [_clean_float(value) for value in row] for row in corr_df.to_numpy()
            ],
        }

    concentration_raw = concentration(
        {ticker: float(weights[index]) for index, ticker in enumerate(tickers)}
    )
    concentration_warning = bool(
        concentration_raw["top_weight"] > 0.50
        or (k >= 2 and concentration_raw["hhi"] > 0.45)
    )
    concentration_payload = {
        **concentration_raw,
        "warning": concentration_warning,
    }

    cov_w = cov @ weights
    holdings: list[dict] = []
    for index, ticker in enumerate(tickers):
        ticker_frame = pd.DataFrame({"close": series_map[ticker]})
        ml_down = per_ticker_ml.get(ticker)
        metrics = stock_risk_metrics(
            ticker_frame,
            horizon=key,
            ml_probability_down=ml_down,
            risk_free=risk_free,
        )
        if var_p_daily > 0:
            contribution = float(
                weights[index] * cov_w[index] / var_p_daily
            )
        else:
            contribution = float(weights[index])
        individual_vol = float(individual_annual_vol[index])
        holdings.append(
            {
                "ticker": ticker,
                "amount": float(aggregated[ticker]),
                "weight": float(weights[index]),
                "annualised_volatility": individual_vol,
                "individual_volatility": individual_vol,
                "risk_probability": metrics["risk_probability"],
                "ml_probability_down": ml_down,
                "risk_contribution_pct": contribution,
            }
        )

    starting_cash_value = float(starting_cash or 0.0)
    unused_cash = max(starting_cash_value - total_allocated, 0.0)
    denominator = max(starting_cash_value, total_allocated)
    cash_weight = (
        max(starting_cash_value - total_allocated, 0.0) / denominator
        if denominator > 0
        else 0.0
    )

    warnings: list[str] = []
    if missing_tickers:
        warnings.append(
            f"Missing sufficient price history for: {', '.join(missing_tickers)}"
        )
    if low_sample_warning:
        warnings.append(
            "Limited overlapping price history; risk estimates may be unreliable."
        )
    if high_correlation_pairs:
        pair_labels = ", ".join(
            f"{pair['a']} & {pair['b']}" for pair in high_correlation_pairs
        )
        warnings.append(f"High correlation detected between: {pair_labels}")

    result = {
        "horizon": key,
        "horizon_days": horizon_days,
        "total_allocated": round(total_allocated, 2),
        "starting_cash": round(starting_cash_value, 2),
        "unused_cash": round(unused_cash, 2),
        "cash_weight": cash_weight,
        "observations": observations,
        "low_sample_warning": low_sample_warning,
        "risk_tier": risk_tier(annualised_volatility),
        "volatility": {
            "daily": vol_p_daily,
            "horizon": volatility_horizon,
            "annualised": annualised_volatility,
            "weighted_avg_individual_annualised": weighted_avg_individual_vol,
        },
        "returns": {
            "expected_horizon": expected_return_horizon,
            "expected_annualised": annualised_return,
            "sharpe_ratio": sharpe_ratio,
        },
        "loss_probability": {
            "combined": combined_loss_probability,
            "method": loss_method,
            "parametric": parametric_loss_prob,
            "monte_carlo": mc_loss_prob,
            "ml_weighted_down": ml_weighted_down,
            "ml_weight": float(alpha),
            "ml_coverage": float(ml_coverage),
            "simulations": int(n_sims),
        },
        "var_95": {
            "horizon_pct": var_95_pct,
            "horizon_amount": round(var_95_pct * total_allocated, 2),
            "parametric_pct": var_95_param,
        },
        "cvar_95": {
            "horizon_pct": cvar_95_pct,
            "horizon_amount": round(cvar_95_pct * total_allocated, 2),
            "parametric_pct": cvar_95_param,
        },
        "diversification": {
            "benefit_abs": diversification_abs,
            "benefit_pct": diversification_pct,
            "ratio": diversification_ratio,
            "average_pairwise_correlation": average_pairwise_correlation,
            "high_correlation_pairs": high_correlation_pairs,
            "correlation_matrix": correlation_matrix,
        },
        "concentration": concentration_payload,
        "holdings": holdings,
        "missing_tickers": missing_tickers,
        "warnings": warnings,
    }
    return _sanitize_json(result)


def returns_from_prices(prices: pd.DataFrame) -> pd.DataFrame:
    return prices.sort_index().pct_change().dropna(how="all")


def correlation_matrix(prices: pd.DataFrame) -> pd.DataFrame:
    returns = returns_from_prices(prices)
    if returns.empty:
        return pd.DataFrame()
    return returns.corr().round(4)


def covariance_matrix(prices: pd.DataFrame) -> pd.DataFrame:
    returns = returns_from_prices(prices)
    if returns.empty:
        return pd.DataFrame()
    return returns.cov().round(6)


def portfolio_performance(
    prices: pd.DataFrame,
    weights: dict[str, float],
    risk_free: float = 0.0,
    periods: int = 252,
) -> dict:
    """Historical, annualised performance metrics for a weighted basket."""
    returns = returns_from_prices(prices)
    if returns.empty:
        return {}
    tickers = [ticker for ticker in weights if ticker in returns.columns]
    if not tickers:
        return {}
    raw = np.array([abs(float(weights[ticker])) for ticker in tickers], dtype=float)
    total = raw.sum()
    if total <= 0:
        return {}
    weight_vec = raw / total

    portfolio_returns = returns[tickers].mul(weight_vec, axis=1).sum(axis=1)
    mean_daily = float(portfolio_returns.mean())
    vol_daily = float(portfolio_returns.std())
    annual_return = mean_daily * periods
    annual_vol = vol_daily * np.sqrt(periods)
    sharpe = (annual_return - risk_free) / annual_vol if annual_vol else None
    cumulative = float((1.0 + portfolio_returns).prod() - 1.0)
    return {
        "tickers": tickers,
        "weights": {ticker: round(float(weight_vec[i]), 6) for i, ticker in enumerate(tickers)},
        "observations": int(portfolio_returns.count()),
        "annualised_return": round(annual_return, 6),
        "annualised_volatility": round(annual_vol, 6),
        "sharpe_ratio": None if sharpe is None else round(float(sharpe), 4),
        "cumulative_return": round(cumulative, 6),
    }


def volatility_summary(prices: pd.DataFrame, annualise: bool = True) -> dict[str, float]:
    returns = returns_from_prices(prices)
    if returns.empty:
        return {}
    vol = returns.std()
    if annualise:
        vol = vol * np.sqrt(252)
    return {ticker: round(float(value), 6) for ticker, value in vol.items()}


def concentration(weights: dict[str, float]) -> dict[str, float]:
    """Herfindahl-Hirschman index and top-weight concentration."""
    total = sum(abs(v) for v in weights.values())
    if total <= 0:
        return {"hhi": 0.0, "top_weight": 0.0, "effective_holdings": 0.0}
    normalised = {k: abs(v) / total for k, v in weights.items()}
    hhi = sum(w * w for w in normalised.values())
    top = max(normalised.values()) if normalised else 0.0
    return {
        "hhi": round(hhi, 6),
        "top_weight": round(top, 6),
        "effective_holdings": round(1 / hhi, 3) if hhi else 0.0,
    }


def diversification_insights(prices: pd.DataFrame, weights: dict[str, float] | None = None) -> dict:
    corr = correlation_matrix(prices)
    vols = volatility_summary(prices)
    result = {
        "correlation": {
            "tickers": list(corr.columns),
            "matrix": corr.values.tolist(),
        },
        "annualised_volatility": vols,
    }
    if weights:
        result["concentration"] = concentration(weights)
        available = [t for t in weights if t in corr.columns]
        if len(available) > 1:
            pairs: list[float] = []
            for i, a in enumerate(available):
                for b in available[i + 1:]:
                    value = corr.loc[a, b]
                    if not pd.isna(value):
                        pairs.append(float(value))
            result["average_pairwise_correlation"] = round(float(np.mean(pairs)), 4) if pairs else None
    return result


def equal_weight(tickers: Iterable[str]) -> dict[str, float]:
    tickers = list(tickers)
    if not tickers:
        return {}
    weight = 1.0 / len(tickers)
    return {ticker: weight for ticker in tickers}
