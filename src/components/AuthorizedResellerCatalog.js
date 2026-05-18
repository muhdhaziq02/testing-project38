import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { createOrder, listProducts } from '../lib/supabaseApi';

function AuthorizedResellerCatalog({ profile, onOrdersChanged }) {
  const [products, setProducts] = useState([]);
  const [quantities, setQuantities] = useState({});
  const [notes, setNotes] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });

  useEffect(() => {
    const loadProducts = async () => {
      try {
        const nextProducts = await listProducts();
        setProducts(nextProducts.filter((product) => product.is_active));
      } catch (error) {
        setFeedback({ type: 'error', message: error.message });
      }
    };

    loadProducts();
  }, []);

  const selectedItems = useMemo(() => {
    return products
      .filter((product) => Number(quantities[product.id] || 0) > 0)
      .map((product) => ({
        product_id: product.id,
        quantity: Number(quantities[product.id]),
        unit_price: Number(product.sell_price || product.unit_price),
        product_name: product.product_name,
      }));
  }, [products, quantities]);

  const categoryOptions = useMemo(() => {
    return Array.from(
      new Map(
        products
          .filter((product) => product.categories?.name)
          .map((product) => [product.categories.name, product.categories.name]),
      ).values(),
    ).sort((left, right) => left.localeCompare(right));
  }, [products]);

  const visibleProducts = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return products.filter((product) => {
      const matchesCategory =
        categoryFilter === 'all' || product.categories?.name === categoryFilter;

      const matchesSearch =
        !normalizedSearch ||
        product.product_name?.toLowerCase().includes(normalizedSearch) ||
        product.sku?.toLowerCase().includes(normalizedSearch) ||
        product.description?.toLowerCase().includes(normalizedSearch) ||
        product.supplier_name?.toLowerCase().includes(normalizedSearch);

      return matchesCategory && matchesSearch;
    });
  }, [categoryFilter, products, searchTerm]);

  const totalPrice = selectedItems.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);

  const handleSubmit = async () => {
    if (!selectedItems.length) {
      setFeedback({ type: 'warning', message: 'Choose at least one product quantity before submitting.' });
      return;
    }

    try {
      await createOrder(profile.id, selectedItems, notes);
      setFeedback({ type: 'success', message: 'Order submitted successfully.' });
      setQuantities({});
      setNotes('');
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
            View all items provided by the company, choose quantity, and submit your order request.
          </Typography>
        </CardContent>
      </Card>

      {feedback.message && <Alert severity={feedback.type}>{feedback.message}</Alert>}

      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              label="Search Product"
              fullWidth
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search by product name, ID, supplier, or description"
            />
            <TextField
              select
              label="Category"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              sx={{ minWidth: { md: 240 } }}
            >
              <MenuItem value="all">All Categories</MenuItem>
              {categoryOptions.map((categoryName) => (
                <MenuItem key={categoryName} value={categoryName}>
                  {categoryName}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={3}>
        {visibleProducts.map((product) => (
          <Grid item xs={12} md={6} xl={4} key={product.id}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  {product.product_name}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Category: {product.categories?.name || 'Uncategorized'}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Product ID: {product.sku}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Available Stock: {product.current_stock}
                </Typography>
                <Typography sx={{ mt: 2, fontWeight: 700 }}>
                  RM {Number(product.sell_price || product.unit_price).toFixed(2)}
                </Typography>
                <TextField
                  label="Quantity"
                  type="number"
                  fullWidth
                  sx={{ mt: 2 }}
                  value={quantities[product.id] || ''}
                  onChange={(event) =>
                    setQuantities((previous) => ({
                      ...previous,
                      [product.id]: event.target.value,
                    }))
                  }
                />
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {!visibleProducts.length && (
        <Card>
          <CardContent>
            <Typography color="text.secondary">
              No products matched your current search or category filter.
            </Typography>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
            Order Summary
          </Typography>
          {selectedItems.map((item) => (
            <Typography key={item.product_id}>
              {item.product_name} x {item.quantity} = RM {(item.quantity * item.unit_price).toFixed(2)}
            </Typography>
          ))}
          {!selectedItems.length && <Typography color="text.secondary">No items selected yet.</Typography>}
          <TextField
            label="Order Notes"
            fullWidth
            multiline
            minRows={3}
            sx={{ mt: 2 }}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
          <Typography sx={{ mt: 2, fontWeight: 800 }}>Total Price: RM {totalPrice.toFixed(2)}</Typography>
          <Button variant="contained" sx={{ mt: 2 }} onClick={handleSubmit}>
            Submit Order
          </Button>
        </CardContent>
      </Card>
    </Stack>
  );
}

export default AuthorizedResellerCatalog;
