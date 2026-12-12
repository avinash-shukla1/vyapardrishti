CREATE TABLE IF NOT EXISTS products (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  sku text NOT NULL UNIQUE CHECK (length(sku) BETWEEN 1 AND 40),
  price_paise integer NOT NULL CHECK (price_paise BETWEEN 1 AND 100000000),
  stock integer NOT NULL CHECK (stock BETWEEN 0 AND 1000000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sales (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id integer NOT NULL REFERENCES products(id),
  product_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise BETWEEN 1 AND 100000000),
  remaining_stock integer NOT NULL CHECK (remaining_stock >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
