"""Make data/site_sales.csv, a smaller copy of the dataset with only the columns the site uses.

Run from the repository root:  python scripts/make_site_data.py
No values are changed. days_on_market is contract_date minus list_date in days, left blank
when either date is blank (a blank is not zero).
"""
import csv
from datetime import date

SRC = "data/college_town_home_sales.csv"
OUT = "data/site_sales.csv"
KEEP = ["listing_id", "city", "state", "university", "latitude", "longitude", "miles_to_campus",
        "sale_date", "sale_price", "beds", "living_area_sqft", "year_built",
        "has_garage", "has_basement", "has_fireplace", "tax_annual_amount"]


def days(a, b):
    if not a or not b:
        return ""
    return str((date.fromisoformat(b) - date.fromisoformat(a)).days)


with open(SRC, newline="", encoding="utf-8") as f, open(OUT, "w", newline="", encoding="utf-8") as g:
    r = csv.DictReader(f)
    w = csv.writer(g)
    w.writerow(KEEP + ["days_on_market"])
    n = 0
    for row in r:
        w.writerow([row[k] for k in KEEP] + [days(row["list_date"], row["contract_date"])])
        n += 1
print(f"wrote {n} rows to {OUT}")
