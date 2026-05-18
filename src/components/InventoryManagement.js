import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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
  Typography,
} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import {
  createCategory,
  listCategories,
  listProductUpdateHistory,
  listProducts,
  removeProduct,
  saveProduct,
} from '../lib/supabaseApi';

const initialProduct = {
  sku: '',
  product_name: '',
  description: '',
  supplier_name: '',
  change_note: '',
  unit_price: '',
  sell_price: '',
  current_stock: '',
  new_unit_price: '',
  quantity_add: '',
  reorder_level: '',
  category_id: '',
};

function formatCurrency(value) {
  return `RM ${Number(value || 0).toFixed(2)}`;
}

function calculateSuggestedSellPrice(costPrice) {
  const numericCostPrice = Number(costPrice || 0);
  if (!numericCostPrice) {
    return 0;
  }

  return Number((numericCostPrice * 1.08).toFixed(2));
}

function getSellPriceMultiplier(product) {
  const unitPrice = Number(product?.unit_price || 0);
  const sellPrice = Number(product?.sell_price || 0);

  if (unitPrice > 0 && sellPrice > unitPrice) {
    return sellPrice / unitPrice;
  }

  return 1.08;
}

function resolveSellPrice({ costPrice, enteredSellPrice, fallbackSellPrice }) {
  const numericCostPrice = Number(costPrice || 0);
  const numericEnteredSellPrice = Number(enteredSellPrice);
  const numericFallbackSellPrice = Number(fallbackSellPrice);

  if (Number.isFinite(numericEnteredSellPrice) && numericEnteredSellPrice > numericCostPrice) {
    return Number(numericEnteredSellPrice.toFixed(2));
  }

  if (Number.isFinite(numericFallbackSellPrice) && numericFallbackSellPrice > numericCostPrice) {
    return Number(numericFallbackSellPrice.toFixed(2));
  }

  return calculateSuggestedSellPrice(numericCostPrice);
}

function InventoryManagement({ profile, onInventoryChanged }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(initialProduct);
  const [newCategory, setNewCategory] = useState('');
  const [feedback, setFeedback] = useState({ type: 'info', message: '' });
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyProduct, setHistoryProduct] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const loadInventory = async () => {
    try {
      const [nextProducts, nextCategories] = await Promise.all([listProducts(), listCategories()]);
      setProducts(nextProducts);
      setCategories(nextCategories);
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  useEffect(() => {
    loadInventory();
  }, []);

  const openCreate = () => {
    setEditingProduct(null);
    setForm(initialProduct);
    setDialogOpen(true);
  };

  const openEdit = (product) => {
    setEditingProduct(product);
    setForm({
      sku: product.sku,
      product_name: product.product_name,
      description: product.description || '',
      supplier_name: product.supplier_name || '',
      change_note: '',
      unit_price: product.unit_price,
      sell_price: product.sell_price || calculateSuggestedSellPrice(product.unit_price),
      current_stock: product.current_stock,
      new_unit_price: product.unit_price,
      quantity_add: 0,
      reorder_level: product.reorder_level,
      category_id: product.category_id || '',
    });
    setDialogOpen(true);
  };

  const updateField = (field) => (event) => {
    setForm((previous) => ({ ...previous, [field]: event.target.value }));
  };

  const handleSave = async () => {
    const normalizedCode = form.sku.trim();
    const duplicateProduct = products.find(
      (product) =>
        product.sku?.trim().toLowerCase() === normalizedCode.toLowerCase() &&
        product.id !== editingProduct?.id,
    );

    if (!editingProduct && duplicateProduct) {
      setFeedback({
        type: 'warning',
        message: `Product ID "${normalizedCode}" already exists. Edit the existing product instead of creating a duplicate.`,
      });
      setDialogOpen(false);
      openEdit(duplicateProduct);
      return;
    }

    try {
      const quantityToAdd = editingProduct ? Number(form.quantity_add || 0) : 0;
      const nextPrice = editingProduct ? Number(form.new_unit_price) : Number(form.unit_price);
      const nextSellPrice = resolveSellPrice({
        costPrice: nextPrice,
        enteredSellPrice: form.sell_price,
        fallbackSellPrice: editingProduct?.sell_price,
      });
      const nextStock = editingProduct
        ? Number(form.current_stock) + quantityToAdd
        : Number(form.current_stock);
      const { new_unit_price, quantity_add, change_note, ...persistedForm } = form;

      await saveProduct(
        {
          ...persistedForm,
          sku: normalizedCode,
          unit_price: nextPrice,
          sell_price: nextSellPrice,
          current_stock: nextStock,
          last_update_note: editingProduct ? change_note.trim() || 'Stock or price updated' : null,
          reorder_level: Number(form.reorder_level),
          created_by: editingProduct?.created_by || profile.id,
        },
        editingProduct?.id,
      );
      setDialogOpen(false);
      setFeedback({
        type: 'success',
        message: editingProduct ? 'Product updated successfully.' : 'Product created successfully.',
      });
      await loadInventory();
      await onInventoryChanged?.();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  const handleDelete = async (productId) => {
    if (!window.confirm('Delete this product from inventory?')) {
      return;
    }

    try {
      await removeProduct(productId);
      setFeedback({ type: 'success', message: 'Product removed.' });
      await loadInventory();
      await onInventoryChanged?.();
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  const handleCategoryCreate = async () => {
    if (!newCategory.trim()) {
      return;
    }

    try {
      const category = await createCategory(newCategory.trim());
      setCategories((previous) => [...previous, category].sort((a, b) => a.name.localeCompare(b.name)));
      setForm((previous) => ({ ...previous, category_id: category.id }));
      setNewCategory('');
      setFeedback({ type: 'success', message: 'Category created.' });
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    }
  };

  const openHistory = async (product) => {
    setHistoryProduct(product);
    setHistoryDialogOpen(true);
    setHistoryLoading(true);

    try {
      const rows = await listProductUpdateHistory(product.id);
      setHistoryRows(rows);
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const latestUpdatedPrice = historyRows[0]?.new_unit_price;
  const historySellPriceMultiplier = useMemo(() => getSellPriceMultiplier(historyProduct), [historyProduct]);

  const supplierOptions = useMemo(() => {
    return Array.from(
      new Set(products.map((product) => product.supplier_name).filter(Boolean)),
    ).sort((left, right) => left.localeCompare(right));
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const matchesSupplier = supplierFilter === 'all' || product.supplier_name === supplierFilter;
      const matchesCategory = categoryFilter === 'all' || product.categories?.name === categoryFilter;
      return matchesSupplier && matchesCategory;
    });
  }, [categoryFilter, products, supplierFilter]);

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800 }}>
                Inventory Management
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                Staff can view current stock, update products, and click any product name to see current and recent
                price details.
              </Typography>
            </Box>
            <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
              Add Product
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {products.some((product) => product.current_stock <= product.reorder_level) && (
        <Alert severity="warning">
          Low stock alert: one or more items have stock equal to or below their reorder level. Please restock soon.
        </Alert>
      )}

      {feedback.message && <Alert severity={feedback.type}>{feedback.message}</Alert>}

      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ xs: 'stretch', md: 'center' }}>
            <TextField
              select
              label="Filter by Supplier"
              value={supplierFilter}
              onChange={(event) => setSupplierFilter(event.target.value)}
              sx={{ minWidth: { md: 240 } }}
            >
              <MenuItem value="all">All Suppliers</MenuItem>
              {supplierOptions.map((supplierName) => (
                <MenuItem key={supplierName} value={supplierName}>
                  {supplierName}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Filter by Category"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              sx={{ minWidth: { md: 240 } }}
            >
              <MenuItem value="all">All Categories</MenuItem>
              {categories.map((category) => (
                <MenuItem key={category.id} value={category.name}>
                  {category.name}
                </MenuItem>
              ))}
            </TextField>
            <Typography color="text.secondary">
              Showing {filteredProducts.length} of {products.length} inventory items.
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Product ID</TableCell>
                  <TableCell>Product</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Current Stock</TableCell>
                  <TableCell>Reorder Level</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredProducts.map((product) => (
                  <TableRow key={product.id} hover>
                    <TableCell>{product.sku}</TableCell>
                    <TableCell>
                      <Button
                        variant="text"
                        onClick={() => openHistory(product)}
                        sx={{ px: 0, minWidth: 'auto', fontWeight: 700, justifyContent: 'flex-start' }}
                      >
                        {product.product_name}
                      </Button>
                      <Typography variant="body2" color="text.secondary">
                        {product.description || 'No description'}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Supplier: {product.supplier_name || '-'}
                      </Typography>
                    </TableCell>
                    <TableCell>{product.categories?.name || '-'}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography>{product.current_stock}</Typography>
                        {product.current_stock <= product.reorder_level && (
                          <Alert
                            severity="warning"
                            icon={false}
                            sx={{
                              py: 0,
                              px: 1,
                              minWidth: 'auto',
                              '& .MuiAlert-message': { p: 0 },
                            }}
                          >
                            Low
                          </Alert>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>{product.reorder_level}</TableCell>
                    <TableCell align="right">
                      <IconButton onClick={() => openEdit(product)} color="primary">
                        <EditIcon />
                      </IconButton>
                      <IconButton onClick={() => handleDelete(product.id)} color="error">
                        <DeleteOutlineIcon />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredProducts.length && (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <Typography color="text.secondary">No inventory items match the selected filters.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editingProduct ? 'Update Inventory Item' : 'Create Inventory Item'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12} md={6}>
              <TextField
                label="Product ID"
                fullWidth
                value={form.sku}
                onChange={updateField('sku')}
                helperText="Use one unique product ID for each inventory item."
                disabled={Boolean(editingProduct)}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Product Name"
                fullWidth
                value={form.product_name}
                onChange={updateField('product_name')}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Description"
                fullWidth
                multiline
                minRows={3}
                value={form.description}
                onChange={updateField('description')}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Supplier Name"
                fullWidth
                value={form.supplier_name}
                onChange={updateField('supplier_name')}
                helperText="Example: Logitech, Dell, HP, or your approved supplier name."
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                label={editingProduct ? 'Current Cost Price' : 'Cost Price'}
                type="number"
                fullWidth
                value={form.unit_price}
                onChange={updateField('unit_price')}
                disabled={Boolean(editingProduct)}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                label="Current Stock"
                type="number"
                fullWidth
                value={form.current_stock}
                onChange={updateField('current_stock')}
                disabled={Boolean(editingProduct)}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                label="Reorder Level"
                type="number"
                fullWidth
                value={form.reorder_level}
                onChange={updateField('reorder_level')}
              />
            </Grid>
            {editingProduct && (
              <Grid item xs={12} md={6}>
                <TextField
                  label="New Cost Price"
                  type="number"
                  fullWidth
                  value={form.new_unit_price}
                  onChange={updateField('new_unit_price')}
                  helperText="This updates the product cost price recorded in staff history."
                />
              </Grid>
            )}
            <Grid item xs={12} md={editingProduct ? 6 : 4}>
              <TextField
                label="Sell Price"
                type="number"
                fullWidth
                value={form.sell_price}
                onChange={updateField('sell_price')}
                helperText={
                  Number(editingProduct ? form.new_unit_price : form.unit_price)
                    ? `Recommended around ${formatCurrency(calculateSuggestedSellPrice(editingProduct ? form.new_unit_price : form.unit_price))} for a 5-10% margin.`
                    : 'Set the reseller selling price, usually 5-10% above cost price.'
                }
              />
            </Grid>
            {editingProduct && (
              <Grid item xs={12} md={6}>
                <TextField
                  label="Current Sell Price"
                  type="number"
                  fullWidth
                  value={editingProduct.sell_price || calculateSuggestedSellPrice(editingProduct.unit_price)}
                  disabled
                />
              </Grid>
            )}
            {editingProduct && (
              <Grid item xs={12} md={6}>
                <TextField
                  label="Quantity Add"
                  type="number"
                  fullWidth
                  value={form.quantity_add}
                  onChange={updateField('quantity_add')}
                  helperText={`Updated stock will be ${Number(form.current_stock || 0) + Number(form.quantity_add || 0)}.`}
                />
              </Grid>
            )}
            {editingProduct && (
              <Grid item xs={12}>
                <TextField
                  label="Update Notes"
                  fullWidth
                  multiline
                  minRows={3}
                  value={form.change_note}
                  onChange={updateField('change_note')}
                  helperText="This note will be saved in the product history, for example: stock added from supplier or selling price revised."
                />
              </Grid>
            )}
            <Grid item xs={12} md={6}>
              <TextField
                select
                label="Category"
                fullWidth
                value={form.category_id}
                onChange={updateField('category_id')}
              >
                <MenuItem value="">No Category</MenuItem>
                {categories.map((category) => (
                  <MenuItem key={category.id} value={category.id}>
                    {category.name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={6}>
              <Stack direction="row" spacing={1}>
                <TextField
                  label="New Category"
                  fullWidth
                  value={newCategory}
                  onChange={(event) => setNewCategory(event.target.value)}
                />
                <Button variant="outlined" onClick={handleCategoryCreate}>
                  Add
                </Button>
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={historyDialogOpen}
        onClose={() => setHistoryDialogOpen(false)}
        fullWidth
        maxWidth="lg"
      >
        <DialogTitle>Product Price and Stock History</DialogTitle>
        <DialogContent>
          {historyProduct && (
            <Stack spacing={3} sx={{ mt: 0.5 }}>
              <Card variant="outlined">
                <CardContent>
                  <Stack
                    direction={{ xs: 'column', md: 'row' }}
                    justifyContent="space-between"
                    spacing={2}
                    alignItems={{ xs: 'flex-start', md: 'center' }}
                  >
                    <Box>
                      <Typography variant="h6" sx={{ fontWeight: 800 }}>
                        {historyProduct.product_name}
                      </Typography>
                      <Typography color="text.secondary">
                        Product ID: {historyProduct.sku}
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1} flexWrap="wrap">
                      <Chip label={`Current Cost Price: ${formatCurrency(historyProduct.unit_price)}`} />
                      <Chip
                        color="info"
                        label={
                          latestUpdatedPrice
                            ? `Latest Recorded Cost Price: ${formatCurrency(latestUpdatedPrice)}`
                            : 'No update history yet'
                        }
                      />
                      <Chip
                        color="success"
                        label={`Sell Price: ${formatCurrency(
                          historyProduct.sell_price || calculateSuggestedSellPrice(historyProduct.unit_price),
                        )}`}
                      />
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>

              <Typography color="text.secondary">
                Review each staff update for stock and price changes, then use the forecasting module with clearer
                price history context.
              </Typography>

              {historyLoading ? (
                <Stack alignItems="center" justifyContent="center" sx={{ py: 6 }} spacing={2}>
                  <CircularProgress />
                  <Typography color="text.secondary">Loading product history...</Typography>
                </Stack>
              ) : historyRows.length ? (
                <TableContainer>
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableCell>Update Date</TableCell>
                        <TableCell>Updated By</TableCell>
                        <TableCell>Previous Cost Price</TableCell>
                        <TableCell>New Cost Price</TableCell>
                        <TableCell>Sell Price</TableCell>
                        <TableCell>Previous Stock</TableCell>
                        <TableCell>New Stock</TableCell>
                        <TableCell>Notes</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {historyRows.map((row) => (
                        <TableRow key={row.id} hover>
                          <TableCell>{new Date(row.created_at).toLocaleString()}</TableCell>
                          <TableCell>{row.profiles?.full_name || row.profiles?.email || 'Staff update'}</TableCell>
                          <TableCell>{formatCurrency(row.previous_unit_price)}</TableCell>
                          <TableCell>{formatCurrency(row.new_unit_price)}</TableCell>
                          <TableCell>
                            {formatCurrency(Number(row.new_unit_price || 0) * historySellPriceMultiplier)}
                          </TableCell>
                          <TableCell>{row.previous_stock ?? 0}</TableCell>
                          <TableCell>{row.new_stock ?? 0}</TableCell>
                          <TableCell>{row.change_note || 'Inventory details updated by staff.'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Alert severity="info">
                  No staff update history found for this product yet. Once stock or price is updated, the history
                  will appear here.
                </Alert>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistoryDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

export default InventoryManagement;
