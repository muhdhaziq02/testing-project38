import React from 'react';
import { Box, Button, Card, CardContent, Grid, Stack, Typography } from '@mui/material';
import PeopleIcon from '@mui/icons-material/People';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';

const CARD_STYLES = [
  { color: '#0f766e', bg: '#d9fbf6', icon: <PeopleIcon /> },
  { color: '#1d4ed8', bg: '#dbeafe', icon: <Inventory2Icon /> },
  { color: '#7c3aed', bg: '#ede9fe', icon: <ShoppingCartIcon /> },
  { color: '#c2410c', bg: '#ffedd5', icon: <WarningAmberIcon /> },
];

function getDashboardCards(role, stats) {
  if (role === 'admin') {
    return [
      { label: 'Registered Users', value: stats.totalUsers, helper: 'Staff and authorized reseller accounts' },
      { label: 'Pending Verification', value: stats.totalPendingUsers, helper: 'Staff accounts waiting for admin approval' },
      { label: 'Total Products', value: stats.totalProducts, helper: 'Inventory products available in system' },
      { label: 'Pending Orders', value: stats.pendingOrders, helper: 'Authorized reseller orders still awaiting review' },
    ];
  }

  if (role === 'staff') {
    return [
      { label: 'Inventory Items', value: stats.totalProducts, helper: 'Current products managed by staff' },
      { label: 'Low Stock Alerts', value: stats.lowStockItems, helper: 'Items at or below reorder level' },
      { label: 'Pending Orders', value: stats.pendingOrders, helper: 'Authorized reseller submissions awaiting action' },
      { label: 'Approved Orders', value: stats.approvedOrders, helper: 'Orders already turned into stock updates' },
    ];
  }

  return [
    { label: 'Available Products', value: stats.totalProducts, helper: 'Items your company can order from inventory' },
    { label: 'My Orders', value: stats.totalOrders, helper: 'Total orders you have submitted' },
    { label: 'Pending Orders', value: stats.pendingOrders, helper: 'Orders still being reviewed by staff' },
    { label: 'Approved Orders', value: stats.approvedOrders, helper: 'Orders accepted and processed' },
  ];
}

function DashboardHome({ profile, stats, setCurrentPage }) {
  const cards = getDashboardCards(profile.role, stats);
  const roleLabel = profile.role.replace(/_/g, ' ');

  const actionCards =
    profile.role === 'admin'
      ? [
          {
            title: 'User Verification',
            description: 'Create staff or authorized reseller accounts, approve staff signups, or remove inactive accounts.',
            action: 'Open User Management',
            page: 'users',
            icon: <PeopleIcon />,
          },
        ]
      : profile.role === 'staff'
        ? [
            {
              title: 'Inventory Control',
              description: 'Create products, update prices, and track live stock movement.',
              action: 'Open Inventory',
              page: 'inventory',
              icon: <Inventory2Icon />,
            },
            {
              title: 'Forecast Stock Need and Price',
              description: 'Compare ARIMA, XGBoost, and SARIMAX using stock-need and price history.',
              action: 'Open Forecasting',
              page: 'forecasting',
              icon: <ShowChartIcon />,
            },
            {
              title: 'Export Reports',
              description: 'Review stock in and out summaries, then export monthly reports.',
              action: 'Open Reports',
              page: 'reports',
              icon: <ReceiptLongIcon />,
            },
          ]
        : [
            {
              title: 'Browse Company Catalog',
              description: 'View active products, choose quantities, and submit an authorized reseller order.',
              action: 'Open Place Order',
              page: 'catalog',
              icon: <Inventory2Icon />,
            },
            {
              title: 'Track Order Status',
              description: 'See whether your orders are pending, approved, rejected, or cancelled.',
              action: 'Open My Orders',
              page: 'orders',
              icon: <ShoppingCartIcon />,
            },
          ];

  return (
    <Stack spacing={4}>
      <Box
        sx={{
          p: { xs: 3, md: 4 },
          borderRadius: 5,
          color: '#fff',
          background:
            'linear-gradient(135deg, rgba(18,52,86,1) 0%, rgba(30,91,124,1) 42%, rgba(22,163,74,0.9) 100%)',
          boxShadow: '0 24px 60px rgba(16, 35, 63, 0.18)',
        }}
      >
        <Typography variant="h4" sx={{ fontWeight: 800, mb: 1 }}>
          Welcome back, {profile.full_name}
        </Typography>
        <Typography sx={{ maxWidth: 760, color: 'rgba(255,255,255,0.84)' }}>
          Your Smart Inventory System is organized around the {roleLabel} workflow, so you only see the tools
          that matter to your daily tasks.
        </Typography>
      </Box>

      <Grid container spacing={3}>
        {cards.map((card, index) => (
          <Grid item xs={12} md={6} xl={3} key={card.label}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                  <Box
                    sx={{
                      width: 52,
                      height: 52,
                      borderRadius: 3,
                      display: 'grid',
                      placeItems: 'center',
                      bgcolor: CARD_STYLES[index].bg,
                      color: CARD_STYLES[index].color,
                    }}
                  >
                    {CARD_STYLES[index].icon}
                  </Box>
                  <Typography variant="h4" sx={{ fontWeight: 800 }}>
                    {card.value}
                  </Typography>
                </Stack>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {card.label}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                  {card.helper}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={3}>
        {actionCards.map((card) => (
          <Grid item xs={12} md={actionCards.length === 1 ? 12 : 6} key={card.title}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Stack direction="row" spacing={2} alignItems="center" mb={2}>
                  <Box
                    sx={{
                      width: 56,
                      height: 56,
                      borderRadius: 4,
                      display: 'grid',
                      placeItems: 'center',
                      bgcolor: '#eef6ff',
                      color: '#1d4ed8',
                    }}
                  >
                    {card.icon}
                  </Box>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {card.title}
                  </Typography>
                </Stack>
                <Typography color="text.secondary" sx={{ mb: 3 }}>
                  {card.description}
                </Typography>
                <Button variant="contained" onClick={() => setCurrentPage(card.page)}>
                  {card.action}
                </Button>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}

export default DashboardHome;
