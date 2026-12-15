# Campustown Home Sales

**Live site: https://rishabhmendiratta.github.io/campustown-home-sales/**

A one-page data site about homes sold near 11 US universities: 35,442 sales in 18 cities and towns, from Champaign-Urbana to Davis. It answers ten business questions, each with a written answer and a chart, and lets visitors explore the market with filters, a map and a side-by-side comparison.

## What the site answers

| | Question | Answer (full dataset) |
|---|---|---|
| Q1 | Highest median sale price by city | Davis, CA at $889,000 |
| Q2 | Mean furthest above median (all rows) | Athens, GA, 32.8% above, driven by one $81,510,000 sale |
| Q3 | Rank changes by mean price with the price rule | Madison and State College up 1, Athens down 2 |
| Q4 | Median price change 2024 to 2025 by campus area | Illinois largest rise (+7.6%); UNC Chapel Hill and UC Davis fell |
| Q5 | Median days on market by campus area | Georgia slowest (27 days); Illinois, Michigan, Virginia and Wisconsin-Madison tie for fastest (7 days) |
| Q6 | Property tax as a percent of sale price | Illinois highest (1.93%), Purdue lowest (0.63%) |
| Q7 | Cheapest city for a chosen bedroom count | Interactive |
| Q8 | Fastest-selling city for a chosen price range | Interactive |
| Q9 | Sales per month for a chosen city and year | Interactive |
| Q10 | Median distance to campus for a campus, budget and minimum bedrooms | Interactive |

The site also has two short essays: one on a data-quality problem (impossible prices) and one on building the site with a coding agent.

## Features

- Filters for campus area, city, sale year, bedrooms, price, living area (range slider plus number inputs) and garage, basement or fireplace (Any, Yes, No, Unknown), with live key numbers
- A map of the 18 cities; click a city to filter to it
- Side-by-side comparison of any two campus areas or cities
- A sortable city results table
- Filters saved in the page address, so a copied link reopens the same view
- Light and dark modes, and a layout that works on desktop, tablet and phone

## Data notes

- **Price rule:** only sales from $10,000 to $5,000,000 count (35,371 of 35,442 rows), except where a question asks for all rows (Q2, Q3, Q9).
- **Days on market** is `contract_date` minus `list_date`, only for rows that have both dates. A blank date is never treated as zero.
- **Year and month** come from `sale_date`. Medians are used unless a question asks for the mean.
- **Missing values:** blank basement and fireplace values are treated as Unknown, not No. Price per square foot skips homes whose living area is 0 or blank. Q6 uses only tax amounts above $0 and below 10% of the sale price.
- **No rows are de-duplicated by address;** `listing_id` is the key.
- The site reads `data/site_sales.csv`, a smaller copy of the dataset with only the columns it uses, made by `scripts/make_site_data.py`. No values are changed.

## How it was built

Plain HTML, CSS and JavaScript, published with GitHub Pages. Libraries: Chart.js (charts), Leaflet with CARTO and OpenStreetMap tiles (map), noUiSlider (range slider) and Papa Parse (CSV). Fonts: Fraunces and Inter from Google Fonts.

I built it with an AI coding agent, **Claude (claude.ai) using Claude Opus 5.5**. I directed the agent and checked its work. Every graded answer was recomputed separately in pandas and compared with the page. The commit history shows the first working version followed by three design rounds. See `AGENT_LOG.md` for details.

## Citation

College-town home sales dataset, version 1.0 (2026). University of Illinois-Deloitte Foundation Center for Business Emerging Technologies. Data collected March 2026.
