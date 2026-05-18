import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Card, CardContent, Grid, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { listProductUpdateHistoryEntries, listProducts } from '../lib/supabaseApi';

function toDateOnly(value) {
  return String(value).slice(0, 10);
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

function getLatestValueOnOrBefore(series, targetDate) {
  if (!targetDate) {
    return null;
  }

  return [...series].reverse().find((point) => point.timestamp <= targetDate) || null;
}

function ProductPriceComparison() {
  const [products, setProducts] = useState([]);
  const [productUpdateHistory, setProductUpdateHistory] = useState([]);
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });
  const [form, setForm] = useState({
    productId: '',
    dateCount: 2,
    dateOne: '',
    dateTwo: '',
    dateThree: '',
  });

  useEffect(() => {
    const loadData = async () => {
      try {
        const [nextProducts, nextProductHistory] = await Promise.all([
          listProducts(),
          listProductUpdateHistoryEntries(),
        ]);
        setProducts(nextProducts);
        setProductUpdateHistory(nextProductHistory);
      } catch (error) {
        setFeedback({ type: 'error', message: error.message });
      }
    };

    loadData();
  }, []);

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === form.productId) || null,
    [form.productId, products],
  );

  const comparisonSeries = useMemo(() => {
    if (!form.productId) {
      return [];
    }

    return buildPriceSeries(form.productId, productUpdateHistory);
  }, [form.productId, productUpdateHistory]);

  const comparisonRows = useMemo(() => {
    const selectedDates = [form.dateOne, form.dateTwo];

    if (form.dateCount === 3) {
      selectedDates.push(form.dateThree);
    }

    return selectedDates
      .filter(Boolean)
      .map((dateValue, index) => {
        const actualPoint = getLatestValueOnOrBefore(comparisonSeries, dateValue);
        return {
          label: `Date ${index + 1}`,
          selectedDate: dateValue,
          actualDate: actualPoint?.timestamp || null,
          value: actualPoint?.value ?? null,
        };
      });
  }, [comparisonSeries, form.dateCount, form.dateOne, form.dateThree, form.dateTwo]);

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
            Product Price Comparison
          </Typography>
          <Typography color="text.secondary">
            Compare one product price across 2 or 3 selected dates using the latest recorded price on or before each date.
          </Typography>
        </CardContent>
      </Card>

      {feedback.message && <Alert severity={feedback.type}>{feedback.message}</Alert>}

      <Card>
        <CardContent>
          <Grid container spacing={2}>
            <Grid item xs={12} md={4}>
              <TextField
                select
                fullWidth
                label="Product"
                value={form.productId}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    productId: event.target.value,
                  }))
                }
              >
                {products.map((product) => (
                  <MenuItem key={product.id} value={product.id}>
                    {product.product_name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={2}>
              <TextField
                select
                fullWidth
                label="Compare"
                value={form.dateCount}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    dateCount: Number(event.target.value),
                    dateThree: Number(event.target.value) === 2 ? '' : previous.dateThree,
                  }))
                }
              >
                <MenuItem value={2}>2 Dates</MenuItem>
                <MenuItem value={3}>3 Dates</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} md={2}>
              <TextField
                type="date"
                fullWidth
                label="Date 1"
                value={form.dateOne}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    dateOne: event.target.value,
                  }))
                }
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={2}>
              <TextField
                type="date"
                fullWidth
                label="Date 2"
                value={form.dateTwo}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    dateTwo: event.target.value,
                  }))
                }
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            {form.dateCount === 3 && (
              <Grid item xs={12} md={2}>
                <TextField
                  type="date"
                  fullWidth
                  label="Date 3"
                  value={form.dateThree}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      dateThree: event.target.value,
                    }))
                  }
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
            )}
          </Grid>

          {form.productId && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              Recorded price dates available: {comparisonSeries.length}
            </Typography>
          )}
        </CardContent>
      </Card>

      {comparisonRows.length > 0 && (
        <Card>
          <CardContent>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Selected Slot</TableCell>
                  <TableCell>Selected Date</TableCell>
                  <TableCell>Price Used</TableCell>
                  <TableCell>Recorded On</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {comparisonRows.map((row) => (
                  <TableRow key={`${row.label}-${row.selectedDate}`}>
                    <TableCell>{row.label}</TableCell>
                    <TableCell>{row.selectedDate}</TableCell>
                    <TableCell>{row.value == null ? 'No recorded price' : `RM ${Number(row.value).toFixed(2)}`}</TableCell>
                    <TableCell>{row.actualDate || '-'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {comparisonRows.length > 1 && (
              <Grid container spacing={2} sx={{ mt: 1 }}>
                {comparisonRows.map((row) => (
                  <Grid item xs={12} md={4} key={`${row.label}-summary`}>
                    <Box
                      sx={{
                        p: 2,
                        borderRadius: 3,
                        bgcolor: '#f8fbff',
                        border: '1px solid rgba(15,23,42,0.08)',
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        {row.label}
                      </Typography>
                      <Typography sx={{ fontWeight: 800, fontSize: 22, mt: 0.5 }}>
                        {row.value == null ? '-' : `RM ${Number(row.value).toFixed(2)}`}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                        {row.selectedDate}
                      </Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>
            )}

            {selectedProduct && comparisonRows.filter((row) => row.value != null).length >= 2 && (
              <Alert severity="info" sx={{ mt: 2 }}>
                {selectedProduct.product_name} price comparison is ready. The table uses the latest recorded product price on or before each selected date.
              </Alert>
            )}
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}

export default ProductPriceComparison;
