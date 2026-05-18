import React from 'react';
import {
  AppBar,
  Avatar,
  Box,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import PeopleIcon from '@mui/icons-material/People';
import LogoutIcon from '@mui/icons-material/Logout';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';

const drawerWidth = 270;

const iconMap = {
  dashboard: <DashboardIcon />,
  inventory: <Inventory2Icon />,
  people: <PeopleIcon />,
  reports: <ReceiptLongIcon />,
  forecasting: <ShowChartIcon />,
  orders: <ShoppingCartIcon />,
  profile: <PersonOutlineIcon />,
};

function AppShell({ children, currentPage, setCurrentPage, pages, profile, onLogout }) {
  const roleLabel = profile.role.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: '#eef3f7' }}>
      <Drawer
        variant="permanent"
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: drawerWidth,
            boxSizing: 'border-box',
            borderRight: 'none',
            color: '#fff',
            background:
              'linear-gradient(180deg, rgba(17,36,67,1) 0%, rgba(11,27,48,1) 45%, rgba(6,18,34,1) 100%)',
          },
        }}
      >
        <Toolbar sx={{ px: 3, py: 4, alignItems: 'flex-start' }}>
          <Stack spacing={1.5} width="100%">
            <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
              Smart Inventory System
            </Typography>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.74)' }}>
              Role-based operations for admin, staff, and authorized resellers.
            </Typography>
          </Stack>
        </Toolbar>

        <Box sx={{ px: 2 }}>
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            sx={{
              p: 1.5,
              borderRadius: 3,
              bgcolor: 'rgba(255,255,255,0.08)',
              mb: 2,
            }}
          >
            <Avatar sx={{ bgcolor: '#36cfc9', color: '#052c2b', fontWeight: 700 }}>
              {profile.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </Avatar>
            <Box>
              <Typography variant="subtitle2" sx={{ color: '#fff' }}>
                {profile.full_name}
              </Typography>
              <Chip
                label={roleLabel}
                size="small"
                sx={{
                  mt: 0.5,
                  bgcolor: 'rgba(255,255,255,0.15)',
                  color: '#fff',
                  fontWeight: 700,
                }}
              />
            </Box>
          </Stack>
        </Box>

        <List sx={{ px: 2 }}>
          {pages.map((page) => (
            <ListItem disablePadding key={page.id} sx={{ mb: 1 }}>
              <ListItemButton
                onClick={() => setCurrentPage(page.id)}
                sx={{
                  borderRadius: 3,
                  bgcolor: currentPage === page.id ? 'rgba(94, 234, 212, 0.18)' : 'transparent',
                  '&:hover': {
                    bgcolor: 'rgba(255,255,255,0.08)',
                  },
                }}
              >
                <ListItemIcon sx={{ color: '#d7f7f2', minWidth: 40 }}>
                  {iconMap[page.icon] || <DashboardIcon />}
                </ListItemIcon>
                <ListItemText primary={page.label} />
              </ListItemButton>
            </ListItem>
          ))}

          <ListItem disablePadding>
            <ListItemButton
              onClick={onLogout}
              sx={{
                borderRadius: 3,
                color: '#ffb4ae',
                '&:hover': {
                  bgcolor: 'rgba(255,255,255,0.08)',
                },
              }}
            >
              <ListItemIcon sx={{ color: '#ffb4ae', minWidth: 40 }}>
                <LogoutIcon />
              </ListItemIcon>
              <ListItemText primary="Logout" />
            </ListItemButton>
          </ListItem>
        </List>
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1 }}>
        <AppBar
          position="sticky"
          elevation={0}
          sx={{
            bgcolor: 'rgba(238,243,247,0.82)',
            backdropFilter: 'blur(10px)',
            borderBottom: '1px solid rgba(15,23,42,0.08)',
            color: '#10233f',
          }}
        >
          <Toolbar sx={{ justifyContent: 'space-between' }}>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                {pages.find((page) => page.id === currentPage)?.label || 'Dashboard'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Manage company inventory, suppliers, forecasts, and reporting from one place.
              </Typography>
            </Box>
            <IconButton sx={{ display: { md: 'none' } }}>
              <DashboardIcon />
            </IconButton>
          </Toolbar>
        </AppBar>

        <Box sx={{ p: { xs: 2, md: 4 } }}>{children}</Box>
      </Box>
    </Box>
  );
}

export default AppShell;
