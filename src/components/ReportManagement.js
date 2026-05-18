import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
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
import RefreshIcon from '@mui/icons-material/Refresh';
import { listOrdersForStaff, listProductUpdateHistoryEntries } from '../lib/supabaseApi';

function exportCsv(filename, rows) {
  const csv = rows.map((row) => row.map((value) => `"${String(value ?? '')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function exportPrint(title, rows) {
  const html = `
    <html>
      <head><title>${title}</title></head>
      <body>
        <h1>${title}</h1>
        <table border="1" cellspacing="0" cellpadding="8">
          ${rows
            .map(
              (row) =>
                `<tr>${row.map((value) => `<td>${String(value ?? '')}</td>`).join('')}</tr>`,
            )
            .join('')}
        </table>
      </body>
    </html>
  `;

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    return;
  }
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.print();
}

function ReportManagement() {
  const [stockUpdates, setStockUpdates] = useState([]);
  const [orders, setOrders] = useState([]);
  const [monthFilter, setMonthFilter] = useState('');
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });

  const loadData = async () => {
    try {
      const [nextUpdates, nextOrders] = await Promise.all([
        listProductUpdateHistoryEntries(),
        listOrdersForStaff(),
      ]);
      setStockUpdates(nextUpdates);
      setOrders(nextOrders);
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredStockUpdates = useMemo(() => {
    if (!monthFilter) {
      return stockUpdates;
    }
    return stockUpdates.filter((entry) => entry.created_at.startsWith(monthFilter));
  }, [monthFilter, stockUpdates]);

  const filteredOrders = useMemo(() => {
    if (!monthFilter) {
      return orders;
    }
    return orders.filter((order) => order.created_at.startsWith(monthFilter));
  }, [monthFilter, orders]);

  const stockSummary = useMemo(() => {
    return filteredStockUpdates.reduce(
      (summary, entry) => {
        const previousStock = Number(entry.previous_stock ?? 0);
        const newStock = Number(entry.new_stock ?? 0);
        const delta = newStock - previousStock;

        if (delta > 0) {
          summary.stockIn += delta;
        } else {
          summary.stockOut += Math.abs(delta);
        }
        return summary;
      },
      { stockIn: 0, stockOut: 0 },
    );
  }, [filteredStockUpdates]);

  const salesPurchaseSummary = useMemo(() => {
    return filteredOrders.reduce(
      (summary, order) => {
        summary.totalOrders += 1;
        summary.totalAmount += Number(order.total_amount || 0);
        if (order.status === 'approved') {
          summary.approved += 1;
        }
        return summary;
      },
      { totalOrders: 0, totalAmount: 0, approved: 0 },
    );
  }, [filteredOrders]);

  const exportStockExcel = () =>
    exportCsv('stock-report.csv', [
      ['Product', 'Product ID', 'Type', 'Quantity', 'Date', 'Note'],
      ...filteredStockUpdates.map((entry) => {
        const delta = Number(entry.new_stock ?? 0) - Number(entry.previous_stock ?? 0);
        return [
          entry.products?.product_name,
          entry.products?.sku,
          delta >= 0 ? 'stock_in' : 'stock_out',
          delta,
          new Date(entry.created_at).toLocaleString(),
          entry.change_note || 'Inventory updated',
        ];
      }),
    ]);

  const exportStockPdf = () =>
    exportPrint('Stock Report', [
      ['Product', 'Product ID', 'Type', 'Quantity', 'Date', 'Note'],
      ...filteredStockUpdates.map((entry) => {
        const delta = Number(entry.new_stock ?? 0) - Number(entry.previous_stock ?? 0);
        return [
          entry.products?.product_name,
          entry.products?.sku,
          delta >= 0 ? 'stock_in' : 'stock_out',
          delta,
          new Date(entry.created_at).toLocaleString(),
          entry.change_note || 'Inventory updated',
        ];
      }),
    ]);

  const exportSalesExcel = () =>
    exportCsv('sales-purchase-report.csv', [
      ['Order Id', 'Status', 'Total Amount', 'Created'],
      ...filteredOrders.map((order) => [
        order.id,
        order.status,
        order.total_amount,
        new Date(order.created_at).toLocaleString(),
      ]),
    ]);

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
            Report Management
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Review stock movement, purchase activity, and export the results in Excel-friendly CSV or printable PDF.
          </Typography>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              select
              label="Filter by Month"
              value={monthFilter}
              onChange={(event) => setMonthFilter(event.target.value)}
              sx={{ minWidth: 220 }}
            >
              <MenuItem value="">All months</MenuItem>
              {Array.from(
                new Set(
                  [...stockUpdates, ...orders]
                    .map((item) => item.created_at?.slice(0, 7))
                    .filter(Boolean),
                ),
              ).map((month) => (
                <MenuItem key={month} value={month}>
                  {month}
                </MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" startIcon={<RefreshIcon />} onClick={loadData}>
              Refresh Report
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {feedback.message && <Alert severity={feedback.type}>{feedback.message}</Alert>}

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                Stock Report
              </Typography>
              <Typography>Stock In: {stockSummary.stockIn}</Typography>
              <Typography>Stock Out: {stockSummary.stockOut}</Typography>
              <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
                <Button variant="contained" onClick={exportStockPdf}>
                  Export PDF
                </Button>
                <Button variant="outlined" onClick={exportStockExcel}>
                  Export Excel
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                Sales and Purchase Report
              </Typography>
              <Typography>Total Orders: {salesPurchaseSummary.totalOrders}</Typography>
              <Typography>Approved Orders: {salesPurchaseSummary.approved}</Typography>
              <Typography>Total Amount: RM {salesPurchaseSummary.totalAmount.toFixed(2)}</Typography>
              <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
                <Button
                  variant="contained"
                  onClick={() =>
                    exportPrint('Sales and Purchase Report', [
                      ['Order Id', 'Status', 'Total Amount', 'Created'],
                      ...filteredOrders.map((order) => [
                        order.id,
                        order.status,
                        order.total_amount,
                        new Date(order.created_at).toLocaleString(),
                      ]),
                    ])
                  }
                >
                  Export PDF
                </Button>
                <Button variant="outlined" onClick={exportSalesExcel}>
                  Export Excel
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            Stock Movement Detail
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Product</TableCell>
                <TableCell>Product ID</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Quantity</TableCell>
                <TableCell>Previous Stock</TableCell>
                <TableCell>New Stock</TableCell>
                <TableCell>Price Change</TableCell>
                <TableCell>Date</TableCell>
                <TableCell>Note</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredStockUpdates.map((entry) => {
                const delta = Number(entry.new_stock ?? 0) - Number(entry.previous_stock ?? 0);
                return (
                  <TableRow key={entry.id}>
                    <TableCell>{entry.products?.product_name}</TableCell>
                    <TableCell>{entry.products?.sku}</TableCell>
                    <TableCell>{delta >= 0 ? 'stock_in' : 'stock_out'}</TableCell>
                    <TableCell>{delta}</TableCell>
                    <TableCell>{entry.previous_stock ?? 0}</TableCell>
                    <TableCell>{entry.new_stock ?? 0}</TableCell>
                    <TableCell>
                      RM {Number(entry.previous_unit_price ?? 0).toFixed(2)} -> RM {Number(entry.new_unit_price ?? 0).toFixed(2)}
                    </TableCell>
                    <TableCell>{new Date(entry.created_at).toLocaleString()}</TableCell>
                    <TableCell>{entry.change_note || 'Inventory updated'}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </Stack>
  );
}

export default ReportManagement;
