import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Container,
  Divider,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { supabase } from '../supabaseClient';

const initialForm = {
  fullName: '',
  email: '',
  password: '',
  phone: '',
  role: 'staff',
  companyName: '',
};

function Login({ globalError, setGlobalError }) {
  const [loading, setLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [localError, setLocalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [form, setForm] = useState(initialForm);

  useEffect(() => {
    if (globalError) {
      setLocalError(globalError);
    }
  }, [globalError]);

  const updateField = (field) => (event) => {
    setForm((previous) => ({ ...previous, [field]: event.target.value }));
  };

  const handleAuth = async (event) => {
    event.preventDefault();
    setLoading(true);
    setLocalError('');
    setSuccessMsg('');
    setGlobalError('');

    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: {
            data: {
              full_name: form.fullName,
              phone: form.phone,
              role: form.role,
              company_name: form.role === 'authorized_reseller' ? form.companyName : null,
            },
          },
        });

        if (error) {
          throw error;
        }

        setSuccessMsg(
          form.role === 'authorized_reseller'
            ? 'Authorized reseller registration completed. You can sign in immediately.'
            : 'Staff registration submitted. Wait for admin approval before signing in.',
        );
        setIsSignUp(false);
        setForm(initialForm);
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email,
          password: form.password,
        });

        if (error) {
          throw error;
        }
      }
    } catch (error) {
      setLocalError(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        px: 2,
        background:
          'radial-gradient(circle at top left, rgba(56,189,248,0.24), transparent 25%), radial-gradient(circle at bottom right, rgba(22,163,74,0.22), transparent 24%), linear-gradient(135deg, #eef6ff 0%, #f8fafc 46%, #f0fdf4 100%)',
      }}
    >
      <Container maxWidth="lg">
        <Grid container spacing={4} alignItems="stretch">
          <Grid item xs={12} md={5}>
            <Stack
              spacing={2}
              sx={{
                height: '100%',
                justifyContent: 'center',
                p: { xs: 1, md: 3 },
              }}
            >
              <Typography variant="h3" sx={{ fontWeight: 800, color: '#10233f' }}>
                Smart Inventory Management System
              </Typography>
              <Typography variant="body1" sx={{ color: '#475569', maxWidth: 520 }}>
                A single platform for admin verification, staff inventory control, authorized reseller ordering, forecasting,
                and report exports.
              </Typography>
              <Stack spacing={1.5} sx={{ color: '#0f172a' }}>
                <Typography>Authorized resellers can access immediately after signup, while staff accounts still require admin approval.</Typography>
                <Typography>Staff manages inventory, orders, forecasting, and report generation.</Typography>
                <Typography>Authorized resellers browse available items, submit orders, and follow status updates.</Typography>
              </Stack>
            </Stack>
          </Grid>

          <Grid item xs={12} md={7}>
            <Card sx={{ borderRadius: 6, overflow: 'hidden' }}>
              <Box
                sx={{
                  p: 3.5,
                  color: '#fff',
                  background: 'linear-gradient(135deg, #0f2c4f 0%, #14532d 100%)',
                }}
              >
                <Typography variant="h4" sx={{ fontWeight: 800 }}>
                  {isSignUp ? 'Create Staff or Authorized Reseller Account' : 'Sign In'}
                </Typography>
                <Typography sx={{ mt: 1, color: 'rgba(255,255,255,0.84)' }}>
                  {isSignUp
                    ? 'Register a staff or authorized reseller account.'
                    : 'Use your account to access your dashboard.'}
                </Typography>
              </Box>

              <CardContent sx={{ p: 4 }}>
                <Stack spacing={2.5} component="form" onSubmit={handleAuth}>
                  {localError && <Alert severity="error">{localError}</Alert>}
                  {successMsg && <Alert severity="success">{successMsg}</Alert>}

                  {isSignUp && (
                    <Grid container spacing={2}>
                      <Grid item xs={12} md={6}>
                        <TextField
                          label="Full Name"
                          fullWidth
                          required
                          value={form.fullName}
                          onChange={updateField('fullName')}
                        />
                      </Grid>
                      <Grid item xs={12} md={6}>
                        <TextField
                          select
                          label="Role"
                          fullWidth
                          required
                          value={form.role}
                          onChange={updateField('role')}
                        >
                          <MenuItem value="staff">Staff</MenuItem>
                          <MenuItem value="authorized_reseller">Authorized Reseller</MenuItem>
                        </TextField>
                      </Grid>
                      <Grid item xs={12} md={6}>
                        <TextField
                          label="Phone Number"
                          fullWidth
                          value={form.phone}
                          onChange={updateField('phone')}
                        />
                      </Grid>
                      {form.role === 'authorized_reseller' && (
                        <Grid item xs={12} md={6}>
                          <TextField
                            label="Company Name"
                            fullWidth
                            required
                            value={form.companyName}
                            onChange={updateField('companyName')}
                          />
                        </Grid>
                      )}
                    </Grid>
                  )}

                  <Grid container spacing={2}>
                    <Grid item xs={12} md={6}>
                      <TextField
                        label="Email"
                        type="email"
                        fullWidth
                        required
                        value={form.email}
                        onChange={updateField('email')}
                      />
                    </Grid>
                    <Grid item xs={12} md={6}>
                      <TextField
                        label="Password"
                        type="password"
                        fullWidth
                        required
                        value={form.password}
                        onChange={updateField('password')}
                      />
                    </Grid>
                  </Grid>

                  <Button type="submit" variant="contained" size="large" disabled={loading}>
                    {loading ? (
                      <CircularProgress size={24} color="inherit" />
                    ) : isSignUp ? (
                      'Register Account'
                    ) : (
                      'Sign In'
                    )}
                  </Button>

                  <Divider />

                  <Typography variant="body2" color="text.secondary">
                    {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                    <Button
                      variant="text"
                      onClick={() => {
                        setIsSignUp((previous) => !previous);
                        setLocalError('');
                        setSuccessMsg('');
                      }}
                      sx={{ px: 0.5, minWidth: 'auto' }}
                    >
                      {isSignUp ? 'Sign In' : 'Register here'}
                    </Button>
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
}

export default Login;
