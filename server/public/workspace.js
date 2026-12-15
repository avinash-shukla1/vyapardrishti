const productForm = document.querySelector('#product-form');
const saleForm = document.querySelector('#sale-form');
const choice = saleForm.elements.product;
const saleButton = saleForm.querySelector('button');
const statusBox = document.querySelector('#status');
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
let loadingSale = false;

function status(message, error = false) {
  statusBox.textContent = message;
  statusBox.dataset.error = String(error);
}

async function api(path, data) {
  const res = await fetch('/api/' + path, data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Something went wrong.');
  return result;
}

function fillTable(id, rows, empty) {
  const table = document.getElementById(id);
  table.replaceChildren();
  if (!rows.length) {
    const row = table.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.textContent = empty;
    return;
  }
  for (const values of rows) {
    const row = table.insertRow();
    for (const value of values) row.insertCell().textContent = String(value);
  }
}

function syncSaleButton() {
  saleButton.disabled = loadingSale || !choice.value;
}

async function refresh() {
  const [products, sales] = await Promise.all([api('products'), api('sales')]);
  fillTable('products', products.map((p) => [p.name, p.sku, money.format(p.price_paise / 100), p.stock]), 'No products yet.');
  fillTable('sales', sales.map((s) => [s.product_name, s.quantity, money.format(s.unit_price_paise * s.quantity / 100), s.remaining_stock]), 'No sales recorded.');
  const previous = choice.value;
  choice.replaceChildren(new Option('Choose a product', ''));
  for (const p of products) {
    if (p.stock > 0) choice.add(new Option(p.name + ' · ' + p.stock + ' left', String(p.id)));
  }
  if (Array.from(choice.options).some((o) => o.value === previous)) choice.value = previous;
  syncSaleButton();
}

async function refreshAfterSave(message) {
  try { await refresh(); status(message); }
  catch { status(message + ' The display could not refresh; reload the page before trying again.', true); }
}

productForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const btn = productForm.querySelector('button');
  const f = new FormData(productForm);
  const price = String(f.get('price'));
  if (!/^\d+(?:\.\d{1,2})?$/.test(price)) return status('Enter a price with at most two decimal places.', true);
  btn.disabled = true;
  try {
    const saved = await api('products', { name: f.get('name'), sku: f.get('sku'), pricePaise: Math.round(Number(price) * 100), stock: Number(f.get('stock')) });
    productForm.reset();
    await refreshAfterSave(saved.name + ' added to inventory.');
  } catch (error) { status(error.message, true); }
  finally { btn.disabled = false; }
});

choice.addEventListener('change', syncSaleButton);
saleForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (loadingSale || !choice.value) return;
  const f = new FormData(saleForm);
  loadingSale = true;
  syncSaleButton();
  try {
    const saved = await api('sales', { productId: Number(f.get('product')), quantity: Number(f.get('quantity')) });
    saleForm.reset();
    await refreshAfterSave('Sale recorded. ' + saved.remaining_stock + ' units left.');
  } catch (error) {
    const message = error.message;
    try { await refresh(); } catch {}
    status(message, true);
  } finally { loadingSale = false; syncSaleButton(); }
});

refresh().then(() => status('Inventory ready.')).catch(() => status('Could not load inventory. Check that the local server is running, then reload.', true));
