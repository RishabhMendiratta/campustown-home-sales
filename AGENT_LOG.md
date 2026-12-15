# Agent log

Add a dated entry each time you work with your AI coding agent, with the newest entry at the bottom. Each entry records what you asked the agent, what it produced, and what you checked or changed. Paste your key prompts in exactly as you typed them. Include at least one time the agent got something wrong, and how you caught it.

Copy this outline for each entry:

```markdown
## YYYY-MM-DD: What you worked on

- **Asked:** "Paste your prompt here."
- **Agent produced:** What it made or changed.
- **Checked or changed:** How you checked it, and what you fixed.
```

## 2026-11-20: First page built from the dataset (Part 1)

- **Agent:** Claude (Anthropic), Opus 5.5.
- **Agent produced:** It read AGENTS.md and docs/data_description_sheet.md, then replaced the placeholder index.html with one static page (plain HTML/CSS/JS, with Papa Parse and Chart.js loaded by script tag). The page reads data/college_town_home_sales.csv in the browser and shows summary tiles (sales analysed, number of cities, overall median price, median days on market, median price per sq ft), a bar chart of median sale price by city, a sortable city table, and a campus-area filter. It leaves out sales under $10,000 and states that rule on the page. Days on market is list_date to contract_date, using only rows that have both dates, and price per sq ft skips rows where living area is 0 or blank. No dataset files were changed.
- **Checked or changed:** The agent recomputed the figures separately in Python (pandas) and compared them with the page: 35,402 sales kept (40 under $10,000 dropped), 18 cities, an overall median of $410,000, and city medians that match the data description sheet (for example Champaign $240,000 and Urbana $229,900). One thing went wrong: its first browser test showed blank numbers, because its own sandbox blocked the CDN that hosts the chart and CSV libraries. It caught this from the console errors, served local copies of the same library versions, and reran the test, which then loaded with no errors. It also rounded all prices to whole dollars, so Pittsboro's median shows as $876,986 instead of $876,985.5. I checked the live site in an incognito window after publishing.

## 2026-12-15: Part 2, the final site

- **Agent:** Claude (claude.ai), Claude Opus 5.5.
- **Asked:** I gave the agent the Part 2 assignment page and my Part 1 repository and feedback, and asked it to build Part 2 on the same repository.
- **Agent produced:** It first computed an answer key for Q1 to Q6 in pandas, following the price rule and the days-on-market definition in the data description sheet. It then replaced the Part 1 page with a new site (`index.html`, `css/site.css`, `js/app.js`) and added `scripts/make_site_data.py`, which writes `data/site_sales.csv` with only the columns the site needs. The site has all ten questions with charts, the two Insights essays, filters with live key numbers, a clickable map, a living-area range slider with number inputs, a garage, basement or fireplace filter with an Unknown option, shareable links, a two-place comparison, a sortable table, light and dark modes and a phone layout. After the first working version it made three design rounds, each its own commit: (1) bar labels that never get cut off and answer colours that match the text; (2) a collapsible filter panel, removable filter chips and table cards on phones; (3) hero totals, a question jump bar, a map legend and section highlighting in the navigation.
- **Checked or changed:** The agent loaded the site in a headless browser, read every written answer off the page and compared them with the pandas answers. They all matched, including Q7 to Q10 at several settings (for example 1 bedroom, a price range wider than the $10,000 to $5,000,000 scope, Davis in 2026, and University of Florida with a $9,000,000 budget and 5+ bedrooms). It also checked the phone layout for sideways scrolling and looked at screenshots in light and dark mode. Things it caught: Q5 and Q8 have ties (a four-way tie for the fastest campus area in Q5), so the answers list every tied place instead of just the first one; bar labels such as "$889,000" were cut off on a phone, so they now switch to "$889K" or move inside the bar; the table's sort headers were hidden on phones, so it added a Sort by menu there.
