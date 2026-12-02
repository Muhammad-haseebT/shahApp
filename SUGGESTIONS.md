# Future Suggestions (Not Built)

- **Customer-specific rates**: Allow overriding daily egg rates per customer (e.g., VIP / wholesale contract pricing).
- **Normalized per-product rate table**: Replace flat `sale_rate_*` / `purchase_rate_*` columns on `daily_rates` with a normalized `(rate_date, product_id, unit, side, rate)` table when multiple products are introduced.
