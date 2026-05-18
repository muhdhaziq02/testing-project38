import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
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
import { approveOrder, listOrdersForStaff, updateOrderStatus } from '../lib/supabaseApi';

function StaffOrders({ onOrdersChanged }) {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });

  const loadOrders = async () => {
    try {
      const nextOrders = await listOrdersForStaff();
      setOrders(nextOrders);
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const filteredOrders = orders.filter((order) => statusFilter === 'all' || order.status === statusFilter);

  const handleApprove = async (orderId) => {
    try {
      await approveOrder(orderId);
      setFeedback({ type: 'success', message: 'Order approved and stock updated successfully.' });
      await loadOrders();
      await onOrdersChanged?.();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  const handleReject = async (orderId) => {
    try {
      await updateOrderStatus(orderId, 'rejected');
      setFeedback({ type: 'success', message: 'Order rejected.' });
      await loadOrders();
      await onOrdersChanged?.();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
            Authorized Reseller Order Management
          </Typography>
          <Typography color="text.secondary">
            Review submitted authorized reseller orders. Approving an order fulfills the request and deducts stock automatically.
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
              <MenuItem value="rejected">Rejected Orders</MenuItem>
              <MenuItem value="cancelled">Cancelled Orders</MenuItem>
            </TextField>
            <Typography color="text.secondary">
              Showing {filteredOrders.length} of {orders.length} authorized reseller orders.
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      {filteredOrders.map((order) => (
        <Card key={order.id}>
          <CardContent>
            <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
              <Stack spacing={0.75}>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  Order #{order.id.slice(0, 8)}
                </Typography>
                <Typography color="text.secondary">
                  Authorized Reseller: {order.profiles?.full_name || order.profiles?.company_name || order.authorized_reseller_id}
                </Typography>
                <Typography color="text.secondary">Email: {order.profiles?.email || '-'}</Typography>
                <Typography color="text.secondary">Company: {order.profiles?.company_name || '-'}</Typography>
                <Box
                  sx={{
                    mt: 1,
                    p: 1.5,
                    borderRadius: 2,
                    bgcolor: '#f8fafc',
                    border: '1px solid rgba(15,23,42,0.08)',
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569' }}>
                    Authorized Reseller Notes
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    {order.notes || 'No notes submitted by the authorized reseller.'}
                  </Typography>
                </Box>
              </Stack>
              <Stack spacing={1} alignItems={{ xs: 'flex-start', md: 'flex-end' }}>
                <Chip label={order.status} color={order.status === 'approved' ? 'success' : order.status === 'rejected' ? 'error' : 'warning'} />
                <Typography sx={{ fontWeight: 700 }}>Total: RM {Number(order.total_amount || 0).toFixed(2)}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {new Date(order.created_at).toLocaleString()}
                </Typography>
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
                    <TableCell>Line Total</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {order.order_items?.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.products?.product_name}</TableCell>
                      <TableCell>{item.products?.sku}</TableCell>
                      <TableCell>{item.quantity}</TableCell>
                      <TableCell>RM {Number(item.unit_price).toFixed(2)}</TableCell>
                      <TableCell>RM {Number(item.line_total).toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {order.status === 'pending' && (
              <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
                <Button variant="contained" onClick={() => handleApprove(order.id)}>
                  Approve 
                </Button>
                <Button variant="outlined" color="error" onClick={() => handleReject(order.id)}>
                  Reject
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
              {orders.length
                ? 'No orders match the selected filter.'
                : 'No authorized reseller orders available yet.'}
            </Typography>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}

export default StaffOrders;
