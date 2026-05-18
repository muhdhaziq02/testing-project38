from datetime import datetime
from typing import List, Literal

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tsa.statespace.sarimax import SARIMAX
from xgboost import XGBRegressor


class HistoryPoint(BaseModel):
    timestamp: str
    value: float


class ForecastRequest(BaseModel):
    model_name: Literal["ARIMA", "XGBoost", "SARIMAX"]
    metric_type: Literal["price", "demand"]
    product_id: str
    product_name: str
    target_date: str
    horizon: int = Field(ge=1, le=30)
    history: List[HistoryPoint]


class ForecastResponse(BaseModel):
    predicted_value: float
    confidence_score: float
    summary: str
    forecast_points: List[dict]
    model_metrics: dict
    engine: str


app = FastAPI(title="Smart Inventory Forecast Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _to_series(points: List[HistoryPoint]) -> pd.Series:
    ordered = sorted(points, key=lambda point: point.timestamp)
    values = [point.value for point in ordered]
    if len(values) < 1:
        raise HTTPException(status_code=400, detail="At least 1 history point is required.")
    return pd.Series(values, dtype=float)


def _parse_date(value: str) -> datetime | None:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        try:
            return datetime.fromisoformat(value[:10])
        except ValueError:
            return None


def _days_from_last_history_to_target(request: ForecastRequest) -> int | None:
    if not request.history:
        return None

    ordered = sorted(request.history, key=lambda point: point.timestamp)
    last_date = _parse_date(ordered[-1].timestamp)
    target_date = _parse_date(request.target_date)

    if last_date is None or target_date is None:
        return None

    return max(0, (target_date.date() - last_date.date()).days)


def _forecast_fallback(series: pd.Series, horizon: int) -> np.ndarray:
    values = series.to_numpy(dtype=float)

    if len(values) == 1:
        return np.repeat(values[-1], horizon)

    deltas = np.diff(values)
    avg_delta = float(np.mean(deltas)) if len(deltas) else 0.0
    last_value = float(values[-1])
    return np.array([last_value + avg_delta * step for step in range(1, horizon + 1)], dtype=float)


def _forecast_arima(series: pd.Series, horizon: int) -> np.ndarray:
    if len(series) < 4:
        return _forecast_fallback(series, horizon)
    model = ARIMA(series, order=(1, 1, 1))
    fitted = model.fit()
    return fitted.forecast(steps=horizon).to_numpy()


def _forecast_sarimax(series: pd.Series, horizon: int) -> np.ndarray:
    if len(series) < 6:
        return _forecast_fallback(series, horizon)
    seasonal_period = 4 if len(series) >= 8 else 2
    model = SARIMAX(
        series,
        order=(1, 1, 1),
        seasonal_order=(1, 1, 1, seasonal_period),
        enforce_stationarity=False,
        enforce_invertibility=False,
    )
    fitted = model.fit(disp=False)
    return fitted.forecast(steps=horizon).to_numpy()


def _build_xgboost_frame(values: np.ndarray, max_lag: int) -> pd.DataFrame:
    frame = pd.DataFrame({"y": values.astype(float)})

    for lag in range(1, max_lag + 1):
        frame[f"lag_{lag}"] = frame["y"].shift(lag)

    frame["rolling_mean_3"] = frame["y"].shift(1).rolling(window=min(3, max_lag), min_periods=1).mean()
    frame["rolling_mean_5"] = frame["y"].shift(1).rolling(window=min(5, max_lag + 1), min_periods=1).mean()
    frame["rolling_std_3"] = frame["y"].shift(1).rolling(window=min(3, max_lag), min_periods=2).std()
    frame["rolling_min_4"] = frame["y"].shift(1).rolling(window=min(4, max_lag + 1), min_periods=1).min()
    frame["rolling_max_4"] = frame["y"].shift(1).rolling(window=min(4, max_lag + 1), min_periods=1).max()
    frame["delta_1"] = frame["lag_1"] - frame["lag_2"] if max_lag >= 2 else 0.0
    frame["delta_2"] = frame["lag_2"] - frame["lag_3"] if max_lag >= 3 else 0.0
    frame["trend_gap"] = frame["lag_1"] - frame["rolling_mean_3"]
    frame["time_index"] = np.arange(len(frame), dtype=float)

    frame = frame.replace([np.inf, -np.inf], np.nan).bfill().ffill().dropna()
    return frame


def _xgboost_anchor(history: list[float]) -> float:
    last_value = float(history[-1])
    trailing_window = history[-min(4, len(history)) :]
    trailing_mean = float(np.mean(trailing_window))
    trailing_median = float(np.median(trailing_window))
    return 0.55 * last_value + 0.3 * trailing_mean + 0.15 * trailing_median


def _fit_xgboost_model(x_train: pd.DataFrame, y_train: pd.Series, params: dict) -> XGBRegressor:
    model = XGBRegressor(
        objective="reg:squarederror",
        n_estimators=params["n_estimators"],
        learning_rate=params["learning_rate"],
        max_depth=params["max_depth"],
        min_child_weight=params["min_child_weight"],
        subsample=params["subsample"],
        colsample_bytree=params["colsample_bytree"],
        reg_alpha=params["reg_alpha"],
        reg_lambda=params["reg_lambda"],
        n_jobs=1,
        random_state=42,
    )
    model.fit(x_train, y_train)
    return model


def _predict_next_xgboost(model: XGBRegressor, history: list[float], max_lag: int, alpha: float) -> float:
    frame = _build_xgboost_frame(np.array(history, dtype=float), max_lag)
    latest_features = frame.drop(columns=["y"]).iloc[[-1]]
    raw_prediction = float(model.predict(latest_features)[0])
    anchor_prediction = _xgboost_anchor(history)
    blended_prediction = alpha * raw_prediction + (1 - alpha) * anchor_prediction

    lower_bound = min(history[-min(4, len(history)) :]) * 0.92
    upper_bound = max(history[-min(4, len(history)) :]) * 1.08
    return float(np.clip(blended_prediction, lower_bound, upper_bound))


def _score_xgboost_candidate(series: pd.Series, max_lag: int, params: dict, alpha: float) -> float:
    values = series.to_numpy(dtype=float)
    start_index = max(max_lag + 1, len(values) // 2)
    absolute_errors = []

    for end_index in range(start_index, len(values)):
        history = values[:end_index]
        frame = _build_xgboost_frame(history, max_lag)

        if frame.empty or len(frame) < 2:
            continue

        x_train = frame.drop(columns=["y"])
        y_train = frame["y"]
        model = _fit_xgboost_model(x_train, y_train, params)
        prediction = _predict_next_xgboost(model, history.tolist(), max_lag, alpha)
        absolute_errors.append(abs(prediction - values[end_index]))

    if not absolute_errors:
        return float("inf")

    return float(np.mean(absolute_errors))


def _forecast_xgboost(series: pd.Series, horizon: int) -> np.ndarray:
    if len(series) < 5:
        return _forecast_fallback(series, horizon)

    max_lag = min(4, len(series) - 1)
    frame = _build_xgboost_frame(series.to_numpy(dtype=float), max_lag)

    if frame.empty:
        return _forecast_fallback(series, horizon)

    x_train = frame.drop(columns=["y"])
    y_train = frame["y"]

    candidate_params = [
        {
            "n_estimators": 120,
            "learning_rate": 0.04,
            "max_depth": 2,
            "min_child_weight": 2,
            "subsample": 0.85,
            "colsample_bytree": 0.85,
            "reg_alpha": 0.1,
            "reg_lambda": 1.4,
        },
        {
            "n_estimators": 180,
            "learning_rate": 0.035,
            "max_depth": 3,
            "min_child_weight": 2,
            "subsample": 0.9,
            "colsample_bytree": 0.9,
            "reg_alpha": 0.2,
            "reg_lambda": 1.8,
        },
        {
            "n_estimators": 220,
            "learning_rate": 0.03,
            "max_depth": 2,
            "min_child_weight": 3,
            "subsample": 0.88,
            "colsample_bytree": 0.88,
            "reg_alpha": 0.3,
            "reg_lambda": 2.0,
        },
    ]
    blend_alphas = [0.6, 0.75, 0.9]

    best_params = candidate_params[0]
    best_alpha = blend_alphas[0]
    best_score = float("inf")

    for params in candidate_params:
        for alpha in blend_alphas:
            score = _score_xgboost_candidate(series, max_lag, params, alpha)
            if score < best_score:
                best_score = score
                best_params = params
                best_alpha = alpha

    model = _fit_xgboost_model(x_train, y_train, best_params)
    history = list(series.to_numpy(dtype=float))
    predictions = []

    for _ in range(horizon):
        prediction = _predict_next_xgboost(model, history, max_lag, best_alpha)
        predictions.append(prediction)
        history.append(prediction)

    return np.array(predictions, dtype=float)


def _forecast_recent_price_baseline(series: pd.Series, horizon: int) -> np.ndarray:
    values = series.to_numpy(dtype=float)
    last_value = float(values[-1])

    if len(values) < 3:
        return np.repeat(last_value, horizon)

    recent_values = values[-min(6, len(values)) :]
    recent_deltas = np.diff(recent_values)
    median_delta = float(np.median(recent_deltas)) if len(recent_deltas) else 0.0
    mean_delta = float(np.mean(recent_deltas)) if len(recent_deltas) else 0.0
    damped_delta = 0.35 * median_delta + 0.15 * mean_delta

    predictions = []
    for step in range(1, horizon + 1):
        predictions.append(last_value + damped_delta * step)

    return np.array(predictions, dtype=float)


def _price_profile(series: pd.Series) -> dict:
    values = series.to_numpy(dtype=float)

    if len(values) < 2:
        return {
            "range_percent": 0.0,
            "volatility_percent": 0.0,
            "reversal_rate": 0.0,
            "is_volatile": False,
        }

    average_value = max(abs(float(np.mean(values))), 1.0)
    deltas = np.diff(values)
    absolute_deltas = np.abs(deltas)
    range_percent = float(((np.max(values) - np.min(values)) / average_value) * 100)
    volatility_percent = float((np.std(values) / average_value) * 100)
    median_change = max(float(np.median(absolute_deltas)), 0.01)
    spike_count = int(np.sum(absolute_deltas > median_change * 1.8))
    large_move_count = int(np.sum((absolute_deltas / average_value) * 100 >= 6))
    direction_changes = 0

    for index in range(1, len(deltas)):
        if deltas[index] != 0 and deltas[index - 1] != 0 and np.sign(deltas[index]) != np.sign(deltas[index - 1]):
            direction_changes += 1

    reversal_rate = direction_changes / max(len(deltas) - 1, 1)

    return {
        "range_percent": round(range_percent, 2),
        "volatility_percent": round(volatility_percent, 2),
        "reversal_rate": round(float(reversal_rate), 2),
        "spike_count": spike_count,
        "large_move_count": large_move_count,
        "is_volatile": (
            range_percent >= 8
            or volatility_percent >= 5
            or spike_count >= 1
            or large_move_count >= 1
            or reversal_rate >= 0.25
        ),
    }


def _stabilize_price_forecast(
    series: pd.Series,
    raw_values: np.ndarray,
    baseline_values: np.ndarray,
    model_name: str,
    days_until_target: int | None,
) -> np.ndarray:
    values = series.to_numpy(dtype=float)
    last_value = float(values[-1])
    profile = _price_profile(series)

    if model_name == "ARIMA":
        raw_weight = 0.18 if profile["is_volatile"] else 0.32
    elif model_name == "SARIMAX":
        raw_weight = 0.16 if profile["is_volatile"] else 0.3
    else:
        raw_weight = 0.26 if profile["is_volatile"] else 0.38

    blended = raw_weight * raw_values + (1 - raw_weight) * baseline_values

    if len(values) >= 4:
        recent_changes = np.abs(np.diff(values[-min(8, len(values)) :]))
        typical_change = float(np.median(recent_changes)) if len(recent_changes) else 0.0
    else:
        typical_change = 0.0

    horizon_factor = 1 + min((days_until_target or 14) / 60, 1.5)
    max_step_change = max(
        last_value * (0.04 if profile["is_volatile"] else 0.06),
        typical_change * (0.75 if profile["is_volatile"] else 1.15),
        0.5,
    ) * horizon_factor
    lower_bound = max(0, last_value - max_step_change)
    upper_bound = last_value + max_step_change
    return np.clip(blended, lower_bound, upper_bound)


def _forecast_price(series: pd.Series, horizon: int, model_name: str, days_until_target: int | None) -> np.ndarray:
    baseline_values = _forecast_recent_price_baseline(series, horizon)

    try:
        if model_name == "ARIMA":
            raw_values = _forecast_arima(series, horizon)
        elif model_name == "SARIMAX":
            raw_values = _forecast_sarimax(series, horizon)
        else:
            raw_values = _forecast_xgboost(series, horizon)
    except Exception:
        raw_values = baseline_values

    return _stabilize_price_forecast(series, raw_values, baseline_values, model_name, days_until_target)


def _demand_profile(series: pd.Series) -> dict:
    values = series.to_numpy(dtype=float)

    if len(values) < 2:
        return {
            "baseline": float(values[-1]) if len(values) else 0.0,
            "is_recent_spike": False,
            "is_volatile": False,
            "typical_change": 1.0,
        }

    recent_values = values[-min(8, len(values)) :]
    median_demand = float(np.median(recent_values))
    mean_demand = float(np.mean(recent_values))
    deltas = np.abs(np.diff(recent_values))
    typical_change = max(float(np.median(deltas)) if len(deltas) else 0.0, 1.0)
    baseline = 0.7 * median_demand + 0.3 * mean_demand
    last_value = float(values[-1])

    return {
        "baseline": max(0.0, baseline),
        "is_recent_spike": median_demand > 0 and last_value >= median_demand * 2.5 and last_value - median_demand >= 3,
        "is_volatile": float(np.std(recent_values)) > max(mean_demand * 0.65, 2.0),
        "typical_change": typical_change,
    }


def _stabilize_demand_forecast(series: pd.Series, raw_values: np.ndarray, model_name: str) -> np.ndarray:
    values = series.to_numpy(dtype=float)
    profile = _demand_profile(series)
    baseline_values = np.repeat(profile["baseline"], len(raw_values))

    if model_name == "ARIMA":
        raw_weight = 0.16
    elif model_name == "SARIMAX":
        raw_weight = 0.2
    else:
        raw_weight = 0.28

    if profile["is_recent_spike"]:
        raw_weight *= 0.45
    elif profile["is_volatile"]:
        raw_weight *= 0.7

    blended = raw_weight * raw_values + (1 - raw_weight) * baseline_values

    recent_values = values[-min(8, len(values)) :]
    median_demand = float(np.median(recent_values))
    max_expected = max(
        median_demand + profile["typical_change"] * (2.0 if profile["is_recent_spike"] else 3.0),
        profile["baseline"] * (2.2 if profile["is_recent_spike"] else 3.0),
        1.0,
    )

    if not profile["is_recent_spike"]:
        max_expected = max(max_expected, float(np.max(recent_values)) * 1.05)

    return np.clip(blended, 0, max_expected)


def _forecast_demand(series: pd.Series, horizon: int, model_name: str) -> np.ndarray:
    try:
        if model_name == "ARIMA":
            raw_values = _forecast_arima(series, horizon)
        elif model_name == "SARIMAX":
            raw_values = _forecast_sarimax(series, horizon)
        else:
            raw_values = _forecast_xgboost(series, horizon)
    except Exception:
        raw_values = _forecast_fallback(series, horizon)

    return _stabilize_demand_forecast(series, raw_values, model_name)


def _build_response(request: ForecastRequest, values: np.ndarray) -> ForecastResponse:
    cleaned = np.maximum(values, 0)
    forecast_points = [
        {
            "period": request.target_date if index == 0 else f"T+{index + 1}",
            "value": round(float(value), 2),
        }
        for index, value in enumerate(cleaned)
    ]
    predicted_value = round(float(forecast_points[-1]["value"]), 2)
    confidence = round(min(0.97, 0.72 + len(request.history) * 0.01), 2)

    return ForecastResponse(
        predicted_value=predicted_value,
        confidence_score=confidence,
        summary=(
            f"{request.model_name} forecast for {request.product_name} "
            f"expects {request.metric_type} around {predicted_value} on {request.target_date}."
        ),
        forecast_points=forecast_points,
        model_metrics={
            "history_points": len(request.history),
            "target_date": request.target_date,
            "horizon": request.horizon,
            "mean_forecast": round(float(np.mean(cleaned)), 2),
            "price_stabilized": request.metric_type == "price",
        },
        engine="python-service",
    )


@app.get("/health")
def healthcheck():
    return {"status": "ok"}


@app.post("/forecast", response_model=ForecastResponse)
def forecast(request: ForecastRequest):
    try:
        series = _to_series(request.history)

        if request.metric_type == "price":
            values = _forecast_price(series, request.horizon, request.model_name, _days_from_last_history_to_target(request))
        elif request.metric_type == "demand":
            values = _forecast_demand(series, request.horizon, request.model_name)
        elif request.model_name == "ARIMA":
            values = _forecast_arima(series, request.horizon)
        elif request.model_name == "SARIMAX":
            values = _forecast_sarimax(series, request.horizon)
        else:
            values = _forecast_xgboost(series, request.horizon)

        return _build_response(request, values)
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=str(error)) from error
