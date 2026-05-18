import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  listForecastRuns,
  listOrdersForStaff,
  listProductUpdateHistoryEntries,
  listProducts,
  saveForecastRun,
} from '../lib/supabaseApi';
import { checkForecastServiceHealth, requestForecast } from '../lib/forecastingService';

function toDateOnly(value) {
  return String(value).slice(0, 10);
}

function formatMetricValue(metricType, value) {
  if (value == null) {
    return '-';
  }

  return metricType === 'price' ? `RM ${Number(value).toFixed(2)}` : `${Math.max(0, Math.ceil(Number(value)))} units`;
}

function getMetricLabel(metricType) {
  return metricType === 'price' ? 'Price' : 'Stock Need';
}

function buildStockNeedForecast(forecast, product, targetDate) {
  const forecastedRequirement = Math.max(0, Math.ceil(Number(forecast.predictedValue || 0)));
  const currentStock = Math.max(0, Math.floor(Number(product?.current_stock || 0)));
  const reorderLevel = Math.max(0, Math.floor(Number(product?.reorder_level || 0)));
  const targetStockAfterDemand = currentStock - forecastedRequirement;
  const unitsToAdd = Math.max(0, forecastedRequirement + reorderLevel - currentStock);
  const stockEnough = unitsToAdd === 0;

  return {
    ...forecast,
    predictedValue: unitsToAdd,
    forecastPoints: (forecast.forecastPoints || []).map((point, index) => ({
      ...point,
      value: index === 0 ? unitsToAdd : Math.max(0, Math.ceil(Number(point.value || 0)) + reorderLevel - currentStock),
    })),
    summary: stockEnough
      ? `Current stock is enough for ${targetDate}. Forecasted demand is ${forecastedRequirement} units, current stock is ${currentStock} units, and reorder level is ${reorderLevel} units.`
      : `Add ${unitsToAdd} units before ${targetDate}. Forecasted demand is ${forecastedRequirement} units and stock would fall to ${targetStockAfterDemand} units, below the reorder level of ${reorderLevel}.`,
    stockAdvice: {
      stockEnough,
      unitsToAdd,
      currentStock,
      reorderLevel,
      forecastedRequirement,
      targetStockAfterDemand,
      targetDate,
    },
    modelMetrics: {
      ...(forecast.modelMetrics || {}),
      current_stock: currentStock,
      reorder_level: reorderLevel,
      forecasted_stock_requirement: forecastedRequirement,
      recommended_stock_to_add: unitsToAdd,
      projected_stock_after_forecasted_demand: targetStockAfterDemand,
      stock_enough: stockEnough,
    },
  };
}

function calculatePredictionAccuracy(actualValue, predictedValue) {
  if (actualValue == null || predictedValue == null) {
    return null;
  }

  const actual = Number(actualValue);
  const predicted = Number(predictedValue);

  if (!Number.isFinite(actual) || !Number.isFinite(predicted)) {
    return null;
  }

  if (actual === 0) {
    return predicted === 0 ? 100 : 0;
  }

  const percentageError = (Math.abs(actual - predicted) / Math.abs(actual)) * 100;
  return Number(Math.max(0, 100 - percentageError).toFixed(2));
}

function average(values) {
  if (!values.length) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function standardDeviation(values) {
  if (values.length < 2) {
    return 0;
  }

  const mean = average(values);
  const variance = average(values.map((value) => (value - mean) ** 2));
  return Math.sqrt(variance);
}

function detectSeasonality(values) {
  if (values.length < 8) {
    return false;
  }

  const adjacentError = average(values.slice(1).map((value, index) => Math.abs(value - values[index])));
  const lagFourError = average(values.slice(4).map((value, index) => Math.abs(value - values[index])));

  return lagFourError > 0 && adjacentError > 0 && lagFourError < adjacentError * 0.82;
}

function clamp(value, minValue, maxValue) {
  return Math.min(Math.max(value, minValue), maxValue);
}

function getSeriesProfile(values) {
  if (values.length < 2) {
    return {
      rangePercent: 0,
      volatilityPercent: 0,
      spikeCount: 0,
      directionChanges: 0,
      reversalRate: 0,
      trendStrength: 0,
      hasSeasonality: false,
      hasVolatilePrice: false,
    };
  }

  const deltas = values.slice(1).map((value, index) => value - values[index]);
  const absoluteDeltas = deltas.map((value) => Math.abs(value));
  const avgValue = Math.max(Math.abs(average(values)), 1);
  const volatilityPercent = (standardDeviation(values) / avgValue) * 100;
  const rangePercent = ((Math.max(...values) - Math.min(...values)) / avgValue) * 100;
  const medianChange = Math.max(median(absoluteDeltas), 0.01);
  const spikeCount = absoluteDeltas.filter((value) => value > medianChange * 1.8).length;
  const largeMoveCount = absoluteDeltas.filter((value) => (value / avgValue) * 100 >= 6).length;
  const directionChanges = deltas
    .slice(1)
    .filter((value, index) => value !== 0 && deltas[index] !== 0 && Math.sign(value) !== Math.sign(deltas[index])).length;
  const reversalRate = deltas.length > 1 ? directionChanges / (deltas.length - 1) : 0;
  const trendStrength = Math.abs(values[values.length - 1] - values[0]) / avgValue;
  const hasSeasonality = detectSeasonality(values);
  const hasVolatilePrice =
    rangePercent >= 8 || volatilityPercent >= 5 || spikeCount >= 1 || largeMoveCount >= 1 || reversalRate >= 0.25;

  return {
    rangePercent,
    volatilityPercent,
    spikeCount,
    directionChanges,
    reversalRate,
    trendStrength,
    hasSeasonality,
    hasVolatilePrice,
  };
}

function predictWithLocalModel(history, modelName, metricType) {
  const lastValue = history[history.length - 1] || 0;

  if (history.length < 2) {
    return lastValue;
  }

  const profile = getSeriesProfile(history);
  const deltas = history.slice(1).map((value, index) => value - history[index]);
  const recentValues = history.slice(-Math.min(6, history.length));
  const recentDeltas = recentValues.slice(1).map((value, index) => value - recentValues[index]);
  const trend = 0.35 * median(recentDeltas) + 0.15 * average(recentDeltas);
  const seasonalWindow = history.slice(-4);
  const seasonalAdjustment =
    seasonalWindow.length >= 4 ? seasonalWindow[0] - average(seasonalWindow) : 0;

  if (metricType === 'price') {
    const typicalChange = median(deltas.map((value) => Math.abs(value)));
    const maxChange = Math.max(lastValue * 0.08, typicalChange * 1.25, 0.5);
    const lowerBound = Math.max(0, lastValue - maxChange);
    const upperBound = lastValue + maxChange;

    if (modelName === 'SARIMAX' && profile.hasSeasonality) {
      return clamp(lastValue + trend * 0.45 + seasonalAdjustment * 0.35, lowerBound, upperBound);
    }

    if (modelName === 'SARIMAX') {
      return clamp(lastValue + trend * 0.35 + seasonalAdjustment * 0.2, lowerBound, upperBound);
    }

    if (modelName === 'XGBoost') {
      const recentAverage = average(recentValues);
      const reversion = (recentAverage - lastValue) * 0.35;
      return clamp(lastValue + reversion + trend * 0.2, lowerBound, upperBound);
    }

    return clamp(lastValue + trend * 0.45, lowerBound, upperBound);
  }

  const recentDemand = history.slice(-Math.min(8, history.length));
  const demandMedian = median(recentDemand);
  const demandMean = average(recentDemand);
  const demandBaseline = Math.max(0, demandMedian * 0.7 + demandMean * 0.3);
  const demandChanges = recentDemand.slice(1).map((value, index) => Math.abs(value - recentDemand[index]));
  const typicalDemandChange = Math.max(median(demandChanges), 1);
  const isRecentSpike = demandMedian > 0 && lastValue >= demandMedian * 2.5 && lastValue - demandMedian >= 3;
  const isVolatileDemand = standardDeviation(recentDemand) > Math.max(demandMean * 0.65, 2);
  let rawPrediction = lastValue + average(deltas.slice(-Math.min(4, deltas.length)));

  if (modelName === 'SARIMAX' && profile.hasSeasonality) {
    rawPrediction = lastValue + trend + seasonalAdjustment;
  } else if (modelName === 'SARIMAX') {
    rawPrediction = lastValue + trend * 0.7 + seasonalAdjustment * 0.25;
  } else if (modelName === 'XGBoost') {
    const recentAverage = average(history.slice(-Math.min(4, history.length)));
    rawPrediction = lastValue * 0.45 + recentAverage * 0.4 + average(deltas.slice(-3)) * 0.15;
  }

  let rawWeight = modelName === 'XGBoost' ? 0.28 : modelName === 'SARIMAX' ? 0.2 : 0.16;

  if (isRecentSpike) {
    rawWeight *= 0.45;
  } else if (isVolatileDemand) {
    rawWeight *= 0.7;
  }

  const maxExpected = Math.max(
    demandMedian + typicalDemandChange * (isRecentSpike ? 2 : 3),
    demandBaseline * (isRecentSpike ? 2.2 : 3),
    isRecentSpike ? demandBaseline + 1 : Math.max(...recentDemand) * 1.05,
    1,
  );

  return clamp(rawPrediction * rawWeight + demandBaseline * (1 - rawWeight), 0, maxExpected);
}

function backtestModel(values, modelName, metricType) {
  if (values.length < 3) {
    return null;
  }

  const startIndex = Math.max(2, Math.floor(values.length * 0.4));
  const errors = [];
  const accuracies = [];

  for (let index = startIndex; index < values.length; index += 1) {
    const history = values.slice(0, index);
    const actual = values[index];
    const predicted = predictWithLocalModel(history, modelName, metricType);
    const error = Math.abs(actual - predicted);
    errors.push(error);
    accuracies.push(calculatePredictionAccuracy(actual, predicted) || 0);
  }

  return {
    model: modelName,
    mae: average(errors),
    accuracy: average(accuracies),
  };
}

function chooseBacktestedModel(scores, metricType, profile) {
  const validScores = scores.filter(Boolean).sort((left, right) => {
    if (right.accuracy !== left.accuracy) {
      return right.accuracy - left.accuracy;
    }
    return left.mae - right.mae;
  });

  if (!validScores.length) {
    return metricType === 'price' ? 'ARIMA' : 'XGBoost';
  }

  const best = validScores[0];
  const arima = validScores.find((score) => score.model === 'ARIMA');
  const sarimax = validScores.find((score) => score.model === 'SARIMAX');
  const trueTieTolerance = 0.1;

  if (
    metricType === 'price' &&
    arima &&
    best.model !== 'ARIMA' &&
    best.accuracy - arima.accuracy <= trueTieTolerance &&
    !profile.hasSeasonality
  ) {
    return 'ARIMA';
  }

  if (
    profile.hasSeasonality &&
    sarimax &&
    best.model !== 'SARIMAX' &&
    best.accuracy - sarimax.accuracy <= trueTieTolerance
  ) {
    return 'SARIMAX';
  }

  return best.model;
}

function buildModelSuggestion(series, metricType) {
  const values = series.map((point) => Number(point.value)).filter((value) => Number.isFinite(value));
  const historyCount = values.length;

  if (historyCount < 2) {
    return {
      model: 'ARIMA',
      reasons: [
        'Only a small amount of history is available, so the safest choice is a simple trend-based model.',
        'Add more price updates or approved orders to make model comparison more reliable.',
      ],
    };
  }

  const profile = getSeriesProfile(values);
  const scores = ['ARIMA', 'SARIMAX', 'XGBoost'].map((modelName) => backtestModel(values, modelName, metricType));
  const suggestedModel = chooseBacktestedModel(scores, metricType, profile);
  const suggestedScore = scores.find((score) => score?.model === suggestedModel);
  const validScores = scores.filter(Boolean).sort((left, right) => right.accuracy - left.accuracy);
  const bestAccuracy = validScores[0]?.accuracy || 0;
  const tiedModels = validScores
    .filter((score) => Math.abs(score.accuracy - bestAccuracy) <= 0.1)
    .map((score) => score.model);
  const isTie = tiedModels.length > 1;
  const scoreSummary = scores
    .filter(Boolean)
    .map((score) => `${score.model}: ${score.accuracy.toFixed(1)}%`)
    .join(' | ');

  if (metricType === 'price') {
    return {
      model: suggestedModel,
      reasons: [
        `Walk-forward check on this price history: ${scoreSummary}.`,
        isTie
          ? `${tiedModels.join(', ')} are effectively tied. ARIMA is shown because it is the simplest conservative choice for short-term price when the app uses the latest recorded price baseline.`
          : profile.hasVolatilePrice
            ? `The price range is about ${profile.rangePercent.toFixed(1)}%, with ${profile.directionChanges} direction change${profile.directionChanges === 1 ? '' : 's'}, so the app treats it as volatile.`
            : 'The price history is relatively smooth, so ARIMA can be suitable when its backtest score is close to the best model.',
      ],
    };
  }

  return {
    model: suggestedModel,
    reasons: [
      `Walk-forward check on this stock-need history: ${scoreSummary}.`,
      suggestedScore?.accuracy < 55
        ? 'All models are weak for this product because stock need has sudden spikes or drops. Add more approved orders over time, or treat this as a low-confidence forecast.'
        : isTie
        ? `${tiedModels.join(', ')} are effectively tied on this history, so the app uses the simplest suitable model as the recommendation.`
        : profile.hasSeasonality
          ? 'Stock need shows a repeating pattern, so SARIMAX can be suitable when its backtest score is close to the best model.'
          : 'Stock need does not show a strong repeated seasonal cycle, so the suggestion is based mainly on recent backtest accuracy.',
    ],
  };
}

function ForecastTrendChart({ metricType, trainingHistory, forecastPoints, actualValue, targetDate, stockAdvice }) {
  const predictedPoint = forecastPoints[0] || null;
  const isStockNeed = metricType === 'demand' && stockAdvice;
  const actualPoint =
    actualValue == null
      ? null
      : {
          label: targetDate || predictedPoint?.period || 'Actual',
          value: Number(actualValue),
        };

  const actualLinePoints = isStockNeed
    ? [
        { label: 'Current stock', value: Number(stockAdvice.currentStock || 0) },
        { label: 'After adding stock', value: Number(stockAdvice.currentStock || 0) + Number(stockAdvice.unitsToAdd || 0) },
      ]
    : [
        ...trainingHistory.map((point) => ({
          label: point.timestamp,
          value: Number(point.value),
        })),
        ...(actualPoint ? [actualPoint] : []),
      ];

  const stockNeedMarkers = isStockNeed
    ? [
        { label: 'Reorder level', value: Number(stockAdvice.reorderLevel || 0), color: '#f59e0b' },
        { label: 'Predicted demand', value: Number(stockAdvice.forecastedRequirement || 0), color: '#2563eb' },
        { label: 'Stock to add', value: Number(stockAdvice.unitsToAdd || 0), color: '#dc2626' },
      ]
    : [];

  const chartSlots = actualLinePoints.length
    ? actualLinePoints
    : predictedPoint
      ? [{ label: predictedPoint.period, value: Number(predictedPoint.value) }]
      : [];

  if (!chartSlots.length) {
    return null;
  }

  const width = 640;
  const height = 240;
  const padding = { top: 18, right: 18, bottom: 42, left: 52 };
  const values = [
    ...actualLinePoints.map((point) => point.value),
    ...(isStockNeed ? stockNeedMarkers.map((point) => point.value) : []),
    ...(!isStockNeed && predictedPoint ? [Number(predictedPoint.value)] : []),
  ];
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const range = maxValue - minValue || Math.max(maxValue * 0.1, 1);
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const getX = (index) =>
    padding.left + (chartSlots.length === 1 ? chartWidth / 2 : (index / (chartSlots.length - 1)) * chartWidth);
  const getY = (value) => padding.top + ((maxValue - value) / range) * chartHeight;

  const actualLinePath = actualLinePoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${getX(index)} ${getY(point.value)}`)
    .join(' ');

  const targetIndex = actualPoint ? actualLinePoints.length - 1 : chartSlots.length - 1;
  const targetX = predictedPoint ? getX(targetIndex) : null;
  const predictedY = predictedPoint ? getY(Number(predictedPoint.value)) : null;
  const actualY = actualPoint ? getY(actualPoint.value) : null;

  const yTicks = Array.from({ length: 4 }, (_, index) => {
    const ratio = index / 3;
    const value = maxValue - range * ratio;
    return {
      value,
      y: padding.top + chartHeight * ratio,
    };
  });

  return (
    <Box>
      <Box
        sx={{
          mb: 2,
          display: 'flex',
          gap: 2,
          flexWrap: 'wrap',
          color: 'text.secondary',
          fontSize: 13,
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <Box sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: '#64748b' }} />
          <Typography variant="caption">{isStockNeed ? 'Stock level' : 'Actual values'}</Typography>
        </Stack>
        <Stack direction="row" spacing={1} alignItems="center">
          <Box sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: '#16a34a' }} />
          <Typography variant="caption">{isStockNeed ? 'Reorder / demand guides' : 'Actual value'}</Typography>
        </Stack>
        <Stack direction="row" spacing={1} alignItems="center">
          <Box sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: '#dc2626' }} />
          <Typography variant="caption">{isStockNeed ? 'Stock to add' : 'Predicted target'}</Typography>
        </Stack>
      </Box>

      <Box sx={{ width: '100%', overflowX: 'auto' }}>
        <Box sx={{ minWidth: 560 }}>
          <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="260" role="img" aria-label="Forecast trend chart">
            <rect x="0" y="0" width={width} height={height} rx="18" fill="#f8fbff" />

            {yTicks.map((tick, index) => (
              <g key={index}>
                <line
                  x1={padding.left}
                  y1={tick.y}
                  x2={width - padding.right}
                  y2={tick.y}
                  stroke="#d9e2ef"
                  strokeDasharray="4 6"
                />
                <text x={padding.left - 10} y={tick.y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                  {metricType === 'price' ? Number(tick.value).toFixed(0) : Number(tick.value).toFixed(1)}
                </text>
              </g>
            ))}

            {targetX != null && (
              <line
                x1={targetX}
                y1={padding.top}
                x2={targetX}
                y2={height - padding.bottom}
                stroke="#93c5fd"
                strokeDasharray="6 6"
              />
            )}

            {actualLinePath && (
              <path d={actualLinePath} fill="none" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            )}

            {actualLinePoints.map((point, index) => {
              const isTargetActual = actualPoint && index === actualLinePoints.length - 1;
              return (
              <g key={`${point.label}-${index}`}>
                <circle
                  cx={getX(index)}
                  cy={getY(point.value)}
                  r={isTargetActual ? 6 : 4.5}
                  fill={isTargetActual ? '#16a34a' : '#64748b'}
                  stroke="#ffffff"
                  strokeWidth="2"
                />
                <text
                  x={getX(index)}
                  y={height - 14}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#64748b"
                >
                  {point.label}
                </text>
              </g>
              );
            })}

            {isStockNeed && stockNeedMarkers.map((marker, index) => {
              const y = getY(marker.value);
              return (
                <g key={marker.label}>
                  <line
                    x1={padding.left}
                    y1={y}
                    x2={width - padding.right}
                    y2={y}
                    stroke={marker.color}
                    strokeDasharray={index === 0 ? '8 6' : '3 7'}
                    strokeWidth={index === 2 ? 3 : 2}
                    opacity="0.82"
                  />
                  <text
                    x={width - padding.right - 120}
                    y={Math.max(y - 8, padding.top + 12)}
                    fontSize="11"
                    fill={marker.color}
                    fontWeight="700"
                  >
                    {marker.label}: {Math.max(0, Math.ceil(marker.value))}
                  </text>
                </g>
              );
            })}

            {!isStockNeed && targetX != null && predictedY != null && actualY != null && (
              <line x1={targetX} y1={actualY} x2={targetX} y2={predictedY} stroke="#f59e0b" strokeWidth="3" />
            )}

            {!isStockNeed && targetX != null && predictedY != null && (
              <g>
                <circle cx={targetX} cy={predictedY} r="6.5" fill="#dc2626" stroke="#ffffff" strokeWidth="2" />
                <text
                  x={Math.min(targetX + 10, width - padding.right - 72)}
                  y={Math.max(predictedY - 10, padding.top + 12)}
                  fontSize="11"
                  fill="#991b1b"
                  fontWeight="700"
                >
                  Predicted
                </text>
              </g>
            )}
          </svg>
        </Box>
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2 }}>
        <Box
          sx={{
            flex: 1,
            p: 1.5,
            borderRadius: 3,
            bgcolor: '#f8fafc',
            border: '1px solid rgba(148,163,184,0.2)',
          }}
        >
          <Typography variant="caption" color="text.secondary">
            {isStockNeed ? 'Predicted demand' : 'Last training value'}
          </Typography>
          <Typography sx={{ fontWeight: 700 }}>
            {formatMetricValue(metricType, isStockNeed ? stockAdvice.forecastedRequirement : trainingHistory.at(-1)?.value)}
          </Typography>
        </Box>
        <Box
          sx={{
            flex: 1,
            p: 1.5,
            borderRadius: 3,
            bgcolor: '#eff6ff',
            border: '1px solid rgba(37,99,235,0.18)',
          }}
        >
          <Typography variant="caption" color="text.secondary">
            {isStockNeed ? 'Current stock' : 'Actual value'}
          </Typography>
          <Typography sx={{ fontWeight: 700 }}>
            {formatMetricValue(metricType, isStockNeed ? stockAdvice.currentStock : actualValue)}
          </Typography>
        </Box>
        <Box
          sx={{
            flex: 1,
            p: 1.5,
            borderRadius: 3,
            bgcolor: '#fef2f2',
            border: '1px solid rgba(220,38,38,0.18)',
          }}
        >
          <Typography variant="caption" color="text.secondary">
            {isStockNeed ? 'Recommended stock to add' : 'Predicted target value'}
          </Typography>
          <Typography sx={{ fontWeight: 700 }}>{formatMetricValue(metricType, forecastPoints[0]?.value)}</Typography>
        </Box>
      </Stack>
    </Box>
  );
}

function buildPriceSeries(productId, productUpdateHistory) {
  const latestByDate = new Map();

  productUpdateHistory
    .filter((row) => row.product_id === productId)
    .sort((left, right) => new Date(left.created_at) - new Date(right.created_at))
    .forEach((row) => {
      latestByDate.set(toDateOnly(row.created_at), Number(row.new_unit_price));
    });

  return Array.from(latestByDate.entries())
    .map(([timestamp, value]) => ({ timestamp, value }))
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function buildDemandSeries(productId, orders) {
  const quantityByDate = new Map();

  orders.filter((order) => order.status === 'approved').forEach((order) => {
    (order.order_items || [])
      .filter((item) => item.product_id === productId)
      .forEach((item) => {
        const timestamp = toDateOnly(order.created_at);
        quantityByDate.set(timestamp, (quantityByDate.get(timestamp) || 0) + Number(item.quantity || 0));
      });
  });

  return Array.from(quantityByDate.entries())
    .map(([timestamp, value]) => ({ timestamp, value }))
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function getForecastContext(series, targetDate, metricType) {
  if (!targetDate) {
    return { trainingHistory: [], actualPoint: null };
  }

  const trainingHistory = series.filter((point) => point.timestamp < targetDate).slice(-10);
  const latestKnownDate = series.at(-1)?.timestamp || null;
  const actualPoint =
    metricType === 'price' && latestKnownDate && targetDate <= latestKnownDate
      ? [...series].reverse().find((point) => point.timestamp <= targetDate) || null
      : series.find((point) => point.timestamp === targetDate) || null;

  return { trainingHistory, actualPoint };
}

function ForecastingModule({ profile, onOpenPriceComparison }) {
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [productUpdateHistory, setProductUpdateHistory] = useState([]);
  const [savedForecasts, setSavedForecasts] = useState([]);
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });
  const [result, setResult] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [backendHealthy, setBackendHealthy] = useState(false);
  const [form, setForm] = useState({
    productId: '',
    modelName: 'ARIMA',
    metricType: 'demand',
    targetDate: '',
  });

  useEffect(() => {
    const loadData = async () => {
      try {
        const [nextProducts, nextOrders, nextProductHistory, nextSavedForecasts] = await Promise.all([
          listProducts(),
          listOrdersForStaff(),
          listProductUpdateHistoryEntries(),
          listForecastRuns(),
        ]);
        setProducts(nextProducts);
        setOrders(nextOrders);
        setProductUpdateHistory(nextProductHistory);
        setSavedForecasts(nextSavedForecasts);
      } catch (error) {
        setFeedback({ type: 'error', message: error.message });
      }
    };

    loadData();
  }, []);

  useEffect(() => {
    let active = true;

    const loadHealth = async () => {
      const healthy = await checkForecastServiceHealth();
      if (active) {
        setBackendHealthy(healthy);
      }
    };

    loadHealth();
    return () => {
      active = false;
    };
  }, []);

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === form.productId) || null,
    [form.productId, products],
  );

  const metricSeries = useMemo(() => {
    if (!form.productId) {
      return [];
    }

    if (form.metricType === 'price') {
      return buildPriceSeries(form.productId, productUpdateHistory);
    }

    return buildDemandSeries(form.productId, orders);
  }, [form.metricType, form.productId, orders, productUpdateHistory]);

  const availableBacktestDates = useMemo(
    () => metricSeries.filter((_, index) => index >= 1).map((point) => point.timestamp),
    [metricSeries],
  );

  const forecastContext = useMemo(
    () => getForecastContext(metricSeries, form.targetDate, form.metricType),
    [metricSeries, form.metricType, form.targetDate],
  );

  const modelSuggestion = useMemo(
    () => (form.productId ? buildModelSuggestion(metricSeries, form.metricType) : null),
    [form.metricType, form.productId, metricSeries],
  );

  useEffect(() => {
    setResult(null);
  }, [form.productId, form.metricType, form.modelName, form.targetDate]);

  useEffect(() => {
    setForm((previous) => {
      if (!previous.productId) {
        return previous.targetDate ? { ...previous, targetDate: '' } : previous;
      }

      if (previous.targetDate && forecastContext.trainingHistory.length >= 1) {
        return previous;
      }

      const defaultTargetDate = availableBacktestDates[availableBacktestDates.length - 1] || '';
      return previous.targetDate === defaultTargetDate
        ? previous
        : {
            ...previous,
            targetDate: defaultTargetDate,
          };
    });
  }, [availableBacktestDates, forecastContext.trainingHistory.length]);

  const handleGenerate = async () => {
    if (!form.productId) {
      setFeedback({ type: 'warning', message: 'Select a product first.' });
      return;
    }

    if (!form.targetDate) {
      setFeedback({ type: 'warning', message: 'Choose a forecast target date first.' });
      return;
    }

    if (forecastContext.trainingHistory.length < 1) {
      setFeedback({
        type: 'warning',
        message: 'At least 1 earlier history point is required before the selected date.',
      });
      return;
    }

    try {
      setGenerating(true);
      const forecast = await requestForecast({
        history: forecastContext.trainingHistory,
        modelName: form.modelName,
        metricType: form.metricType,
        productId: form.productId,
        productName: selectedProduct?.product_name || 'Unknown product',
        targetDate: form.targetDate,
      });

      const displayForecast =
        form.metricType === 'demand' ? buildStockNeedForecast(forecast, selectedProduct, form.targetDate) : forecast;
      const actualValue = forecastContext.actualPoint?.value ?? null;
      const actualStockToAdd =
        form.metricType === 'demand' && actualValue != null
          ? Math.max(0, Math.ceil(Number(actualValue) - Number(selectedProduct?.current_stock || 0)))
          : actualValue;
      const accuracy = calculatePredictionAccuracy(actualStockToAdd, displayForecast.predictedValue);

      setBackendHealthy(forecast.backendConnected);
      setResult({
        ...displayForecast,
        targetDate: form.targetDate,
        actualValue: actualStockToAdd,
        actualRequirement: actualValue,
        accuracy,
        trainingHistory: forecastContext.trainingHistory,
      });
      setFeedback({
        type: forecast.backendConnected ? 'success' : 'warning',
        message: forecast.backendConnected
          ? `${form.modelName} forecast generated from the backend Python service.`
          : `${form.modelName} preview generated locally. Connect REACT_APP_FORECAST_API_URL for production-grade forecasting.`,
      });
    } catch (error) {
      if (error.message?.includes('Could not reach the forecasting service')) {
        setBackendHealthy(false);
      }
      setFeedback({ type: 'error', message: error.message });
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!result) {
      return;
    }

    try {
      await saveForecastRun({
        product_id: form.productId,
        model_name: form.modelName,
        metric_type: form.metricType,
        train_start_date: result.trainingHistory[0]?.timestamp || null,
        train_end_date: result.trainingHistory[result.trainingHistory.length - 1]?.timestamp || null,
        forecast_start_date: form.targetDate,
        forecast_end_date: form.targetDate,
        predicted_value: result.predictedValue,
        confidence_score: result.confidenceScore,
        model_metrics: {
          ...result.modelMetrics,
          actual_value: result.actualValue,
          accuracy_percentage: result.accuracy,
          training_points: result.trainingHistory.length,
        },
        forecast_points: result.forecastPoints,
        created_by: profile.id,
      });
      const nextHistory = await listForecastRuns();
      setSavedForecasts(nextHistory);
      setFeedback({ type: 'success', message: 'Forecast saved successfully.' });
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            spacing={2}
            alignItems={{ xs: 'flex-start', md: 'center' }}
          >
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
                Price and Stock Need Forecasting
              </Typography>
            </Box>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Button variant="outlined" onClick={onOpenPriceComparison}>
                Compare Product Price
              </Button>
              <Chip
                label={backendHealthy ? 'Backend Connected' : 'Preview Mode'}
                color={backendHealthy ? 'success' : 'warning'}
              />
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {feedback.message && <Alert severity={feedback.type}>{feedback.message}</Alert>}

      <Card>
        <CardContent>
          <Grid container spacing={2}>
            <Grid item xs={12} md={3}>
              <TextField
                select
                fullWidth
                label="Product"
                value={form.productId}
                onChange={(event) => setForm((previous) => ({ ...previous, productId: event.target.value }))}
              >
                {products.map((product) => (
                  <MenuItem key={product.id} value={product.id}>
                    {product.product_name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                select
                fullWidth
                label="Model"
                value={form.modelName}
                onChange={(event) => setForm((previous) => ({ ...previous, modelName: event.target.value }))}
              >
                <MenuItem value="ARIMA">ARIMA</MenuItem>
                <MenuItem value="XGBoost">XGBoost</MenuItem>
                <MenuItem value="SARIMAX">SARIMAX</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                select
                fullWidth
                label="Metric Type"
                value={form.metricType}
                onChange={(event) => setForm((previous) => ({ ...previous, metricType: event.target.value }))}
              >
                <MenuItem value="demand">Stock Need</MenuItem>
                <MenuItem value="price">Price</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                type="date"
                fullWidth
                label="Forecast Date"
                value={form.targetDate}
                onChange={(event) => setForm((previous) => ({ ...previous, targetDate: event.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          </Grid>

          <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
            <Button variant="contained" onClick={handleGenerate}>
              {generating ? 'Generating...' : 'Generate Forecast'}
            </Button>
            <Button variant="outlined" onClick={handleSave} disabled={!result}>
              Save Forecast
            </Button>
          </Stack>

          {form.productId && (
            <Stack spacing={1.5} sx={{ mt: 2 }}>
              <Typography variant="body2" color="text.secondary">
                Available history dates: {metricSeries.length}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Actual {getMetricLabel(form.metricType).toLowerCase()} on selected date:{' '}
                {forecastContext.actualPoint
                  ? form.metricType === 'price'
                    ? `RM ${Number(forecastContext.actualPoint.value).toFixed(2)}`
                    : `${Math.max(0, Math.ceil(Number(forecastContext.actualPoint.value)))} units`
                  : 'No recorded value for that date yet'}
              </Typography>
              {modelSuggestion && (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2,
                    bgcolor: '#f8fafc',
                    border: '1px solid rgba(148,163,184,0.25)',
                  }}
                >
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    spacing={1.5}
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                  >
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                          Suggested model: {modelSuggestion.model}
                        </Typography>
                      </Stack>
                      <Stack spacing={0.5}>
                        {modelSuggestion.reasons.map((reason) => (
                          <Typography key={reason} variant="body2" color="text.secondary">
                            {reason}
                          </Typography>
                        ))}
                      </Stack>
                    </Box>
                    <Button
                      variant={form.modelName === modelSuggestion.model ? 'contained' : 'outlined'}
                      size="small"
                      onClick={() => setForm((previous) => ({ ...previous, modelName: modelSuggestion.model }))}
                    >
                      Use {modelSuggestion.model}
                    </Button>
                  </Stack>
                </Box>
              )}
            </Stack>
          )}
        </CardContent>
      </Card>

      {result && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={5}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                  Forecast Summary
                </Typography>
                <Typography sx={{ fontSize: 36, fontWeight: 800 }}>
                  {form.metricType === 'price' ? `RM ${result.predictedValue.toFixed(2)}` : `${Math.max(0, Math.ceil(Number(result.predictedValue)))} units`}
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  {form.metricType === 'price'
                    ? 'Predicted price on selected date'
                    : 'Recommended stock to add before selected date'}
                </Typography>
                {form.metricType === 'demand' && result.stockAdvice && (
                  <Alert severity={result.stockAdvice.stockEnough ? 'success' : 'warning'} sx={{ mt: 2 }}>
                    {result.stockAdvice.stockEnough
                      ? `Stock is enough on ${result.targetDate}. Current stock is ${result.stockAdvice.currentStock} units and predicted requirement is ${result.stockAdvice.forecastedRequirement} units.`
                      : `You need to add ${result.stockAdvice.unitsToAdd} units to make sure stock is enough on ${result.targetDate}. Current stock is ${result.stockAdvice.currentStock} units and predicted requirement is ${result.stockAdvice.forecastedRequirement} units.`}
                  </Alert>
                )}
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  Forecast date: {result.targetDate}
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  Confidence score: {result.confidenceScore}
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  Prediction accuracy:{' '}
                  {result.accuracy == null ? 'Not available' : `${Number(result.accuracy).toFixed(2)}%`}
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  Actual {getMetricLabel(form.metricType).toLowerCase()} on forecast date:{' '}
                  {result.actualValue == null
                    ? 'No recorded value'
                    : form.metricType === 'price'
                      ? `RM ${Number(result.actualValue).toFixed(2)}`
                      : `${Math.max(0, Math.ceil(Number(result.actualValue)))} units to add`}
                </Typography>
                {form.metricType === 'demand' && result.actualRequirement != null && (
                  <Typography color="text.secondary" sx={{ mt: 1 }}>
                    Actual stock requirement from orders: {Math.max(0, Math.ceil(Number(result.actualRequirement)))} units
                  </Typography>
                )}
                {result.actualValue != null && (
                  <Typography color="text.secondary" sx={{ mt: 1 }}>
                    Difference:{' '}
                    {form.metricType === 'price'
                      ? `RM ${Math.abs(Number(result.actualValue) - Number(result.predictedValue)).toFixed(2)}`
                      : `${Math.abs(Math.ceil(Number(result.actualValue)) - Math.ceil(Number(result.predictedValue)))} units`}
                  </Typography>
                )}
                <Typography color="text.secondary" sx={{ mt: 2 }}>
                  {result.summary}
                </Typography>
                <Divider sx={{ my: 2 }} />
                <Typography variant="body2">Mean Forecast: {result.modelMetrics.mean_forecast}</Typography>
                {result.accuracy != null && (
                  <Typography variant="body2">Accuracy: {Number(result.accuracy).toFixed(2)}%</Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={7}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                  Training History and Forecast
                </Typography>
                <ForecastTrendChart
                  metricType={form.metricType}
                  trainingHistory={result.trainingHistory}
                  forecastPoints={result.forecastPoints}
                  actualValue={result.actualValue}
                  targetDate={result.targetDate}
                  stockAdvice={result.stockAdvice}
                />
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            Saved Forecast History
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Product</TableCell>
                <TableCell>Model</TableCell>
                <TableCell>Forecast Type</TableCell>
                <TableCell>Forecast Date</TableCell>
                <TableCell>Predicted Need / Price</TableCell>
                <TableCell>Accuracy</TableCell>
                <TableCell>Created At</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {savedForecasts.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.products?.product_name}</TableCell>
                  <TableCell>{row.model_name}</TableCell>
                  <TableCell>{getMetricLabel(row.metric_type)}</TableCell>
                  <TableCell>{row.forecast_start_date || '-'}</TableCell>
                  <TableCell>{row.metric_type === 'price' ? Number(row.predicted_value || 0).toFixed(2) : Math.max(0, Math.ceil(Number(row.predicted_value || 0)))}</TableCell>
                  <TableCell>
                    {row.model_metrics?.accuracy_percentage == null
                      ? '-'
                      : `${Number(row.model_metrics.accuracy_percentage).toFixed(2)}%`}
                  </TableCell>
                  <TableCell>{new Date(row.created_at).toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </Stack>
  );
}

export default ForecastingModule;
