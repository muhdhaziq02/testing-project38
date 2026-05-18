import React from 'react';
import { Avatar, Card, CardContent, Chip, Grid, Stack, Typography } from '@mui/material';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';

function ProfileItem({ icon, label, value }) {
  return (
    <Stack
      direction="row"
      spacing={1.5}
      alignItems="flex-start"
      sx={{
        p: 2,
        borderRadius: 3,
        bgcolor: '#f8fbff',
        border: '1px solid rgba(15,23,42,0.06)',
      }}
    >
      <Avatar
        sx={{
          width: 40,
          height: 40,
          bgcolor: '#e0ecff',
          color: '#1d4ed8',
        }}
      >
        {icon}
      </Avatar>
      <Stack spacing={0.25}>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
        <Typography sx={{ fontWeight: 700 }}>{value || '-'}</Typography>
      </Stack>
    </Stack>
  );
}

function PersonalInformation({ profile }) {
  const roleLabel = profile.role.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
  const statusLabel = profile.is_active === false ? 'Inactive' : profile.is_verified ? 'Active' : 'Pending Approval';

  return (
    <Stack spacing={3}>
      <Card
        sx={{
          color: '#fff',
          background: 'linear-gradient(135deg, rgba(15,35,62,1) 0%, rgba(29,78,216,0.95) 100%)',
        }}
      >
        <CardContent sx={{ p: { xs: 3, md: 4 } }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems={{ xs: 'flex-start', sm: 'center' }}>
            <Avatar
              sx={{
                width: 72,
                height: 72,
                bgcolor: 'rgba(255,255,255,0.18)',
                color: '#fff',
                fontSize: 30,
                fontWeight: 800,
              }}
            >
              {profile.full_name?.charAt(0)?.toUpperCase() || 'U'}
            </Avatar>
            <Stack spacing={1}>
              <Typography variant="h4" sx={{ fontWeight: 800 }}>
                {profile.full_name || 'User'}
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip label={roleLabel} sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#fff', fontWeight: 700 }} />
                <Chip
                  label={statusLabel}
                  sx={{
                    bgcolor: profile.is_verified ? 'rgba(22,163,74,0.22)' : 'rgba(251,191,36,0.22)',
                    color: '#fff',
                    fontWeight: 700,
                  }}
                />
              </Stack>
              <Typography sx={{ color: 'rgba(255,255,255,0.82)', maxWidth: 760 }}>
                This page shows the account information currently stored for your profile in the Smart Inventory System.
              </Typography>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
            Personal Information
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Every user can review their own details here, including role, contact information, and company name.
          </Typography>

          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <ProfileItem icon={<PersonOutlineIcon fontSize="small" />} label="Full Name" value={profile.full_name} />
            </Grid>
            <Grid item xs={12} md={6}>
              <ProfileItem icon={<EmailOutlinedIcon fontSize="small" />} label="Email" value={profile.email} />
            </Grid>
            <Grid item xs={12} md={6}>
              <ProfileItem icon={<PhoneOutlinedIcon fontSize="small" />} label="Phone Number" value={profile.phone} />
            </Grid>
            <Grid item xs={12} md={6}>
              <ProfileItem icon={<BusinessOutlinedIcon fontSize="small" />} label="Company Name" value={profile.company_name} />
            </Grid>
            <Grid item xs={12} md={6}>
              <ProfileItem icon={<BadgeOutlinedIcon fontSize="small" />} label="Role" value={roleLabel} />
            </Grid>
            <Grid item xs={12} md={6}>
              <ProfileItem icon={<VerifiedUserOutlinedIcon fontSize="small" />} label="Account Status" value={statusLabel} />
            </Grid>
          </Grid>

        </CardContent>
      </Card>
    </Stack>
  );
}

export default PersonalInformation;
