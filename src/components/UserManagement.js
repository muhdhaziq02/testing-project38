import React, { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import LockResetIcon from '@mui/icons-material/LockReset';
import { supabase } from '../supabaseClient';
import { createManagedUserAccount, deleteProfile, listProfiles, updateProfileStatus } from '../lib/supabaseApi';

const initialCreateForm = {
  fullName: '',
  email: '',
  password: '',
  phone: '',
  role: 'staff',
  companyName: '',
};

function UserManagement({ onUsersChanged }) {
  const [users, setUsers] = useState([]);
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });
  const [currentUserId, setCurrentUserId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState(initialCreateForm);

  const loadUsers = async () => {
    try {
      const nextUsers = await listProfiles();
      setUsers(nextUsers);
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const updateCreateField = (field) => (event) => {
    setCreateForm((previous) => ({ ...previous, [field]: event.target.value }));
  };

  useEffect(() => {
    const loadCurrentUser = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      setCurrentUserId(user?.id || '');
    };

    loadCurrentUser();
  }, []);

  const handleVerify = async (user) => {
    if (user.id === currentUserId) {
      setFeedback({
        type: 'warning',
        message: 'The admin account cannot revoke its own access.',
      });
      return;
    }

    try {
      await updateProfileStatus(user.id, { is_verified: !user.is_verified });
      setFeedback({
        type: 'success',
        message: user.is_verified ? 'User access revoked successfully.' : 'User account activated successfully.',
      });
      await loadUsers();
      await onUsersChanged?.();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  const handleCreateAccount = async (event) => {
    event.preventDefault();
    setCreating(true);

    try {
      await createManagedUserAccount(createForm);
      setFeedback({
        type: 'success',
        message:
          createForm.role === 'authorized_reseller'
            ? 'Authorized reseller account created with immediate access.'
            : 'Staff account created and activated successfully.',
      });
      setCreateForm(initialCreateForm);
      await loadUsers();
      await onUsersChanged?.();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (user) => {
    if (user.id === currentUserId) {
      setFeedback({
        type: 'warning',
        message: 'The admin account cannot delete itself.',
      });
      return;
    }

    const shouldDelete = window.confirm(
      `Delete ${user.full_name || user.email}? This removes the profile record from your database.`,
    );
    if (!shouldDelete) {
      return;
    }

    try {
      await deleteProfile(user.id);
      setFeedback({
        type: 'success',
        message: 'Profile deleted. Use a secure backend or Edge Function if you also want to delete auth users.',
      });
      await loadUsers();
      await onUsersChanged?.();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  return (
    <Stack spacing={3}>
      <Card
        sx={{
          color: '#fff',
          background: 'linear-gradient(135deg, #0f2c4f 0%, #0f766e 100%)',
        }}
      >
        <CardContent>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
            User Management Module
          </Typography>
          <Typography sx={{ color: 'rgba(255,255,255,0.82)' }}>
            Create staff or authorized reseller accounts, manage access status, and remove records when necessary.
          </Typography>
        </CardContent>
      </Card>

      {feedback.message && <Alert severity={feedback.type}>{feedback.message}</Alert>}

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            Create Account
          </Typography>
          <Grid container spacing={2} component="form" onSubmit={handleCreateAccount} sx={{ mb: 4 }}>
            <Grid item xs={12} md={6}>
              <TextField
                label="Full Name"
                fullWidth
                required
                value={createForm.fullName}
                onChange={updateCreateField('fullName')}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                select
                label="Role"
                fullWidth
                required
                value={createForm.role}
                onChange={updateCreateField('role')}
              >
                <MenuItem value="staff">Staff</MenuItem>
                <MenuItem value="authorized_reseller">Authorized Reseller</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Email"
                type="email"
                fullWidth
                required
                value={createForm.email}
                onChange={updateCreateField('email')}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Password"
                type="password"
                fullWidth
                required
                value={createForm.password}
                onChange={updateCreateField('password')}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Phone"
                fullWidth
                value={createForm.phone}
                onChange={updateCreateField('phone')}
              />
            </Grid>
            {createForm.role === 'authorized_reseller' && (
              <Grid item xs={12} md={6}>
                <TextField
                  label="Company Name"
                  fullWidth
                  required
                  value={createForm.companyName}
                  onChange={updateCreateField('companyName')}
                />
              </Grid>
            )}
            <Grid item xs={12}>
              <Button type="submit" variant="contained" disabled={creating}>
                {creating ? 'Creating Account...' : 'Create Account'}
              </Button>
            </Grid>
          </Grid>

          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            Registered Accounts
          </Typography>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>User</TableCell>
                  <TableCell>Role</TableCell>
                  <TableCell>Phone</TableCell>
                  <TableCell>Company</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Created</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Avatar sx={{ bgcolor: '#dbeafe', color: '#1d4ed8' }}>
                          {user.full_name?.charAt(0)?.toUpperCase() || user.email?.charAt(0)?.toUpperCase()}
                        </Avatar>
                        <Box>
                          <Typography sx={{ fontWeight: 700 }}>{user.full_name || 'No name'}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {user.email}
                          </Typography>
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={user.role.replace(/_/g, ' ')}
                        sx={{
                          textTransform: 'capitalize',
                          bgcolor:
                            user.role === 'admin' ? '#e0e7ff' : user.role === 'staff' ? '#dbeafe' : '#ecfccb',
                        }}
                      />
                    </TableCell>
                    <TableCell>{user.phone || '-'}</TableCell>
                    <TableCell>{user.company_name || '-'}</TableCell>
                    <TableCell>
                      <Chip
                        label={user.is_verified ? 'Active' : 'Pending'}
                        color={user.is_verified ? 'success' : 'warning'}
                        variant={user.is_verified ? 'filled' : 'outlined'}
                      />
                    </TableCell>
                    <TableCell>{new Date(user.created_at).toLocaleDateString()}</TableCell>
                    <TableCell align="right">
                      <Tooltip title={user.is_verified ? 'Deactivate account' : 'Activate account'}>
                        <span>
                          <IconButton
                            onClick={() => handleVerify(user)}
                            color="primary"
                            disabled={user.id === currentUserId}
                          >
                            {user.is_verified ? <LockResetIcon /> : <HowToRegIcon />}
                          </IconButton>
                        </span>
                      </Tooltip>
                      {user.role !== 'admin' && (
                        <Tooltip title="Delete profile record">
                          <span>
                            <IconButton
                              onClick={() => handleDelete(user)}
                              color="error"
                              disabled={user.id === currentUserId}
                            >
                              <DeleteOutlineIcon />
                            </IconButton>
                          </span>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!users.length && (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <Typography color="text.secondary">No users found yet.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Stack>
  );
}

export default UserManagement;
