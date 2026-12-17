---
title: Asset research and portfolio comparison guide
description: Required and optional asset fields, provider coverage, research sources, historical data preparation, and portfolio-mix assumptions.
---

## Start with a small library

You do not need to fill every field before comparing assets. Keep three kinds of
information separate: observed facts, your research notes, and assumptions about
the future. None establishes that an investment will meet a goal.

1. Open **Asset library & mixes** and choose **Add research asset**.
2. Enter the provider-specific symbol. Add an exchange code when needed to
   distinguish listings. You can leave the asset name and metrics for the API.
3. Select a provider and choose **Look up symbol & preview fields**.
4. Review the matching symbol, source, dates, definitions and warnings. All
   returned fields are selected by default; uncheck anything you want to keep.
5. Choose **Fill asset form with selected fields**. The matching form inputs
   update; fetching alone does not change them.
6. Add your thesis, risks and any missing research. Select at least two assets
   on **Compare assets** for a side-by-side comparison.
7. Choose **Save library & mixes** to retain your work in a private JSON file.

Blank or malformed symbols are blocked before API requests. A valid-looking
symbol is not proof of a listing: the response must match the requested symbol
and optional exchange before a preview appears. A symbol is required for API
lookup, but not for a manually entered snapshot comparison.

There is no autosave or browser storage. Reloading loses unsaved work. Importing
a saved library replaces the open research workspace only after confirmation.
Keep unencrypted library files outside the public repository and shared folders;
see the [privacy guide](./privacy.md).

## Required fields by task

| Task                                       | Required inputs                                                                                                                                     | Optional inputs                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Side-by-side asset snapshots               | At least two selected assets, each with a nonblank name and currency                                                                                | Symbol, exchange, classifications, price, valuation metrics, yield, beta, expenses, ratings and research notes |
| Historical growth, volatility and drawdown | Snapshot requirements, plus monthly total-return index history and its source/adjustment methodology for each asset whose history you want analyzed | Assets without history can still appear in the snapshot table                                                  |
| Historical correlation                     | Compatible histories with at least three overlapping monthly returns, requiring at least four monthly index observations                            | Additional observations extend the evidence, not the certainty                                                 |
| Portfolio-mix scenarios                    | At least one named mix, valid referenced assets and weights totaling exactly 100%, per-asset future assumptions and scenario settings               | Final-balance target; observed fundamentals and historical series are not required                             |

Unavailable metrics should be blank, not zero. Zero means an observed or assumed
value of zero. If supplied, numeric metrics must be valid; prices, P/E and yields
cannot be negative, and expense ratios must be between 0 and 100%.
A supplied manual snapshot date must be a real date in `YYYY-MM-DD` form.
Malformed optional history can also block comparison; correct it or clear it.

Snapshot tables display currencies without converting price or EPS. Different
currencies can appear side by side, but those monetary amounts are not directly
comparable. Historical comparisons require a common currency, and portfolio-mix
scenarios currently require USD.

## Observations to collect and revisit

These are facts or sourced assessments about an asset, not forecasts.

| Form fields                                                                    | What to record or check                                                                                                                                   |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Asset name, symbol, exchange, currency, Security type                          | Confirm the exact listing, fund share class and quotation currency. Similar names can identify different investments.                                     |
| Sector / exposure, Region                                                      | Record what the classification means. A company's country is not a fund's geographic holdings exposure.                                                   |
| Current price / NAV                                                            | Record the observation date and distinguish market price from net asset value. The quote is not guaranteed real time.                                     |
| Trailing P/E, Trailing 12-month EPS                                            | Compare like reporting periods and similar businesses. Fund-level metrics need compatible definitions. Leave unavailable or nonmeaningful P/E blank.      |
| Observed yield, Yield basis / period                                           | Identify trailing dividend yield, distribution yield, SEC yield or another definition. They are not interchangeable.                                      |
| Beta, Beta benchmark / measurement period                                      | Identify the benchmark, sampling frequency and measurement period when available. Beta is not a complete risk measure.                                    |
| Fund expense ratio                                                             | Identify the share class and whether the figure is gross or net of waivers.                                                                               |
| Rating, source and date                                                        | Record the publisher, rating system, comparison category and date. Ratings from different systems are not equivalent.                                     |
| Manual snapshot source / reference, Manual snapshot date                       | Use for manually collected observations. Include a reference and use `YYYY-MM-DD` for the date; provider observations keep separate per-field provenance. |
| Historical source / adjustment methodology, Monthly total-return index history | Record the dataset, currency, period and treatment of splits and reinvested distributions. Follow the historical-data requirements below.                 |

Dates matter. A recently retrieved response can still contain older fundamentals.
The app retains provider as-of dates when supplied and does not invent missing
reporting dates.

### What refresh preserves

Applied provider observations retain their source, definition, retrieval time and
any supplied as-of time. Applying yield or beta also updates its basis/definition.
Missing fields do not erase existing values. Manual source/date fields are not
automatically replaced, and you need not duplicate provider provenance there.

The library stores current editable values and the last applied provider
observation for each field. It does not keep a dated journal of every refresh.
Manual edits can differ from the saved provider value; the comparison identifies
that mismatch. For a research trail, keep dated private library copies or a
separate private journal. The historical index is a separate series, not an
automatic archive of fetched quotes.

## Research notes to develop over time

| Form field                         | Useful questions                                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Investment thesis / goals served   | What role could this asset serve: long-term growth, income, stability or diversification? What evidence supports that role?                                |
| Governance evidence and references | What do board structure, compensation, ownership, shareholder treatment and capital-allocation decisions show? Record evidence, not just a quality label.  |
| Risks / reasons to reconsider      | What could invalidate the thesis? Consider valuation, leverage, competition, concentration, distribution cuts and changes in fund strategy or management.  |
| Account-placement research notes   | What taxable, traditional or Roth trade-offs need investigation? Separate general tax characteristics from conclusions specific to an account or investor. |

A long history, low P/E or high rating does not prove good governance or a bargain.
Revisit the thesis when evidence changes, not only when the price changes.
Account-placement notes are not an account-placement simulation or recommendation.

## What the configured APIs can fill

Coverage describes the endpoints currently integrated, not every dataset sold by
the provider. A provider may omit fields or restrict symbols and endpoints under
your subscription.

| Provider                                  | Available form observations when returned                                                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Twelve Data Basic quote endpoint          | Asset name, exchange, currency and current price                                                                                                                |
| FMP profile and trailing-ratios endpoints | Asset name, exchange, currency, sector, company country, price, beta, trailing P/E, trailing EPS, dividend yield and supported explicit security classification |

FMP can identify ETFs and non-fund company instruments from its profile flags.
Unsupported fund subtypes remain for manual review rather than being guessed.
Security type does not determine payout tax treatment: an ETF can hold stocks,
bonds or other assets.

These integrations do not fetch expense ratios, ratings, research notes, monthly
total-return history or future assumptions. Choosing FMP can fill more company
fields than choosing Twelve Data's quote endpoint, but neither promises a
complete asset record.

Only the selected provider, symbol and exchange go to the local research API;
holdings, notes and scenario assumptions are not sent to providers. Keys stay
server-side. Requests are explicit, cached and locally budgeted, with no automatic
polling, retries or provider fallback. See the
[provider setup and limits](../README.md#optional-local-provider-refresh).

## Where to obtain missing information

Start with primary sources, then use research services for additional context.
Record the source, publication date, period, share class and methodology where
relevant. Access, export rights and redistribution permissions vary.

| Information                                           | Starting sources                                                                                                                  | Checks before recording                                                                                                                                    |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fund expenses, objectives, holdings and distributions | Fund sponsor's official product page, prospectus, fact sheet and shareholder reports                                              | Match the ticker and share class. Distinguish gross/net expenses and holdings dates.                                                                       |
| Earnings, debt, cash flow and business risks          | Company investor-relations site and filings through [SEC EDGAR](https://www.sec.gov/edgar/search/)                                | Use 10-K annual reports and 10-Q quarterly reports; distinguish reported and adjusted earnings and fiscal periods.                                         |
| Governance                                            | Company proxy statement, commonly DEF 14A in EDGAR, and governance documents                                                      | Review board independence, compensation incentives, ownership, related-party transactions and shareholder rights.                                          |
| Ratings, peer groups and supplementary analytics      | [Morningstar](https://www.morningstar.com/) or your brokerage's research tools                                                    | Some data requires a subscription. Record the rating system, category and date; check yield and beta definitions.                                          |
| Historical total returns                              | A documented total-return dataset, or issuer price/NAV and distribution records from which a compatible series can be constructed | Verify split adjustment, distribution reinvestment, currency and month-end convention. Published annualized-return figures are not a monthly index series. |
| Qualified-dividend information                        | Issuer tax supplements, brokerage Form 1099-DIV and [IRS Publication 550](https://www.irs.gov/publications/p550)                  | Past classifications are not future guarantees. Holding-period and other eligibility rules can affect treatment.                                           |

Do not treat an internet price chart or an unspecified "adjusted close" as proof
of a distribution-reinvested total-return series. Verify the vendor's definition.
If you cannot establish compatible adjustments, leave history blank and use
snapshot comparison until suitable data is available.

## Prepare compatible historical data

Enter consecutive month-end total-return index observations using the form's
comma-separated `YYYY-MM:value` format. This example is synthetic:

```text
2025-01:100, 2025-02:102, 2025-03:99, 2025-04:104
```

- Use positive finite index values in chronological order, with no duplicate
  months or gaps.
- Use a split-adjusted, distribution-reinvested series, not ordinary closing
  prices. Constructing it from price and distribution records is a separate
  preparation step; the app does not perform that conversion.
- Use consistent month-end sampling and the same currency across histories.
  Any currency conversion must happen before entry; the app does not do it.
- Fill Historical source / adjustment methodology with enough detail to identify
  the data and its adjustments.
- Compare compatible periods. The app trims histories to their overlapping
  window and normalizes the chart to 100; original index scales can differ.

The parser accepts two consecutive monthly observations, but that is only a
technical minimum, not enough evidence for long-term investment research.
Annualized volatility needs at least two monthly returns. Correlation needs at
least three overlapping returns and is unavailable for a constant return series.
Longer histories covering different market conditions are more informative,
although no historical window guarantees future behavior.

Reported drawdown uses month-end observations and can miss deeper intramonth
losses. Annualized return, volatility and correlation describe the supplied
history, not future growth probabilities or crash protection.

## Enter portfolio-mix assumptions separately

Observed metrics do not automatically become future assumptions. For every asset
with a positive allocation, supply the following:

| Form field                                 | Meaning in the scenario                                                                                                                                                       |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Assumed annual price growth (%)            | Constant future price appreciation, excluding distributions. It should already reflect ongoing fund expenses. Do not copy a historical total return here and add yield again. |
| Assumed annual distribution yield (%)      | A separate future payout assumption, not automatically the latest observed yield.                                                                                             |
| Qualified share of stock distributions (%) | Assumed fraction eligible for qualified-dividend treatment. Enter a percentage from 0 to 100; use zero for ordinary bond interest. The model does not determine eligibility.  |
| Scenario payout treatment                  | Choose stock dividends or ordinary bond interest based on the modeled distributions, not merely the fund's legal wrapper.                                                     |
| Asset name and currency                    | Use a nonblank name and USD. Currency conversion is not modeled.                                                                                                              |

Also enter a named mix, weights totaling exactly 100%, starting investment,
monthly contribution, starting month, projection duration and tax rates. Use
explicit zero values when modeling no contributions, payouts or taxes; blanks
are not a substitute. Retain or set valid rebalancing, drift-threshold and
distribution-reinvestment settings. A final-balance target is optional.

Each mix represents an alternative use of the same starting dollars and
contributions, not additional holdings to add together. Initial investments are
allocated at target weights, with cost basis equal to initial value. The recorded
expense ratio is informational and is not deducted again from returns.

To explore a single-fund baseline against a diversified mix, duplicate mixes and
keep starting dollars, contributions, horizon and tax assumptions consistent.
Vary growth and payout assumptions to see how conclusions depend on them.
Rebalancing can realize gains and incur modeled taxes; it does not guarantee
higher returns.

These are deterministic taxable scenarios. They do not replay portfolio history,
model stochastic returns or estimate the likelihood of reaching a goal. They
cannot demonstrate future diversification benefits from fixed growth rates, and
do not simulate tax-deferred/Roth account placement. Research notes, historical
asset comparisons and forward scenarios inform different parts of a decision.
