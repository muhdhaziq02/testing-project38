import { createClient } from '@supabase/supabase-js';
import { supabase, supabasePublishableKey, supabaseUrl } from '../supabaseClient';

export async function getProfileById(userId) {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) {
    console.error('Failed to load profile', error.message);
    return null;
  }
  return data;
}

export async function getDashboardStats(role, userId) {
  const [profilesResult, productsResult, ordersResult] = await Promise.all([
    role === 'admin'
      ? supabase.from('profiles').select('id, is_verified', { count: 'exact' })
      : Promise.resolve({ data: [], count: 0 }),
    supabase.from('products').select('id, current_stock, reorder_level', { count: 'exact' }),
    role === 'authorized_reseller'
      ? supabase.from('orders').select('id, status, total_amount', { count: 'exact' }).eq('authorized_reseller_id', userId)
      : supabase.from('orders').select('id, status, total_amount', { count: 'exact' }),
  ]);

  const profiles = profilesResult.data || [];
  const products = productsResult.data || [];
  const orders = ordersResult.data || [];

  return {
    totalUsers: profiles.length,
    totalPendingUsers: profiles.filter((profile) => !profile.is_verified).length,
    totalProducts: products.length,
    lowStockItems: products.filter((product) => product.current_stock <= product.reorder_level).length,
    totalOrders: orders.length,
    pendingOrders: orders.filter((order) => order.status === 'pending').length,
    approvedOrders: orders.filter((order) => order.status === 'approved').length,
    totalOrderValue: orders.reduce((sum, order) => sum + Number(order.total_amount || 0), 0),
  };
}

export async function listProfiles() {
  const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data || [];
}

export async function updateProfileStatus(profileId, changes) {
  const { error } = await supabase.from('profiles').update(changes).eq('id', profileId);
  if (error) {
    throw error;
  }
}

export async function createManagedUserAccount(payload) {
  const isolatedClient = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data, error } = await isolatedClient.auth.signUp({
    email: payload.email,
    password: payload.password,
    options: {
      data: {
        full_name: payload.fullName,
        phone: payload.phone || null,
        role: payload.role,
        company_name: payload.role === 'authorized_reseller' ? payload.companyName : null,
        created_by_admin: true,
      },
    },
  });

  if (error) {
    throw error;
  }

  if (!data.user?.id) {
    throw new Error('Account was created but no user record was returned.');
  }

  return data.user;
}

export async function deleteProfile(profileId) {
  const { error } = await supabase.from('profiles').delete().eq('id', profileId);
  if (error) {
    throw error;
  }
}

export async function listProducts() {
  const { data, error } = await supabase
    .from('products')
    .select('*, categories(name)')
    .order('sku', { ascending: true });
  if (error) {
    throw error;
  }
  return (data || []).sort((left, right) => {
    const leftValue = Number(left.sku);
    const rightValue = Number(right.sku);
    const leftIsNumeric = Number.isFinite(leftValue);
    const rightIsNumeric = Number.isFinite(rightValue);

    if (leftIsNumeric && rightIsNumeric) {
      return leftValue - rightValue;
    }

    return String(left.sku || '').localeCompare(String(right.sku || ''), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

export async function listProductUpdateHistory(productId) {
  const { data, error } = await supabase
    .from('product_update_history')
    .select(
      'id, previous_unit_price, new_unit_price, previous_stock, new_stock, change_note, created_at, profiles(full_name, email)',
    )
    .eq('product_id', productId)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data || [];
}

export async function listCategories() {
  const { data, error } = await supabase.from('categories').select('*').order('name');
  if (error) {
    throw error;
  }
  return data || [];
}

export async function createCategory(name) {
  const { data, error } = await supabase.from('categories').insert({ name }).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function saveProduct(payload, productId) {
  if (productId) {
    const { error } = await supabase.from('products').update(payload).eq('id', productId);
    if (error) {
      throw error;
    }
    return;
  }

  const { error } = await supabase.from('products').insert(payload);
  if (error) {
    throw error;
  }
}

export async function removeProduct(productId) {
  const { error } = await supabase.from('products').delete().eq('id', productId);
  if (error) {
    throw error;
  }
}

export async function listOrdersForStaff() {
  const { data, error } = await supabase
    .from('orders')
    .select('*, profiles!orders_authorized_reseller_id_fkey(full_name, company_name, email), order_items(*, products(product_name, sku))')
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data || [];
}

export async function listOrdersForAuthorizedReseller(authorizedResellerId) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*, products(product_name, sku))')
    .eq('authorized_reseller_id', authorizedResellerId)
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data || [];
}

export async function createOrder(authorizedResellerId, items, notes) {
  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert({ authorized_reseller_id: authorizedResellerId, notes })
    .select()
    .single();

  if (orderError) {
    throw orderError;
  }

  const payload = items.map((item) => ({
    order_id: order.id,
    product_id: item.product_id,
    quantity: Number(item.quantity),
    unit_price: Number(item.unit_price),
  }));

  const { error: itemsError } = await supabase.from('order_items').insert(payload);
  if (itemsError) {
    throw itemsError;
  }

  return order;
}

export async function approveOrder(orderId) {
  const { error } = await supabase.rpc('approve_authorized_reseller_order', { p_order_id: orderId });
  if (error) {
    throw error;
  }
}

export async function updateOrderStatus(orderId, status) {
  const update = {
    status,
    reviewed_at: new Date().toISOString(),
  };

  const { error } = await supabase.from('orders').update(update).eq('id', orderId);
  if (error) {
    throw error;
  }
}

export async function listInventoryTransactions() {
  const { data, error } = await supabase
    .from('inventory_transactions')
    .select('*, products(product_name, sku)')
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data || [];
}

export async function listProductUpdateHistoryEntries() {
  const { data, error } = await supabase
    .from('product_update_history')
    .select('*, products(product_name, sku), profiles(full_name, email)')
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data || [];
}

export async function listForecastRuns() {
  const { data, error } = await supabase
    .from('forecast_runs')
    .select('*, products(product_name, sku)')
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data || [];
}

export async function saveForecastRun(payload) {
  const { error } = await supabase.from('forecast_runs').insert(payload);
  if (error) {
    throw error;
  }
}
