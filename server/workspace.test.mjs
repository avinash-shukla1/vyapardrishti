import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDatabase } from './db.mjs';
import { createApp } from './workspace.mjs';

test('workspace HTTP flow and race-safe stock', async (t) => {
  const db = await openDatabase();
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    await db.close();
  });
  const root = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, data) => {
    const response = await fetch(root + path, data === undefined ? {} : {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
    });
    return { status: response.status, data: await response.json() };
  };

  await t.test('workspace, assets, and health are served', async () => {
    assert.match(await (await fetch(root + '/workspace')).text(), /Your shop ledger/);
    assert.equal((await fetch(root + '/workspace.js')).status, 200);
    assert.equal((await fetch(root + '/workspace.css')).status, 200);
    assert.equal((await fetch(root + '/.git/config')).status, 404);
    assert.deepEqual(await request('/api/health'), { status: 200, data: { status: 'ok' } });
  });

  let product;
  await t.test('product is stored; types and duplicate SKUs are checked', async () => {
    assert.equal((await request('/api/products', { name:'Tea', sku:'TEA', pricePaise:1249, stock:-1 })).status, 400);
    const valid = { name: 'Tea', sku: 'tea_1', pricePaise: 1249, stock: 1 };
    const created = await request('/api/products', valid);
    assert.equal(created.status, 201);
    product = created.data;
    assert.equal(product.sku, 'TEA_1');
    assert.equal((await request('/api/products', { ...valid, sku: 'TEA_1' })).status, 409);
    assert.deepEqual((await request('/api/products')).data, [product]);
  });

  await t.test('two attempts for the last unit result in one sale', async () => {
    const sale = { productId: product.id, quantity: 1 };
    const results = await Promise.all([request('/api/sales', sale), request('/api/sales', sale)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await request('/api/products')).data[0].stock, 0);
    const list = (await request('/api/sales')).data;
    assert.equal(list.length, 1);
    assert.equal(list[0].remaining_stock, 0);
    assert.equal(list[0].unit_price_paise, 1249);
  });

  await t.test('bad quantities, missing products, and malformed JSON fail safely', async () => {
    assert.equal((await request('/api/sales', { productId: product.id, quantity: 0 })).status, 400);
    assert.equal((await request('/api/sales', { productId: 9999, quantity: 1 })).status, 404);
    const bad = await fetch(root + '/api/products', { method:'POST', headers:{'content-type':'application/json'}, body:'{' });
    assert.equal(bad.status, 400);
    assert.equal((await request('/api/sales')).data.length, 1);
  });
});

test('local PostgreSQL data survives database shutdown and restart', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'vyapar-test-'));
  try {
    const dataDir = join(tmp, 'pg');
    const a = await openDatabase({ dataDir });
    try {
      await a.query('INSERT INTO products (name, sku, price_paise, stock) VALUES ($1, $2, $3, $4)', ['Rice', 'RICE', 5000, 4]);
    } finally { await a.close(); }
    const b = await openDatabase({ dataDir });
    try {
      assert.deepEqual((await b.query('SELECT sku, stock FROM products')).rows, [{ sku: 'RICE', stock: 4 }]);
    } finally { await b.close(); }
  } finally { await rm(tmp, { recursive: true, force: true }); }
});
