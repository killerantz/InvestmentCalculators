---
title: Investment Calculators
description: React and Fluent UI foundation with token-driven components and explicit architecture boundaries.
---

## Start locally

Use Node.js 22.13 or newer in the 22.x line, Node.js 24.x, or Node.js 26+.
npm is the package manager.

```powershell
npm ci
npm run dev
```

Open the URL printed by Vite. VS Code includes `dev`, `build`, and `check` tasks.

## Foundation

| Dependency                    | Pinned version |
| ----------------------------- | -------------- |
| React and React DOM           | 19.3.0         |
| Fluent UI React components    | 9.74.8         |
| Fluent UI React charts        | 9.3.26         |
| Fluent System Icons for React | 2.0.341        |
| Vite                          | 8.3.0          |
| TypeScript                    | 6.0.2          |

These were the stable registry releases verified during setup on 2026-09-22.
Fluent components v9, charts v9, and icons v2 declare React 19 support.
Use `@fluentui/react-components`, not legacy `@fluentui/react` v8 or Northstar.
Do not use `--force` or `--legacy-peer-deps` to hide compatibility problems.
Exact dependency versions and the lockfile make installations reproducible.

## Repository structure

```text
src/
  app/                     Composition, application state, providers
  design-system/           Reusable presentation components; public index.ts
    theme/                 Fluent semantic mapping and product layout tokens
  domain/growth/           Validated headless engine; no React or I/O
  domain/plan/             Household schedule, income and account projections
  domain/portfolio/        Taxable holdings, pooled basis and estimated taxes
  shared/                  Pure numeric parsing and presentation formatting
  features/
    growth/
      model/               Input parsing, orchestration, result formatting
      ui/                  Scenario worksheet composition
    foundation/
      ui/                  Stateless component composition
      index.ts             Public feature entry
    plan/
      model/               In-memory drafts, validation and report presentation
      ui/                  Household, accounts, income, phases and reports
    portfolio/
      model/               Brokerage drafts, engine invocation and reports
      ui/                  Standalone portfolio and entered-tax-rate worksheet
tools/eslint/              Executable architecture and token policies
docs/                     Requirements and contributor guidance
```

## Asset library and portfolio mixes

See the [asset research and comparison guide](./docs/asset-research-guide.md)
for required versus optional fields, observations and research notes, provider
coverage, sources for missing data, historical-data preparation and portfolio-mix
assumptions.

The Asset library & mixes workspace adds local-first investment research.
Enter assets, dated fundamentals, sources, governance notes and separate future
price-growth/distribution assumptions. Select assets for side-by-side comparisons.
Optional consecutive monthly total-return index observations support common-window
return, volatility, month-end drawdown and correlation comparisons; these are not
forecasts. Enter history as `2025-01:100, 2025-02:102`, using a sourced,
split-adjusted and distribution-reinvested index in a common currency.

Build and duplicate portfolio mixes to compare independent allocations of the
same starting investment and contributions, with no/December/drift rebalancing.
The existing taxable portfolio engine supplies nominal USD outcomes, estimated
taxes, turnover and an optional final-balance target gap. Each mix starts invested
at target weights with basis equal to value. Constant price-growth assumptions
exclude distributions and already reflect ongoing fund expenses; the recorded
expense ratio is informational, not another deduction. Historical comparisons
are separate from forward scenarios. These scenarios do not estimate probability,
future diversification benefits, or tax-deferred/Roth account placement.

Save library and mixes to a private JSON file and import that versioned file
after confirmation to replace the open workspace. Incomplete drafts are retained;
comparisons and calculations validate inputs. There is no automatic
ranking, browser storage or autosave. Files are unencrypted and limited to 2 MiB,
200 assets and 20 mixes. Use the synthetic example to explore the workflow without
entering personal data. Candidate screening, historical portfolio
replay, probabilistic simulation and life-phase integration remain future work.

### Optional local provider refresh

Set `FMP_API_KEY` and/or `TWELVE_DATA_API_KEY` in your ignored `.env` or `.env.local`;
`TWELVE_DATA_API_KEY` means Twelve Data, not Alpha Vantage. Use unprefixed names, never
`VITE_*`. Restart `npm run dev` or `npm run preview` after changing credentials.
Do not put real keys in the tracked `.env.example`.

The local Vite server and preview server include a loopback-only research API.
Static production files do not contain this backend or credentials. Public hosting
needs a separately designed, authenticated backend and appropriate data licenses.
The middleware rejects non-loopback hosts/clients, cross-origin requests, unsupported
operations and arbitrary upstream URLs. Provider errors never expose raw bodies,
credential-bearing URLs, or key values. No requests are logged by this integration.

On an asset, enter the provider-specific symbol and optional exchange code, select
a provider, and choose **Look up symbol & preview fields**. Blank or malformed
symbols are blocked before requests; the provider response must match the symbol
and optional exchange before a preview appears. FMP uses
[`/stable/profile` and `/stable/ratios-ttm`](https://site.financialmodelingprep.com/developer/docs);
Twelve Data uses [`/quote`](https://twelvedata.com/docs/market-data/quote).
Only identifiers go to the selected provider, never holdings or research notes.
All returned fields are selected by default. Choose **Fill asset form with selected
fields** to populate the matching inputs, not just the provenance table.
Twelve Data Basic supplies name, exchange, currency and price. FMP can also supply
sector, company country, beta, P/E, EPS, dividend yield and explicit security
classification. Unsupported fund subtypes remain manual rather than being guessed.
The preview identifies unavailable fields. Missing metrics do not erase
existing ones. Yield and beta updates include their definitions. Source, retrieval
time, and any supplied provider as-of time are saved per field; unknown reporting
dates remain unknown. Manual snapshot source/date fields are separate.

Quotes/profile responses cache in server memory for 15 minutes; FMP TTM ratios
cache for 24 hours. Original retrieval timestamps survive cache hits. Identical
in-flight endpoint requests are coalesced. Local caps are Twelve Data 8 requests
per rolling minute and 800 per UTC day, and FMP 5/minute and 250/day.
Counts include failed upstream requests, reset on restart, and do not account for
other applications or contractual endpoint weights. They are conservative local
guards, not authoritative remaining credits. No polling, retries or automatic
provider fallback occurs. Twelve Data Basic is used for quotes only; fundamentals,
fund metrics and ratings depend on provider entitlements.

Refresh does not modify forward assumptions, research notes, historical total-return
indexes or payout treatment. Supported provider security classifications can fill
Security type, but do not infer a fund's tax treatment. Expense ratios and ratings
are not supplied by these endpoints; future growth assumptions remain manual.
Price histories are deliberately not
imported as total returns. Save the library after applying a snapshot. New saves
use library format version 2 with per-field provenance; version 1 files still load.

## Life-phase planning

The landing page builds an age-based life-phase plan using synthetic examples.
Enter household ages at a planning start month, list accounts, and change their
instructions at age-based phase boundaries. Settings carry forward unless overridden.
Duplicate a plan to edit an alternative without changing the original. The validated
timeline and tables show dates, both ages, and each instruction's source.
Add each person's Social Security and pensions on Income & spending. Enter the
nominal monthly amount at its start age and an optional assumed anniversary increase.
Choose spending, a surplus account, and an automatic withdrawal order; phases can
override spending and the eligible account order. Projection report shows household
and account trends, income versus spending, unmet spending, and yearly/monthly ledgers.
Set an optional annual baseline spending increase on Income & spending. It defaults
to 0, preserving existing plans. Increases happen after each 12 months from plan
start, not each January; reporting inflation still only changes today's-dollar
values. Phases can override the increase rate or reset the baseline amount.
An amount entered at a phase boundary is in dollars at that boundary, and takes
precedence over an increase due in the same month. Later increases remain on the
original plan-anniversary schedule. Enter a zero rate to stop future increases
without undoing earlier ones.

Add named one-time, monthly, or annual scheduled expenses on the same tab, anchored
to either person's age. Amounts are dollars at the original expense start age,
not today's dollars. Monthly and annual expenses can have their own annual
increases and an optional exclusive stop age. For example, stop-before-age 65
means no payment in the month the person reaches 65. Annual expenses charge the
whole payment at the start age and each anniversary, rather than spreading it
across months. Recurring costs starting before the plan retain their anniversary
increases; past one-time costs are not replayed.

Expenses add to baseline spending, so do not include the same cost in both.
They use the existing spending withdrawal order and tax funding settings, with no
new account-routing rules. Reports separate baseline spending, requested expenses,
and combined spending. Individual expense tables show requests, not allocated
funding: shortages are pooled and do not imply one expense was paid before another.

The report includes starting balances and overlays the household total with individual
accounts. Checkboxes show or hide lines independently; the household total always
includes every account. Radio groups choose account balance or growth earned so far,
nominal or today's dollars, and a years (default) or months time axis. Both time views
retain monthly calculation points. Balances start with the entered funds; growth
starts at zero because it excludes starting funds and cash flows and is before fees.
Both projection charts mark phase starts on the time axis. Numbered markers match
a key with each phase's name, calendar start, and elapsed time. A boundary marks
the start of the next monthly period, not its ending balance.
Plan-end ages appear in the household, schedule, and report views. Yearly ledgers
show one starting-age column instead of projection-month counts: primary, then
partner if included. Monthly ledgers use the same column; monthly detail
remains available. Schedule preview combines primary and optional partner ages into
two columns: start ages and end ages. Phase keys and chart tooltips also include ages.
The external-savings breakdown identifies each phase's per-account monthly amount,
source setting, and entire-phase total. These are new-money deposits, not
account-to-account transfers or Roth conversions.
Use Transfers & conversions to name a transfer and choose its source, destination,
starting phase, ending phase, and either fixed monthly dollars or an annual percentage.
Names appear in validation, schedule previews, and reports.
Annual percentages use the source's previous December 31 balance, recalculated each
January. Enter the source account's prior year-end balance on Accounts if the
transfer is active in the plan's first calendar year; later years use projected
December closing balances. If your plan starts before retirement and distributions
begin in a later calendar year, no historical entry is needed. The dated field appears
only when required or when a previously entered value needs to remain accessible.
The reference balance does not add money to the plan.
Each active month requests one-twelfth of the annual target, with cent adjustments
to reconcile a full calendar year. Partial years have no catch-up. Calculation
details show the reference balance, annual target, and actual active-month requests.
This supports RMD-style simulation using your chosen percentage, not IRS divisor
calculations or RMD compliance checks. Use a general transfer to cash or taxable
investments for distributions, not a Roth conversion.
Transfers run from the starting phase through the end of the ending phase, inclusive.
Choose Indefinitely to continue through the plan horizon. Starting in the last phase
disables the ending selector and ends with the plan. Existing entries retain their
single-phase duration until edited. A separate entry never replaces an existing one:
overlapping transfers both run, in displayed priority order. Use transfers for
account-to-account payouts and conversions; keep household spending and automatic
withdrawal order in phase settings. Do not duplicate the same payout as a scheduled
transfer to spending, because both instructions execute.
If a source runs short, only available funds move and the unfilled amount is
reported without carrying it forward. Roth conversions require traditional and
Roth accounts owned by the same person, but do not check legal eligibility.
Optional Tax assumptions estimate their ordinary-income tax; withholding is not
modeled. Reports show money moved and unfilled requests,
with conversions identified as a subset of transfers. Existing external-savings
entries are not automatically changed; correct them separately if they were meant
to represent conversions.
Reported income means Social Security and pensions, not taxable income.
Account contributions remain external, already-budgeted savings rather than modeled
salary. The planner does not automatically infer account-access or benefit rules.

### Optional life-phase tax estimates

Tax assumptions is a separate, opt-in section. Leave it off to preserve the
original cash-flow behavior. Choose entered flat rates or U.S. federal brackets.
Flat mode requires ordinary-income, realized-gain, and qualified-dividend rates;
enter an explicit zero if applicable. Optional per-phase rate changes carry
forward until replaced. Disabling taxes or switching modes retains the drafts,
and plan copies keep independent tax assumptions.

Traditional IRA/401(k) withdrawals and Roth conversions are modeled as fully
ordinary taxable income. Same-owner traditional-to-traditional transfers are
assumed tax-free rollovers. Qualified Roth withdrawals are assumed tax-free;
qualification is not checked. Positive savings growth is ordinary interest.
After-tax retirement basis, early-withdrawal penalties, credits, state taxes,
NIIT, AMT, and contribution deductions are not modeled.

Each brokerage account needs its starting pooled cost basis. Optional dividend
yield and qualified share default to zero. The existing account return is
**total return including reinvested dividends**, unlike the price-only return in
Portfolio & taxes. Dividend estimates use opening balance times annual yield
divided by 12. They add basis and estimated tax, not extra growth or spendable
cash. Brokerage withdrawals and outward transfers sell proportional pooled
basis; only positive realized gains are taxed, with no tax-loss offsets.

Pensions default to fully taxable, with an editable taxable share. Social
Security requires an explicit assumed taxable share from 0 to 85%; the planner
does not calculate it from household income. Income payments are gross amounts
when taxes are enabled. A combined portfolio cannot use one reliable account
tax treatment: split it into individual account types or leave taxes disabled.

Estimated taxes are assessed monthly and funded before spending. The planner
uses available income and scheduled withdrawals first. Extra tax withdrawals
follow the spending withdrawal order by default. Enable **Use a separate
tax-payment order** in Tax assumptions to choose and reorder preferred accounts,
such as savings, brokerage, then 401(k), without changing spending distributions.
If preferred tax accounts run out, tax funding falls back to that phase's spending
withdrawal order. Accounts selected only for taxes never cover spending shortfalls.
Both paths include the extra tax on withdrawals needed to fund the tax bill.
At a 20% rate,
$1,000 of spending funded entirely from a traditional IRA requires $1,250 gross.
With sufficient savings selected separately for taxes, the same plan withdraws
$1,000 from the IRA and $200 from savings instead.

Each phase can inherit its tax-payment setting, use a separate order, or resume
following the spending order. That choice carries forward until replaced. An
empty preferred list uses only the spending-order fallback; it does not turn off
tax payments. Separate withdrawals round tax per transaction, so cent-level
differences from combined funding are possible.
Unpaid taxes carry forward; unfunded spending still does not become debt.
Reports show tax assessed, tax paid, unpaid liability, brokerage basis, and
account balances less remaining unpaid tax. Ending unrealized gains are not
automatically liquidated or taxed. The cash-flow tax ledger groups projection
years. Bracket mode adds separate calendar-year tax analysis. No filing or
payment deadlines are simulated.

#### Optional federal bracket model

The starting rules use verified 2026 federal ordinary-income brackets,
long-term gain/qualified-dividend bands, and standard deductions for all five
individual filing statuses. One plan models one return: joint returns include
both people; nonjoint statuses require a plan without a partner. Status
eligibility itself is not determined. All positive brokerage gains are assumed
long-term, with no special capital-gain categories or loss offsets.

Rule versions have an effective January and a reference tax year. The latest
effective version applies until replaced. Duplicate a version for a future
year to change brackets, deduction amounts, or outside-income assumptions.
No automatic indexing occurs: holding 2026 amounts fixed in later years is
explicitly a projection assumption, not a forecast of tax law. Changing a
version's filing status reloads its 2026 bracket and standard-deduction amounts;
its dates and outside-income assumptions are preserved.

Outside annual ordinary income and long-term gains/qualified dividends reserve
bracket space without adding cash. The tax on that outside-income baseline is
assumed paid elsewhere; the plan charges only the additional tax its activity
creates. Do not duplicate modeled pensions, Social Security, interest, dividends,
or withdrawals. For midyear starts, include relevant earlier taxable activity
in the outside-income assumptions. Full annual deductions remain available
even in partial-year plans; taxes are not annualized or prorated.

The age-65 addition to the standard deduction uses each eligible person's
December age from the monthly timeline. The separate enhanced senior deduction
starts at $6,000 per eligible person for 2025-2028. It expires in 2029, and
phases out by 6% of income above $75,000 ($150,000 jointly) for each person.
Married filing separately is excluded. Withdrawals and conversions can reduce
this deduction and therefore cost more tax than their stated bracket rate.
Dates, amounts, and phaseout parameters are editable. Birth-day edge cases,
blindness, valid-SSN requirements, and other special eligibility rules are not
checked; no identifying numbers are collected. Set an automatic deduction
amount to zero if its eligibility assumption does not apply.

Additional manual deductions have inclusive start/end years and disappear
after their last year. They do not automatically phase out or reduce the MAGI
used by the senior deduction. They are additional to the base deduction; do
not enter the same deduction twice. The senior MAGI estimate uses taxable
income plus entered addbacks. Social Security taxable shares remain explicit
assumptions, not a calculation that changes with conversions.

Calendar-year reports show outside baseline tax, additional tax charged,
deductions, occupied bands, and remaining taxable-income bracket room.
Event rows show the incremental tax on each withdrawal/conversion and other
taxable activity, including phaseout effects and repricing of earlier gains.
Attribution follows calculation order, not a full-year counterfactual with
that event removed. Taxable bracket room is not a gross conversion recommendation.
Qualified dividends and gains stack above ordinary income; total tax is capped
at ordinary treatment when that would be lower.

Starting-rule references, checked December 10, 2026:

- [IRS Revenue Procedure 2025-32](https://www.irs.gov/irb/2025-45_IRB#REV-PROC-2025-32),
  sections 4.01, 4.03, and 4.14: 2026 brackets and standard deductions.
- [IRS enhanced senior deduction overview](https://www.irs.gov/newsroom/check-your-eligibility-for-the-new-enhanced-deduction-for-seniors):
  eligible ages, dates, amounts, and thresholds.
- [26 USC 151(d)(5)(C)](https://www.law.cornell.edu/uscode/text/26/151):
  per-person phaseout, MAGI definition, and joint-return requirement.

#### Comparing withdrawal and conversion strategies

Open **Compare strategies** in the life-phase planner and choose **Add strategy**.
The base plan and every variant share accounts, balances, returns, income, spending,
phases, and tax rules. Change automatic withdrawal orders, tax-payment orders, or
Roth conversions without duplicating those assumptions. Strategies can be copied
and named; use **Save active plan** to keep them across reloads. Any input change
hides old results until you calculate again.

Custom initial orders replace the shared phase orders. Add phase-specific overrides
to preserve account-access choices during a bridge or later retirement phase.
Tax-payment orders still fall back to the spending order. Orders do not change
scheduled withdrawals, contributions, or ordinary account transfers.
Conversion choices keep shared conversions, remove them, replace them with a fixed
monthly amount over selected phases, or fill a selected ordinary bracket in December.

Automatic bracket filling requires bracket-mode tax assumptions. Choose a traditional
source and same-owner Roth destination, inclusive calendar years, and a maximum bracket
rate (for example, 12%). Each year's effective rules supply the highest finite bracket
ceiling at or below that rate. The planner first funds December spending and existing
taxes, then finds a cent-level conversion that fits the remaining source balance,
tax-funding capacity, and bracket ceiling. Trials include deduction phaseouts, gain
stacking, and tax on additional funding withdrawals. Existing spending shortfalls
earlier in that year or current unpaid tax prevent the automatic conversion.

Years ending before December are skipped. A partial starting year still needs
outside/pre-start income assumptions to avoid overstating room. The selected rate
is not an effective-tax-rate cap or a lifetime optimum. If the Roth account funds
taxes, less money remains there than the gross amount converted.

Compare total taxes, growth, spending funded, shortfalls, ending cash, and account
balances, with dollar differences from the base. Charts show each strategy's assets,
cumulative growth, or cumulative taxes. Calendar-year tables show occupied tax bands,
and each strategy has a detailed projection and event-level tax report. Automatic
December decisions have a separate audit table. Traditional and Roth balances are
shown separately: assets are not reduced for future withdrawal taxes or unrealized
brokerage gains. A higher ending balance with unmet spending is not a better outcome.
No automatic winner is selected.

#### Required minimum distributions

In **Tax assumptions**, enable **Include required minimum distributions (RMDs)**.
For each traditional IRA or 401(k), enter its owner's starting age. This is an
explicit planning assumption, not inferred birth-date eligibility. Age 75 applies
to people born in 1960 or later; review the applicable age for other cohorts.
The model uses December age on the existing monthly household timeline.

The annual requirement is the preceding December 31 balance divided by an
editable Uniform Lifetime Table factor. Enter that historical balance if the
account is eligible in the first calendar year. Subsequent years use calculated
December balances. For a midyear start, review qualifying distributions already
taken that year (default 0); these reduce the requirement without adding cash or
tax again. In bracket mode, include their taxable income in outside income.

Scheduled and automatic spending/tax withdrawals and transfers to cash or brokerage
count toward that account's requirement. Conversions and retirement rollovers do
not. The remaining requirement is withdrawn before the first conversion or
retirement rollover from that account, or in December. It applies even outside
the chosen withdrawal/payment orders. Funds cover taxes and spending; unused money
goes to the existing surplus-cash account. RMDs are not additional investment income.
Enable taxes separately to include their effect.

Reports distinguish the full requirement, qualifying withdrawals, extra withdrawals,
and amounts remaining. Years ending before December retain pending requirements.
Unmet requirements at modeled December ends are flagged; no penalties are calculated.
Comparisons share the RMD rules but recalculate requirements from each strategy's
balances, making future effects of Roth conversions visible.

The initial scope treats each account separately and excludes cross-IRA aggregation,
inherited accounts, special younger-spouse tables, first-year April deferral,
still-working exceptions, charitable distributions, and historical waivers.
Do not use it to assess those cases. Divisors can be edited under **Show and edit
distribution divisors**; edits apply across the entire projection, not from a
future effective date. Disabled and unfinished RMD entries are included in saved plans.

Sources: [IRS RMD rules](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-required-minimum-distributions-rmds),
[Publication 590-B, Appendix B](https://www.irs.gov/publications/p590b), and
[T.D. 10001 starting-age rules](https://www.irs.gov/irb/2024-33_IRB#TD-10001).

#### Deterministic stress tests

Open **Stress tests** to create separate what-if cases without changing the base
plan. Each case compares the original base and all withdrawal/conversion strategies
with their stressed counterparts. Cases are independent rather than automatically
combined. Results are repeatable, not forecasts or probabilities of success.

- A downturn replaces selected accounts' total returns for two consecutive
  projection years: one decline year and one recovery year. The illustrative
  starting values are -20% and +10%, not predicted market returns or a full
  recovery. They accrue smoothly through equivalent monthly rates. Savings/cash
  is initially excluded; review selections because account tax types do not
  identify investment allocations. Current phase rates resume afterward.
- Higher inflation adds entered percentage points to reporting inflation and
  baseline spending escalation, including explicit phase escalation overrides.
  Starting spending, individually scheduled expenses, income increases, and tax
  bracket amounts are unchanged. Today's-dollar columns show purchasing-power
  effects separately from nominal assets.
- Potential large expenses collects editable ideas such as a vehicle, roof,
  HVAC, fence, appliances, moving costs, family support, or pet emergencies.
  Enter nominal costs and a projection year/month; no prices or likelihoods are
  supplied. Included items are charged once, together if assigned the same month.
  Unchecked items remain saved without affecting calculations. Avoid duplicating
  costs already in the base plan.
- Longer retirement extends the horizon rather than delaying retirement.
  Final-phase settings continue, while explicit conversion end years and expense
  stop ages retain their timing. Review those dates. The total horizon remains
  limited to 100 years.

All cases recalculate account balances, tax funding, RMDs, and conversion policies.
Compare spending shortfalls and unpaid taxes alongside assets and growth. The table
distinguishes stressed assets at the original end date from assets at the extended
end date; lifetime totals cover each result's own horizon. Detailed reports identify
applied return paths. Edits hide old results until recalculation.

Use **Save active plan** to preserve stress cases and unfinished expense ideas.
Stress testing does not change the standalone portfolio worksheet or add historical
replay, random simulations, mortality assumptions, or an automatic strategy winner.

#### Goals and review reminders

Open **Goals & reminders** to add optional dated balance targets, minimum reserves,
or end-of-plan legacy cushions. Enter your own nominal dollar targets and select
accounts to measure. Reserve goals initially select savings/cash only; other goals
initially select all current accounts. Later-added accounts are not automatically
included. A removed selected account makes a goal unassessable until you correct
its selection.

Dated goals check the specified calendar month-end, not an earlier temporary
crossing. Reserve goals check the opening balance and every month-end across the
result, showing the lowest balance and first breach even after recovery. They do
not check intramonth liquidity. Legacy goals check each result's final month,
including an extended longevity stress horizon. Targets stay fixed in nominal
dollars; they are not inflation-indexed, even when charts show today's dollars.

Calculate the projection, strategy comparison or stress comparison to see each
goal's status, selected balance, surplus/gap and measurement month. Invalid or
unfinished goals show **Not assessed** without blocking cash-flow projections.
Uncheck a goal to retain it without assessing it. Meeting a target is conditional
on the assumptions, not a probability or a recommendation. Review unmet spending
and unpaid taxes too. Balances reflect modeled tax payments but not unpaid
liabilities, future withdrawal taxes or estate costs.

Goals never change cash flows, reserve funds or add spending. Several goals can
count the same accounts; they are not separately funded promises. Enter actual
planned costs under Income & spending, or potential costs in Stress tests, without
duplicating them. A legacy cushion is not an after-tax inheritance estimate.

Add common review reminders or your own checklist entries, edit the text, set
optional calendar review dates and mark items reviewed. General prompts cover
assumptions, overlapping goals, major costs, healthcare coverage, account access,
tax rules, beneficiaries, investment risks and private plan backups. They are
informational, not personalized advice or a complete checklist. No eligibility,
legal deadlines or necessary actions are inferred.

Review status uses this device's local date when the section renders. Dates are
in-app prompts only: no emails, external notifications or automatic recurrence.
Uncheck a reviewed item and change its date to revisit it. Save the active plan to
preserve all goals and reminders, including unfinished entries and checkmarks.

#### Goal-funding experiments

Within Goals & reminders, add an experiment for an included dated balance goal.
Choose an account measured by that goal and an existing life phase. Extra monthly
external savings add to that account's original contributions for the whole selected
phase, including months after the target date if the phase continues. Savings in
other phases stay unchanged. No new phase boundaries or transfer dates are created.

Optionally reduce baseline spending by a percentage across the plan or enter a
different target month within the existing horizon. Spending reductions apply to
initial and explicit phase baseline amounts; escalation rates, scheduled expenses
and income remain unchanged. Changing a goal date does not change retirement timing.
Extra contributions are new money budgeted outside this model. Do not count lower
modeled spending a second time as extra external savings.

Calculate to compare goal outcomes, contributions, growth, taxes, spending shortfalls
and balances against the base plan. Experiments are independent, not combined with
strategy variants or stress cases. The original plan stays unchanged.

To estimate savings, enter your own maximum extra monthly amount. The estimator
holds spending and target-date changes fixed and tests savings in the selected phase,
starting at zero and the cap. A bounded cent-level search verifies a target-meeting
candidate before offering it. It does not guarantee a global minimum: tax and
transfer policies can affect the relationship between contributions and a selected
balance. A failing cap reports the remaining gap, not proof that every lower value
fails. No contribution-limit, tax-deduction, eligibility or affordability checks are
added. Other goals, unmet spending and unpaid taxes still need review.

**Use estimate in experiment** copies the tested amount into the experiment, not
the base plan. Calculate again to review all effects. **Keep experiment as a new
plan** creates a separate editable plan with the tested changes. Other strategies,
stress cases and reminders remain available there; experiment drafts remain only
with the original plan to avoid applying changes twice. Save each plan separately.
Unfinished experiment fields are preserved in saved JSON; calculated results are not.

#### Saving and loading life-phase plans

Choose **Save active plan** to download `life-phase-plan.private.json`. The file
contains that plan's household, accounts, phases, spending, income, transfers,
tax rules, RMD assumptions, strategy variants, stress cases, goals, and review
reminders and goal-funding experiments. Unfinished entries and disabled assumptions
are preserved. It does not contain computed reports; calculate again after loading.
Other plans and the standalone Growth comparison and Portfolio & taxes worksheets
are not included. Save each life-phase plan separately.

Use **Load plan from file (adds a new plan)** to select a saved JSON file. It becomes
a new active plan without replacing any open plan or modifying the selected file.
Loading validates the file structure and version, not the financial assumptions.
Incomplete entries can be corrected in the editor before calculation. Malformed,
unsupported-version, or oversized files (over 2 MiB) are rejected without changing
open plans. Files from other calculators and spreadsheets are not supported.

Downloads use your browser's normal download location or save prompt. Check that
the download completed. Files are unencrypted and may contain sensitive financial
data; store them outside the repository and shared folders. The app reads only
the file you explicitly select and does not upload it. There is no autosave,
browser-storage backup, cloud sync, or revision history. Save again after edits,
and keep your own private backups. Reloading clears anything not saved to a file.
See the [privacy policy](docs/privacy.md) for storage and deletion guidance.

The Growth comparison page compares two synthetic growth and cash-flow scenarios with monthly
calculations, dollar/percentage differences, a shared balance/growth chart, and
switchable yearly/monthly ledgers. Monthly navigation combines a slider, exact year
entry, and previous/next controls. Optional ledger columns expose cash flows, fees,
and today's-dollar values without changing nominal calculation units. The chart
has its own nominal/today's-dollar switch and an exact-data table.
The engine is independent
of the worksheet and can be consumed headlessly. Use the UI foundations button to inspect
the reusable component preview.

Rates are assumptions, not forecasts. Calculations round to cents and approximate fee
timing. See the [calculation contract](docs/growth-engine.md) before interpreting results.
Inputs stay in page memory until explicitly saved to a life-phase plan file;
reloading clears unsaved work. Standalone growth and portfolio worksheets remain
in-memory only. There is no AI integration, hosted persistence, tax-return
preparation, benefit eligibility, or automatic account-access rules.

## Portfolio and estimated taxes

Open Portfolio & taxes for the standalone taxable-brokerage calculator. Add brokerage
accounts and stock/bond assets with starting market value, pooled cost basis, and
target allocations. Multiple accounts are holdings added together, not alternative
scenarios. Targets total 100% of investments, excluding account cash.

Use the Duplicate/Remove action bars at the bottom of each account or asset block.
Duplicates appear immediately after the original with a "copy" name and independent
editable values. Account copies include all assets and settings. Asset copies preserve
amounts and target weights; adjust weights to total 100% before calculating. Account
copies are still included in combined holdings totals, not treated as alternate plans.

Enter annual price growth separately from dividend or interest yield; do not use a
total-return rate for price growth. Stocks split dividends into qualified and ordinary
shares; bonds pay ordinary interest. Set your own ordinary-income, qualified-dividend,
and realized-gain tax rates. These are estimates, not tax brackets or a tax return.

Choose no rebalancing, December rebalancing, or monthly-checked allocation drift.
Between rebalances, reinvest after-tax distributions or hold them in cash until the
next rebalance. A separate Invest new cash choice defaults new accounts to investing
starting cash and monthly external contributions by target allocation at month-end,
after taxes. Choose Hold until a rebalance to keep the previous cash behavior.
New-cash purchases do not sell existing holdings or count as rebalances.
First-month starting cash earns investment returns only after its month-end purchase.
Every rebalance uses all remaining cash for target-deficit purchases,
including held distributions. Cash earns no interest and does not fund retirement
spending in this version.

Use the information buttons beside portfolio inputs and summary measures for
plain-language explanations and examples. They support click, touch, and keyboard.
Threshold rebalancing checks monthly but does not trade automatically each month.
A single investment with a 100% target never drifts because cash is excluded.

The chart defaults to one named line per account. Choose total value after assessed
taxes, invested assets, uninvested cash, or gross assets. Switch to All holdings
combined to see their sum. Chart controls are independent of the detailed-ledger
account and year selectors. Changing the chart does not recalculate the projection.

Distribution taxes are assessed monthly. Sales remove proportional pooled basis,
and realized losses offset gains within the same account and calendar year.
Estimated net-gain taxes settle in December and in the final projection month,
including a partial year. Available cash pays taxes before purchases; no additional
assets are sold solely to cover tax. Unpaid amounts remain visible liabilities.

Reports separate invested assets, cash, gross assets, pooled basis, and equity.
Equity is gross assets minus unpaid assessed taxes, not an after-liquidation value.
Inspect account and combined calendar-year/monthly ledgers, asset-level sales and
basis, and rebalance/tax-shortage events. Edits clear results until you calculate again.

For a synthetic one-month example, $1,000 with zero price growth, 12% annual yield,
and a 50% qualified share produces $5 qualified and $5 ordinary dividends. At 10%
and 20% respective tax rates, tax is $1.50 and $8.50 remains to reinvest or hold.
Ending gross assets and equity are $1,008.50.

The [portfolio accounting contract](docs/architecture.md#implemented-portfolio-tax-contract)
describes the reusable engine. Limits include one realized-gain rate, no tax lots
or holding-period split, no cross-account loss netting, no loss carryforward, and
no tax on unrealized ending gains. Pre-start year-to-date activity and existing
tax liabilities are not inputs. Live data, retirement-plan integration, and market
stress simulation remain future work.

## Validate changes

```powershell
npm run check
npm run build
```

`check` runs lint, architecture-policy and privacy-ignore regression checks, financial
engine and worksheet-model tests in Vitest, strict
TypeScript validation, and formatting checks. CI runs it and a production build on pushes and pull requests.
Use `npm run format` to apply formatting. `npm run preview` serves the production build.

## Public repository and private data

Keep documentation, examples, fixtures, screenshots, and issues generic and synthetic.
Never commit account details, holdings, financial statements, personal plans, or credentials.
Prefer personal storage outside the repository. If an in-workspace scratch area is needed,
use the ignored `.local/` directory, never `src/` or `public/`.

The [.env.example](.env.example) contains comments only; no environment variables are
currently required. Local environment files are ignored. `VITE_*` variables are public
browser configuration, not a place for secrets.

Git ignores reduce accidental commits; they do not protect tracked files, prevent
force-adds, remove Git history, or stop files from being served or bundled.
See the [privacy policy](docs/privacy.md) for storage conventions and review steps.

## Guides

- [Foundation requirements](docs/foundation-requirements.md)
- [Architecture and responsibility boundaries](docs/architecture.md)
- [Design-system and theming conventions](docs/design-system.md)
- [Product discovery and proposed scope](docs/product-discovery.md)
- [Growth-engine contract and headless use](docs/growth-engine.md)
- [Test-first strategy](docs/test-strategy.md)
- [Public-repository privacy policy](docs/privacy.md)

## Upgrades

Check stable versions and peer dependencies before upgrading React, Fluent components,
or Fluent icons. Some tooling packages publish prereleases under their `latest` tag;
inspect the version string rather than blindly installing that tag. Upgrade in a
dedicated change, regenerate the lockfile, and run all checks plus the browser smoke
check in the design-system guide.
