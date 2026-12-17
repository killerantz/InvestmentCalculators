import {
  Button,
  CheckboxField,
  ChoiceField,
  ComparisonChart,
  ConfirmDialog,
  DataTable,
  FileField,
  Grid,
  Heading,
  Notice,
  NumberField,
  Panel,
  Row,
  Stack,
  Tabs,
  Text,
  TextField,
} from '@ui'
import type { ResearchField, ResearchModel } from '../model/useResearch'

function Fields({ fields }: { fields: readonly ResearchField[] }) {
  return (
    <Grid>
      {fields.map(({ id, numeric, options, ...field }) =>
        options ? (
          <ChoiceField key={id} {...field} options={options} />
        ) : numeric ? (
          <NumberField key={id} {...field} />
        ) : (
          <TextField key={id} {...field} />
        ),
      )}
    </Grid>
  )
}
export function ResearchPage({ model }: { model: ResearchModel }) {
  return (
    <Stack>
      <Heading level={1}>Asset library &amp; portfolio mixes</Heading>
      <Text>
        Collect your research, compare selected assets, then test alternative
        mixes of the same money. Enter your own research or review opt-in
        provider snapshots; future assumptions remain yours.
      </Text>
      <Notice>
        Local-first research, not investment advice. Provider requests happen
        only when you choose to refresh. No automatic discoveries, rankings or
        probability estimates. Save a private JSON file to retain your library
        and scenarios. There is no autosave or browser storage; reloading loses
        unsaved work. Refresh sends only the selected symbol and exchange
        through the local server to the chosen provider, never your holdings,
        notes, mixes or financial assumptions.
      </Notice>
      <Row>
        <Button onClick={model.save} disabled={model.busy}>
          Save library &amp; mixes
        </Button>
        {model.canExample && (
          <Button onClick={model.example}>Load synthetic example</Button>
        )}
      </Row>
      <FileField
        label="Import library JSON (replaces after confirmation)"
        accept=".json,application/json"
        disabled={model.busy}
        onSelect={(file) => {
          void model.load(file)
        }}
      />
      <Text muted>
        Files include your research notes and financial assumptions,
        unencrypted. Keep them outside the public repository and shared folders.
        Maximum 2 MiB, 200 assets and 20 mixes. Imports use this
        workspace&apos;s versioned export format; save an empty library to see
        the JSON structure. Incomplete drafts can be saved; validate them by
        comparing or calculating.
      </Text>
      {model.busy && <Notice>Reading selected library...</Notice>}
      {model.notice && (
        <Notice
          tone={model.notice.error ? 'error' : 'info'}
          focusRequest={model.notice.request}
        >
          {model.notice.message}
        </Notice>
      )}
      <ConfirmDialog
        open={model.pendingLoad}
        title="Replace the open asset library?"
        onConfirm={model.confirmLoad}
        onCancel={model.cancelLoad}
        confirmLabel="Replace library"
        cancelLabel="Keep current library"
      >
        This replaces all open assets and mixes. Save your current library first
        if you need it. Cancel leaves it unchanged.
      </ConfirmDialog>
      <ConfirmDialog
        open={model.pendingRemoval}
        title="Remove this item?"
        onConfirm={model.confirmRemoval}
        onCancel={model.cancelRemoval}
      >
        Removing an asset also removes its allocations from every mix. Weights
        are not automatically redistributed. Removing a mix leaves assets
        unchanged.
      </ConfirmDialog>
      <Tabs
        label="Asset research sections"
        value={model.tab}
        onChange={model.setTab}
        options={[
          { value: 'library', label: 'Asset library' },
          { value: 'compare', label: 'Compare assets' },
          { value: 'mixes', label: 'Portfolio mixes' },
        ]}
        showNext
      >
        {model.tab === 'library' && (
          <Stack>
            <Text>
              Blank metrics mean unavailable, not zero. Keep observed financial
              data separate from future scenario assumptions. A low P/E, high
              rating or long history does not establish a bargain or good
              governance.
            </Text>
            <Button onClick={model.addAsset} disabled={!model.canAddAsset}>
              Add research asset
            </Button>
            {model.asset && (
              <Panel title="Asset research and assumptions" icon="calculator">
                <ChoiceField
                  label="Editing asset"
                  value={model.activeAsset}
                  options={model.assetOptions}
                  onChange={model.selectAsset}
                />
                <Heading level={3}>1. Identify the asset</Heading>
                <Text>
                  Start with a symbol. Exchange is optional unless needed to
                  distinguish listings. You do not need to type the asset name,
                  price or other available provider fields before lookup.
                </Text>
                <Fields fields={model.asset.identityFields} />
                <Panel title="Optional market-data refresh" icon="calculator">
                  <Text>
                    Requires npm run dev or npm run preview on localhost.
                    Credentials stay in the local server environment. Static
                    hosting has no refresh backend. Enter the provider-specific
                    symbol above before requesting a snapshot. No automatic
                    polling, retries or provider fallback.
                  </Text>
                  <ChoiceField
                    label="Refresh provider"
                    value={model.market.provider}
                    onChange={model.market.setProvider}
                    disabled={model.market.busy}
                    options={[
                      { value: 'twelve', label: 'Twelve Data (quote)' },
                      { value: 'fmp', label: 'FMP (profile and TTM ratios)' },
                    ]}
                  />
                  <Text>
                    {model.market.provider === 'fmp'
                      ? 'FMP can fill name, exchange, currency, sector, company country, supported security type, price, beta, P/E, EPS and dividend yield when returned by your plan.'
                      : 'Twelve Data Basic can fill name, exchange, currency and price. Select FMP for company classifications and fundamentals; the quote endpoint does not supply them.'}{' '}
                    The response must match your symbol and optional exchange. A
                    valid-looking symbol alone does not confirm a listing
                    exists.
                  </Text>
                  {!model.market.canRefresh && (
                    <Text>
                      Enter one valid symbol to enable lookup, for example AAPL
                      or BRK.B. Blank symbols, spaces and lists are not
                      accepted.
                    </Text>
                  )}
                  <Row>
                    <Button
                      disabled={model.market.busy}
                      onClick={() => {
                        void model.market.check()
                      }}
                    >
                      Check local provider configuration
                    </Button>
                    <Button
                      disabled={model.market.busy || !model.market.canRefresh}
                      onClick={() => {
                        void model.market.refresh()
                      }}
                    >
                      Look up symbol &amp; preview fields
                    </Button>
                  </Row>
                  <Text muted>
                    Applying yield or beta also updates its basis/definition.
                    Manual snapshot source/date fields are not changed; applied
                    provider observations retain separate provenance below. A
                    cache miss uses one Twelve Data quote request or up to two
                    FMP requests. Quotes cache for 15 minutes; FMP ratios for 24
                    hours, in server memory only. Local caps: Twelve Data
                    8/minute and 800/UTC day; FMP 5/minute and 250/UTC day.
                    Counts reset on server restart and exclude other apps using
                    your keys, so they are not remaining account credits.
                    Provider plans may deny particular symbols or endpoints.
                    Check licensing before sharing provider data or deploying
                    publicly.
                  </Text>
                  {model.market.busy && (
                    <Notice>Contacting the local research service...</Notice>
                  )}
                  {model.market.error && (
                    <Notice tone="error">{model.market.error}</Notice>
                  )}
                  {model.market.status && (
                    <DataTable {...model.market.status} />
                  )}
                  {model.market.preview && (
                    <Stack>
                      <Heading level={3}>
                        Verified symbol: {model.market.preview.symbol}
                      </Heading>
                      <Text>
                        All returned fields are selected by default. Filling the
                        asset form updates the matching inputs below and saves
                        their source. Uncheck any value you want to keep
                        unchanged.
                      </Text>
                      <Text>
                        {model.market.preview.cached
                          ? 'All observations came from the local cache; original retrieval times are retained.'
                          : 'At least one provider endpoint was requested; inspect each retrieval time.'}
                      </Text>
                      {model.market.preview.warnings.map((warning, index) => (
                        <Notice key={index}>{warning}</Notice>
                      ))}
                      {model.market.preview.unavailable && (
                        <Text>
                          Not returned by this lookup (existing values are
                          kept): {model.market.preview.unavailable}.
                        </Text>
                      )}
                      <DataTable {...model.market.preview.table} />
                      {model.market.preview.fields.map((field) => (
                        <CheckboxField
                          key={field.id}
                          label={field.label}
                          checked={field.checked}
                          onChange={field.toggle}
                        />
                      ))}
                      <Row>
                        <Button onClick={model.market.apply}>
                          Fill asset form with selected fields
                        </Button>
                        <Button onClick={model.market.discard}>
                          Discard snapshot
                        </Button>
                      </Row>
                    </Stack>
                  )}
                </Panel>
                <Heading level={3}>2. Review the asset form</Heading>
                <Text>
                  Provider fields fill automatically when you apply the preview.
                  Leave unavailable metrics blank. Fund expenses, ratings,
                  research notes and total-return history are not supplied by
                  these endpoints. Manual source/date fields are optional when
                  using the saved per-field provider provenance. Future growth,
                  distribution assumptions and payout tax treatment remain your
                  decisions; observed yield is not a forecast.
                </Text>
                <Fields fields={model.asset.fields} />
                {model.provenance && model.provenance.rows.length > 0 && (
                  <DataTable {...model.provenance} />
                )}
                <Button onClick={model.removeAsset}>
                  Remove research asset
                </Button>
              </Panel>
            )}
            {!model.asset && (
              <Text>
                No assets yet. Add your first asset or load the synthetic
                example.
              </Text>
            )}
          </Stack>
        )}
        {model.tab === 'compare' && (
          <Stack>
            <Text>
              Select at least two assets. Snapshot figures retain their original
              dates and definitions; they may not be directly comparable. P/E
              and EPS are trailing; beta needs a benchmark and period. No
              valuation ranking or account-placement recommendation is inferred.
            </Text>
            {model.selection.map((item) => (
              <CheckboxField
                key={item.id}
                label={item.label}
                checked={item.checked}
                onChange={item.toggle}
              />
            ))}
            <Button onClick={model.compare} appearance="primary">
              Compare selected assets
            </Button>
            {model.comparison &&
              (model.comparison.errors.length ? (
                <Notice tone="error">
                  <Stack>
                    {model.comparison.errors.map((error, index) => (
                      <Text key={index}>{error}</Text>
                    ))}
                  </Stack>
                </Notice>
              ) : (
                <Stack>
                  <DataTable {...model.comparison.snapshot} />
                  <Notice>
                    Historical results use the common available monthly window
                    for assets with history, in the same currency. Other assets
                    remain in the snapshot table only. Short histories can be
                    misleading. Annualized volatility is monthly sample standard
                    deviation times the square root of 12. Drawdowns use
                    month-ends, not intramonth lows. Correlation is descriptive,
                    not a guarantee of future diversification. Selected
                    survivors and current fundamentals can introduce
                    survivorship and look-ahead bias.
                  </Notice>
                  {model.comparison.chart.series.length > 0 ? (
                    <Stack>
                      <ComparisonChart {...model.comparison.chart} />
                      <DataTable {...model.comparison.history} />
                      <DataTable {...model.comparison.correlations} />
                    </Stack>
                  ) : (
                    <Text>
                      No historical data supplied. Add sourced monthly
                      total-return index observations to compare historical
                      behavior.
                    </Text>
                  )}
                </Stack>
              ))}
          </Stack>
        )}
        {model.tab === 'mixes' && (
          <Stack>
            <Panel title="Shared money, horizon and goal" icon="calculator">
              <Fields fields={model.settings} />
            </Panel>
            <Notice>
              Each mix is an independent hypothetical taxable brokerage
              portfolio, initially invested at its target weights with cost
              basis equal to starting value. All mixes receive the same
              contributions at month-end, invested by target weights. These are
              not existing tax lots or additive accounts. Explicit tax rates are
              required; zero means no modeled tax, not a retirement-account
              simulation. No integration with life-phase goals.
            </Notice>
            <Text>
              Returns are constant price-growth assumptions plus separate
              distributions, not forecasts or probabilities. Fund expenses must
              already be reflected in your assumptions. Smooth paths cannot
              establish diversification benefits, crash resilience or a
              likelihood of meeting a goal. Account-placement notes are
              qualitative only.
            </Text>
            <Text muted>
              Annual rebalancing occurs in December. Drift thresholds use
              percentage points of invested weights, excluding cash. Taxes are
              paid from cash; unpaid tax remains a liability. Cash earns no
              interest. Distributions retained as cash invest only at a
              rebalance. Tax estimates use pooled basis, one gain rate, and
              calendar-year settlement (including the final partial year); no
              loss carryforward, tax brackets or tax-lot selection. Ending
              equity subtracts unpaid assessed tax, not future liquidation tax.
            </Text>
            <Button onClick={model.addMix} disabled={!model.canAddMix}>
              Add portfolio mix
            </Button>
            {model.mixes.map((mix) => (
              <Panel key={mix.id} title={mix.name} icon="calculator">
                <Fields fields={mix.fields} />
                <Text>
                  Weights must total 100%. Zero-weight assets are excluded.
                  Values round to cents.
                </Text>
                <Grid>
                  {mix.weights.map((weight) => (
                    <NumberField
                      key={weight.id}
                      label={weight.label}
                      value={weight.value}
                      onChange={weight.onChange}
                    />
                  ))}
                </Grid>
                <Row>
                  <Button onClick={mix.duplicate} disabled={!model.canAddMix}>
                    Duplicate mix
                  </Button>
                  <Button onClick={mix.remove}>Remove mix</Button>
                </Row>
              </Panel>
            ))}
            <Button onClick={model.calculate} appearance="primary">
              Calculate mix comparison
            </Button>
            {model.projection &&
              (model.projection.errors.length ? (
                <Notice tone="error">
                  <Stack>
                    {model.projection.errors.map((error, index) => (
                      <Text key={index}>{error}</Text>
                    ))}
                  </Stack>
                </Notice>
              ) : (
                <Stack>
                  <DataTable {...model.projection.summary} />
                  <ComparisonChart {...model.projection.chart} />
                  <DataTable {...model.projection.annual} />
                </Stack>
              ))}
          </Stack>
        )}
      </Tabs>
    </Stack>
  )
}
