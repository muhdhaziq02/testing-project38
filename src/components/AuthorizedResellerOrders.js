import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { listOrdersForAuthorizedReseller, updateOrderStatus } from '../lib/supabaseApi';

function AuthorizedResellerOrders({ profile }) {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });

  const loadOrders = useCallback(async () => {
    try {
      const nextOrders = await listOrdersForAuthorizedReseller(profile.id);
      setOrders(nextOrders);
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  }, [profile.id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const filteredOrders = orders.filter((order) => statusFilter === 'all' || order.status === statusFilter);

  const handleCancel = async (orderId) => {
    const shouldCancel = window.confirm('Cancel this order? You can only cancel orders that are still pending.');
    if (!shouldCancel) {
      return;
    }

    try {
      await updateOrderStatus(orderId, 'cancelled');
      setFeedback({ type: 'success', message: 'Order cancelled successfully.' });
      await loadOrders();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
            My Orders
          </Typography>
          <Typography color="text.secondary">
            Review all submitted orders and check the latest status from the company.
          </Typography>
        </CardContent>
      </Card>

      {feedback.message && <Alert severity={feedback.type}>{feedback.message}</Alert>}

      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ xs: 'stretch', md: 'center' }}>
            <TextField
              select
              label="Filter Orders"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              sx={{ minWidth: { md: 240 } }}
            >
              <MenuItem value="all">All Orders</MenuItem>
              <MenuItem value="pending">Pending Orders</MenuItem>
              <MenuItem value="approved">Approved Orders</MenuItem>
              <MenuItem value="cancelled">Cancelled Orders</MenuItem>
              <MenuItem value="rejected">Rejected Orders</MenuItem>
            </TextField>
            <Typography color="text.secondary">
              Showing {filteredOrders.length} of {orders.length} orders.
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      {filteredOrders.map((order) => (
        <Card key={order.id}>
          <CardContent>
            <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
              <BoxDetails order={order} />
              <Stack spacing={1} alignItems={{ xs: 'flex-start', md: 'flex-end' }}>
                <Chip
                  label={order.status}
                  color={order.status === 'approved' ? 'success' : order.status === 'rejected' ? 'error' : 'warning'}
                />
                <Typography sx={{ fontWeight: 700 }}>Total: RM {Number(order.total_amount || 0).toFixed(2)}</Typography>
              </Stack>
            </Stack>

            <Divider sx={{ my: 2 }} />

            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Product</TableCell>
                    <TableCell>Product ID</TableCell>
                    <TableCell>Quantity</TableCell>
                    <TableCell>Unit Price</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {order.order_items?.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.products?.product_name}</TableCell>
                      <TableCell>{item.products?.sku}</TableCell>
                      <TableCell>{item.quantity}</TableCell>
                      <TableCell>RM {Number(item.unit_price).toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {order.status === 'pending' && (
              <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
                <Button variant="outlined" color="warning" onClick={() => handleCancel(order.id)}>
                  Cancel Order
                </Button>
              </Stack>
            )}
          </CardContent>
        </Card>
      ))}

      {!filteredOrders.length && (
        <Card>
          <CardContent>
            <Typography color="text.secondary">
              {orders.length ? 'No orders match the selected filter.' : 'You have not submitted any orders yet.'}
            </Typography>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}

function BoxDetails({ order }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="h6" sx={{ fontWeight: 700 }}>
        Order #{order.id.slice(0, 8)}
      </Typography>
      <Typography color="text.secondary">Submitted: {new Date(order.created_at).toLocaleString()}</Typography>
      <Typography color="text.secondary">Notes: {order.notes || '-'}</Typography>
    </Stack>
  );
}

export default AuthorizedResellerOrders;
