const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { from: copyFrom } = require('pg-copy-streams');
const { pipeline } = require('stream/promises');
const { parse } = require('csv-parse');

const DATA = path.join(__dirname, '..', 'data');

// [table name, CSV file]. CSV column order matches the table column order.
const SIMPLE_TABLES = [
  ['customers', 'olist_customers_dataset.csv'],
  ['sellers', 'olist_sellers_dataset.csv'],
  ['products', 'olist_products_dataset.csv'],
  ['product_category_translation', 'product_category_name_translation.csv'],
  ['orders', 'olist_orders_dataset.csv'],
  ['order_items', 'olist_order_items_dataset.csv'],
  ['order_payments', 'olist_order_payments_dataset.csv'],
  ['order_reviews', 'olist_order_reviews_dataset.csv'],
];

async function countRows(client, table) {
  const { rows } = await client.query(`select count(*) from ${table}`);
  return rows[0].count;
}

// Streams a CSV straight into Postgres with COPY (fast)
async function loadSimple(client, table, file) {
  await client.query(`truncate table ${table}`);
  const copyStream = client.query(
    copyFrom(`copy ${table} from stdin with (format csv, header true)`)
  );
  await pipeline(fs.createReadStream(path.join(DATA, file)), copyStream);
  console.log(`  ${table}: ${await countRows(client, table)} rows`);
}

// The raw geolocation file has ~1M rows. Collapse it to one row per zip prefix.
async function loadGeolocation(client) {
  const zips = new Map();
  const parser = fs
    .createReadStream(path.join(DATA, 'olist_geolocation_dataset.csv'))
    .pipe(parse({ columns: true, skip_empty_lines: true, bom: true }));

  for await (const r of parser) {
    const zip = r.geolocation_zip_code_prefix;
    let e = zips.get(zip);
    if (!e) {
      e = { latSum: 0, lngSum: 0, n: 0, cities: new Map(), state: r.geolocation_state };
      zips.set(zip, e);
    }
    e.latSum += parseFloat(r.geolocation_lat);
    e.lngSum += parseFloat(r.geolocation_lng);
    e.n += 1;
    const city = r.geolocation_city;
    e.cities.set(city, (e.cities.get(city) || 0) + 1);
  }

  const rows = [];
  for (const [zip, e] of zips) {
    // most common spelling of the city for this zip prefix
    const city = [...e.cities.entries()].sort((a, b) => b[1] - a[1])[0][0];
    rows.push([zip, e.latSum / e.n, e.lngSum / e.n, city, e.state]);
  }

  await client.query('truncate table geolocation_zip');
  const BATCH = 5000;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    await client.query(
      `insert into geolocation_zip
       select * from unnest($1::text[], $2::float8[], $3::float8[], $4::text[], $5::text[])`,
      [0, 1, 2, 3, 4].map((col) => chunk.map((row) => row[col]))
    );
  }
  console.log(`  geolocation_zip: ${await countRows(client, 'geolocation_zip')} rows`);
}

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  console.log('Connected to Supabase. Loading data...');
  try {
    for (const [table, file] of SIMPLE_TABLES) {
      await loadSimple(client, table, file);
    }
    await loadGeolocation(client);
    console.log('Done!');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Load failed:', err.message);
  process.exit(1);
});