import express from 'express';
import { fileURLToPath } from 'node:url';

const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const here = (path) => fileURLToPath(new URL(path, import.meta.url));

const saleSQL = `
  WITH reserved AS (
    UPDATE products SET stock = stock - $2::integer
      WHERE id = $1::integer AND stock >= $2::integer
      RETURNING id, name, price_paise, stock
  )
  INSERT INTO sales (product_id, product_name, quantity, unit_price_paise, remaining_stock)
  SELECT id, name, $2::integer, price_paise, stock FROM reserved
  RETURNING id, product_id, product_name, quantity, unit_price_paise, remaining_stock, created_at
`;

export function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '8kb' }));
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  app.get('/api/health', async (req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.get('/api/products', async (req, res) => {
    const { rows } = await db.query('SELECT id, name, sku, price_paise, stock FROM products ORDER BY id DESC LIMIT 250');
    res.json(rows);
  });

  app.post('/api/products', async (req, res) => {
    const { name, sku, pricePaise, stock } = req.body ?? {};
    const title = clean(name, 100);
    const code = clean(sku, 40).toUpperCase();
    if (!title || !/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code) ||
        !isInt(pricePaise, 1, 100_000_000) || !isInt(stock, 0, 1_000_000)) {
      return res.status(400).json({ error: 'Enter a name, valid SKU, positive price and whole-number stock.' });
    }
    const { rows } = await db.query(
      `INSERT INTO products (name, sku, price_paise, stock) VALUES ($1, $2, $3, $4)
      ON CONFLICT (sku) DO NOTHING RETURNING id, name, sku, price_paise, stock`,
      [title, code, pricePaise, stock]
    );
    if (!rows.length) return res.status(409).json({ error: 'That SKU already exists.' });
    res.status(201).json(rows[0]);
  });

  app.get('/api/sales', async (req, res) => {
    const { rows } = await db.query(`
      SELECT id, product_id, product_name, quantity, unit_price_paise, remaining_stock, created_at
      FROM sales ORDER BY id DESC LIMIT 50
    `);
    res.json(rows);
  });

  app.post('/api/sales', async (req, res) => {
    const { productId, quantity } = req.body ?? {};
    if (!isInt(productId, 1, 2_147_483_647) || !isInt(quantity, 1, 1_000_000)) {
      return res.status(400).json({ error: 'Select a product and enter a positive whole-number quantity.' });
    }
    const { rows } = await db.query(saleSQL, [productId, quantity]);
    if (!rows.length) {
      const lookup = await db.query('SELECT id FROM products WHERE id = $1', [productId]);
      const known = lookup.rows.length > 0;
      return res.status(known ? 409 : 404).json({ error: known ? 'Not enough stock for this sale.' : 'Product not found.' });
    }
    res.status(201).json(rows[0]);
  });

  app.get('/workspace', (req, res) => res.sendFile(here('./public/workspace.html')));
  app.get('/workspace.js', (req, res) => res.sendFile(here('./public/workspace.js')));
  app.get('/workspace.css', (req, res) => res.sendFile(here('./public/workspace.css')));
  app.get('/favicon.svg', (req, res) => res.sendFile(here('../favicon.svg')));
  app.get('/', (req, res) => res.redirect('/workspace'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    if (res.headersSent) return next(error);
    console.error('Workspace request failed:', error.code ?? error.name);
    res.status(500).json({ error: 'Workspace could not complete the request.' });
  });
  return app;
}
