create table customers (
  customer_id               text primary key,
  customer_unique_id        text,
  customer_zip_code_prefix  text,
  customer_city             text,
  customer_state            text
);

create table sellers (
  seller_id               text primary key,
  seller_zip_code_prefix  text,
  seller_city             text,
  seller_state            text
);

create table products (
  product_id                   text primary key,
  product_category_name        text,
  product_name_lenght          integer,
  product_description_lenght   integer,
  product_photos_qty           integer,
  product_weight_g             integer,
  product_length_cm            integer,
  product_height_cm            integer,
  product_width_cm             integer
);

create table product_category_translation (
  product_category_name          text primary key,
  product_category_name_english  text
);

create table orders (
  order_id                        text primary key,
  customer_id                     text,
  order_status                    text,
  order_purchase_timestamp        timestamp,
  order_approved_at               timestamp,
  order_delivered_carrier_date    timestamp,
  order_delivered_customer_date   timestamp,
  order_estimated_delivery_date   timestamp
);

create table order_items (
  order_id             text,
  order_item_id        integer,
  product_id           text,
  seller_id            text,
  shipping_limit_date  timestamp,
  price                numeric(10,2),
  freight_value        numeric(10,2),
  primary key (order_id, order_item_id)
);

create table order_payments (
  order_id              text,
  payment_sequential    integer,
  payment_type          text,
  payment_installments  integer,
  payment_value         numeric(10,2),
  primary key (order_id, payment_sequential)
);

-- review_id is NOT unique in the raw data, so no primary key here
create table order_reviews (
  review_id                text,
  order_id                 text,
  review_score             integer,
  review_comment_title     text,
  review_comment_message   text,
  review_creation_date     timestamp,
  review_answer_timestamp  timestamp
);

-- The raw geolocation file has ~1 million rows, so we will load a
-- cleaned version: one row per zip prefix
create table geolocation_zip (
  zip_code_prefix  text primary key,
  lat              double precision,
  lng              double precision,
  city             text,
  state            text
);

-- Security: lock every table by default (nothing is public yet)
alter table customers                    enable row level security;
alter table sellers                      enable row level security;
alter table products                     enable row level security;
alter table product_category_translation enable row level security;
alter table orders                       enable row level security;
alter table order_items                  enable row level security;
alter table order_payments               enable row level security;
alter table order_reviews                enable row level security;
alter table geolocation_zip              enable row level security;