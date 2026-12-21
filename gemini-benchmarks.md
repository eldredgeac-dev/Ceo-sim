U.S. Public Company Calibration Benchmarks for Quarterly CEO/CFO Strategy Simulation (2000–2026)
This reference manual provides empirical calibration benchmarks across four U.S. large-cap archetypes—Diversified Industrials/Materials, Large-Cap Technology, Consumer Staples, and Large/Regional Banks—alongside cross-sector market-reaction and corporate-event parameters built for a quarterly simulation engine. Data draw primarily on 2000–2025 U.S. public-company histories, supplemented by 2026 benchmark releases reporting full-year 2025 actuals and trailing multi-decade averages (labeled by vintage where relevant).
Where standardized sector quartiles were unavailable in retrieved filings or institutional datasets—specifically 20-year sector revenue-growth quartiles, non-software functional headcount splits, compensation-consultant equity burn-rate percentiles, 20-year sector P/E and EV/EBITDA quartiles, 10-year individual-stock TSR deciles, M&A goodwill-impairment frequencies, and standalone CFO-departure event studies—those gaps are stated explicitly alongside the closest verified proxies or accounting-reconciled parameter bounds. Throughout the tables, Med denotes the median or central benchmark, and IQR / Range denotes the 25th–75th percentile where reported or the typical operating band.
1. Operating Profile by Sector
Large-cap income statements and cash-conversion profiles diverge structurally across archetypes, requiring distinct non-financial P&L templates and a separate spread-and-capital balance-sheet model for banks, where gross margin, EBITDA, and free cash flow are not standard operating metrics. Note that no 20-year sector-level quartile table for organic revenue growth or gross capex was present in the retrieved datasets; those rows pair available multi-year index/peer benchmarks with NYU Stern net-capex data and S&P 500 panel medians. [1][2][3]
Metric
Diversified Industrials / Materials
Large-Cap Technology
Consumer Staples
Large & Regional Banks
Annual Revenue Growth
No 20-yr quartile table retrieved; S&P 500 long-term avg 4.3%; vendor industrial samples 5.2%–7.1%
No 20-yr quartile table retrieved; S&P 500 IT consensus est. 11.1%–13.1% (2025–26)
No 20-yr quartile table retrieved; tracks near/below S&P 500 long-term 4.3%
4% global 5-yr CAGR (BCG); top-decile banks 10%–15%; JPM recent 8.7%
Gross Margin
Ind: 32% med (20%–44% IQR); Mat: 30% (18%–42% IQR) (BasisReport); Damodaran: Mach 37.5%, Spec Chem 35.1%, Elec Eq 31.8%
Broad Tech: 55% med (38%–70% IQR); SaaS: 72% (60%–82% IQR) (BasisReport); Damodaran: Software 71.7%, Semis 59.0%, HW 38.4%
Broad: 38% med (26%–52% IQR) (BasisReport); Damodaran: Household 51.0%, Soft Bev 54.7%, Food 23.2%
N/A (no COGS; reported ~100% of net rev in Damodaran)
Operating Margin (EBIT)
Damodaran (Jan 2026): Spec Chem 12.2%, Elec Eq 9.5%, Mach 15.9%, Div 22.7% (Div Chem 3.3%)
Damodaran: Computers/Peripherals 22.5%, Software 33.0%, Semis 35.3%
Damodaran: Food 10.6%, Household 18.6%, Soft Bev 20.5%
N/A (Net Margin: Money Center 28.9%, Regional 27.5%; see Section 6)
EBITDA Margin
Ind: 16% med (12%–20%, Zabella); Damodaran: Spec Chem 18.0%, Mach 19.6%, Elec Eq 12.7%
Broad Tech: 30% med (Zabella); Damodaran: HW 25.3%, Software 35.9%, Semis 36.8%
Broad: 20% med (Zabella); Damodaran: Food 15.3%, Household 22.3%
N/A
R&D % of Revenue
Damodaran: Mach 2.0%, Spec Chem 2.6%, Elec Eq 4.0%, Aero/Def 4.0%
Damodaran: HW 7.1%, Semis 15.4%, Software 16.0%
Damodaran: Soft Bev 0.5%, Food 0.6%, Household 2.0%
0% GAAP R&D (IT spend sits in noninterest opex)
SG&A % of Revenue
Damodaran: Div Chem 10.4%, Spec Chem 17.4%, Elec Eq 18.4%, Mach 19.7%
Damodaran: Semis 6.2%, HW 8.7%, Software 24.4%
Damodaran: Food 12.1%, Household 32.0%, Soft Bev 33.5%
52.4%–57.1% (noninterest opex / net rev)
Capex % of Revenue
S&P 500 all-sector Gross Capex med 4% (2%–7% IQR, 2016–25 panel); Damodaran Net Capex: 3.1%–4.1%
S&P 500 IT = 35% of index capex (Apollo); global cloud hyperscalers 36%–43%; Damodaran Net Capex (incl. M&A): HW 2.9%, Semis 4.4%, Software 17.8%
Damodaran Net Capex: Household 1.1%, Food 2.3% (Gross typically ~3%–5% near S&P 500 median)
N/A (Damodaran Net Capex: Regional -1.3%, Money Center 1.8%)
Free Cash Flow Margin
BasisReport: Aero/Def 8% med (4%–15%), Materials 6% (2%–15%)
BasisReport: Tech 18% med (10%–28%), SaaS 24% (12%–40%), mega-cap platforms 25%–35%
BasisReport: Broad 7% med (3%–14%), Food/Bev 8% (4%–15%), branded leaders 10%–15%
N/A (not standard for banks; use ROE/NIM)
Revenue per Employee
Visual Capitalist avg: Ind $320K, Mat $600K; vendor large-cap industrial samples $600K–$800K; broad mfg $28K–$306K (Vena)
B2B Growth Index (2026): Big Tech med $1.49M ($591K–$2.33M IQR; MSFT ~$1.49M, AAPL $2.87M), Semis $799K ($533K–$1.17M), B2B SaaS $395K ($332K–$501K)
No dedicated Staples RPE benchmark retrieved (broad US all-sector med $111K; S&P 493 inflation-adjusted chart spans $500K–$800K)
Damodaran Regional Banks (n=568): $130.5K; Financials vendor avg $611K; Fin Svcs & Cap Mkts med $820K ($518K–$1.16M IQR)

What drives variation: Sub-sector business-model mix dominates dispersion—precision industrials, pure-play SaaS, and premium branded household products anchor the upper quartile of gross and FCF margins, whereas bulk chemicals, hardware OEMs, and commodity food processors compress toward the lower quartile. In 2025–2026, AI data-center buildouts lifted IT to 35% of total S&P 500 capex, sharply splitting capital-heavy hyperscalers from asset-light software peers. [1][2][3][4][5]
2. Workforce Structure, Turnover, and Wage Inflation
Public 10-K filings do not report standardized functional headcount mixes, and retrieved datasets only provide full departmental breakdowns for software companies ($20M–$50M ARR private SaaS survey) alongside cross-industry SG&A title benchmarks (440,636 job titles across 126 large firms) and enterprise finance ratios. Turnover figures also depend heavily on methodology: employer surveys (Mercer, Payscale) measure corporate voluntary attrition (~10%–14%), whereas BLS JOLTS captures all payroll separations including high-churn hourly staff (~30%–47%). [1][2][3][4][5]
Workforce Parameter
Diversified Industrials / Materials
Large-Cap Technology
Consumer Staples
Large & Regional Banks
Functional Mix: R&D / Eng & S&M
No sector-specific 10-K split retrieved; cross-industry APQC med for S&M + R&D combined = 11.2% of FTEs
Scaled SaaS ($20M–$50M ARR, High Alpha): 40% R&D/Product (30% Eng + 10% Prod/Des), 20% S&M (13% Sales + 7% Mktg)
No sector-specific 10-K split retrieved; cross-industry Mktg med 2.3% of FTEs (9.8% of SG&A, upper quartile 17.6%)
No sector-specific 10-K split retrieved
Functional Mix: Ops / Support
Not reported in retrieved datasets (plant/supply chain forms residual majority)
Scaled SaaS (High Alpha): 20% CS/Support + 9% Prof Svcs (practitioner FP&A rule: terminal support 8%–10% at scale)
Not reported in retrieved datasets
Not reported in retrieved datasets
Functional Mix: IT & G&A (Fin, HR, Legal)
Cross-industry medians per 1,000 FTEs (SGABenchmarking): Fin 3.6%, IT 2.3%, HR 2.2%, Legal 0.6% (~8.7% total); large-enterprise Fin 65–79 FTEs/$1B rev (IQR 33–102)
Scaled SaaS (High Alpha): 11% G&A (practitioner/F Suite benchmark stabilizes ~8%–12% above $20M–$200M rev)
Aligns with cross-industry large-enterprise G&A/shared-services benchmarks (~8%–10% Fin/IT/HR/Legal)
Elevated compliance/risk share (Legal/Compliance upper quartile 2.9% of SG&A vs. 2.0% median)
Annual Voluntary Turnover
BLS Mfg quits 1.4%/mo (~17%/yr); Mercer 2026 all-US med 10.0%, avg 12.3%
LinkedIn/industry blogs: 13%–18% (13.2%–16.5% in 2022–25); BLS Info quits 1.1%/mo (~13%/yr)
Mercer 2026 Consumer Goods benchmark: 14%
LinkedIn Fin Svcs: 15%–18% (Mercer Insurance lowest at 8.2%)
Annual Total Turnover (All Exits)
BLS Mfg 2.4%–2.5%/mo (~29%–30%/yr; broad BLS Mfg 30%–40%); Aon hourly mfg 31% (2023–24)
BLS Info 3.0%/mo (~36%/yr incl. 2024–25 layoff waves); HRBench all-industry med 21.5% (IQR 14.2%–29.4%)
No Staples total-exit figure retrieved; sits between Mercer 14% voluntary and 31% hourly mfg
No Banks total-exit figure retrieved; compare HRBench US med 21.5% (IQR 14.2%–29.4%)
Annual Merit Raise % (Normal vs. Recession)
Normal (2024–25): 3.5%–3.6% merit, 3.8%–3.9% total budget (+1.1%–1.2% promos) (Mercer/WorldatWork); Recession (Dec 2009): 1.3% private wage growth vs. 3.6% in Mar 2007 (BLS ECI)
Same macro baseline (3.5%–3.9% normal; 1.3% recession trough), with higher variable/equity share
Same macro baseline (3.5%–3.9% normal; 1.3% recession trough)
3.5%–3.7% merit in services/insurance (Mercer 2024); 1.3% recession wage floor

What drives variation: Seniority and hourly-versus-salaried staffing drive wide attrition spreads—Mercer's 2026 survey records 5.6% voluntary turnover for executives versus 11.3%–11.4% for para-professionals, while hourly manufacturing runs 31% and first-year exits average 25%–35%. Replacement costs scale from ~50%–200% of annual salary overall (SHRM), with secondary industry estimates putting frontline roles near 40%, engineers near 80%, mid-level staff at 125%–150%, and managers/leaders near 200%. [1][2][3][4][5][6]
3. Equity Compensation and Share Count Dynamics
Aggregate U.S. public-company stock-based compensation (SBC) rose from 0.2% of revenue historically to 1.3% ($270B) in 2022 and $390.6B across 1,583 filers by 2025–2026, with nearly 80% awarded to non-executive staff. Because no primary compensation-consultant burn-rate or net-share-change percentile table (e.g., FW Cook, Aon) was present in retrieved sources, gross dilution and net share-count dynamics below are flagged as accounting-reconciled estimates derived from SBC/revenue, buyback payout rates, and valuation multiples. [1][2][3][4][5][6]
Equity Comp Parameter
Diversified Industrials / Materials
Large-Cap Technology
Consumer Staples
Large & Regional Banks
SBC % of Revenue
Damodaran (Jan 2026): Div Chem 0.47%, Spec Chem 0.68%, Mach 0.92%, Aero/Def 1.15%, Elec Eq 1.36%
S&P 500 IT avg 3.8% (Equity Methods); Damodaran: HW 2.5%, Semis 5.0%, Software 7.8%; FY25–26 10-Ks: AAPL 3.1%, MSFT 3.7%, CSCO 6.0%, CRM 8.4%
Sector aggregate <0.5% (Counterpoint Global); Damodaran: Food 0.37%, Soft Bev 0.48%, Household 0.92%
Damodaran: Regional 1.60%, Money Center 2.30%; FY25 10-Ks: C 1.9%, JPM 2.0%, BAC 3.5%
Exclude SBC from Non-GAAP EPS?
5% of S&P 500 industrials exclude
75% of S&P 500 tech excludes (falls significantly only above $60B rev)
Rare (<5%; nearly all firms <1% SBC/rev include)
8% of S&P 500 financials exclude
Annual Gross Share Dilution
No consultant burn-rate table retrieved; accounting-reconciled ~0.5%–1.2% (SBC ÷ Market Cap)
No consultant burn-rate table retrieved; accounting-reconciled ~1.0%–3.0% (higher in mid-cap SaaS)
No consultant burn-rate table retrieved; accounting-reconciled ~0.4%–0.9%
No consultant burn-rate table retrieved; accounting-reconciled ~0.5%–1.5%
Net Share Count Change (Post-Buybacks)
No primary sector quartile table retrieved; typically -1.0% to -2.5%/yr (buybacks exceed modest SBC)
No primary sector quartile table retrieved; mature mega-caps -1% to -3%/yr vs. high-SBC SaaS flat to net dilutive
No primary sector quartile table retrieved; typically -0.5% to -1.5%/yr
No primary sector quartile table retrieved; -1.5% to -3.5%/yr in expansions (0% or dilutive during crises)

What drives variation: Company maturity and engineering-talent competition govern SBC intensity—high-growth software firms routinely grant 8%–17% of revenue in stock and exclude it from non-GAAP EPS, whereas mega-cap platforms (Apple, Microsoft) keep SBC at 3%–4% of revenue and easily shrink net shares via buybacks. Equity price swings also alter GAAP effective tax rates via SBC vesting deductions: Meta's 64% stock drop in 2022 added $471M (+2 pp) to its tax provision. [1][2][3]
4. Capital Allocation, Leverage, and Corporate Bond Pricing
Over the past decade, S&P 500 companies returned an average of 85% of discretionary cash flow via dividends and buybacks, with buybacks surpassing dividends since 1997 and reaching 71% of net income in 2018 (vs. ~36% for dividends). Note that retrieved datasets did not include agency credit-rating distributions by sector; typical rating bands below are qualitative archetype tiers aligned with observed leverage profiles. [1][2][3]
Capital Allocation Metric
Diversified Industrials / Materials
Large-Cap Technology
Consumer Staples
Large & Regional Banks
Dividend Payout Ratio (% of NI)
S&P 500 div payers avg 40.8% (StableBread); Damodaran: Constr Supp 33.5%, Bldg Mat 25.6%, Aero/Def 50.2%
Damodaran HW 16.0%; S&P 500 IT dividend payers avg 51.5% (many software firms pay 0%)
Damodaran Soft Bev 72.7%; mature staples typically 50%–75% (blue-chip cushion typically <60%)
Damodaran: Money Center 28.1%, Regional 36.1%
Buybacks (% of FCF / NI)
Damodaran Div+BB: Constr Supp 70.7% of NI, Aero/Def 128.5% of NI (Net Cash Ret/FCFE 62%–98%)
IT = 27.3% of all S&P 500 buybacks (Q1 2025); Damodaran HW Div+BB 104.7% of NI (Net Cash Ret/FCFE 113%)
Damodaran Soft Bev Div+BB 84.7% of NI (Net Cash Ret/FCFE 103%); buybacks secondary to dividends
Financials = 20.3% of S&P 500 buybacks (Q1 2025); implied buybacks ~23%–36% of NI (Div+BB 59.4%–63.9%)
Net Debt / EBITDA
BasisReport: Ind 1.8x med (0.0–3.5x), Mat 1.9x (0.5–4.0x), Aero/Def 2.3x (0.5–4.0x)
No sector quartile table retrieved; mega-caps net cash to light debt (28 AI tech stocks hold 5% of S&P 500 net debt)
BasisReport: Staples 2.2x med (0.5–3.5x; IG target 1.5–2.5x), Food/Bev 2.4x (1.0–4.0x)
N/A (Assets/Equity ~10.5x–11x; FDIC core leverage ratio 9.1%–9.4%)
Typical Credit Rating Band
Archetype tier (not from agency table): A to BBB
Archetype tier: AAA/AA (mega-cap) to A/BBB+
Archetype tier: A to BBB+
Archetype tier: A-/A+ (GSIBs) to BBB/BBB+ (Regionals)

Corporate Bond Spreads (OAS) and Effective Yields by Rating
Debt pricing in the simulation should sum the prevailing benchmark Treasury yield plus an option-adjusted credit spread (OAS) that widens dramatically in credit crunches: ICE BofA BBB OAS averaged 187 bps from 1996 to 2026 and peaked at 804 bps on December 16, 2008, compared with 102–129 bps in the benign 2025–2026 expansion. [1][2][3][4]
Credit Rating
Benign OAS Spread (Dec 2026)
Long-Term / Stress OAS
Low-Rate Yield (Late 2021)
High-Rate Yield (2025–2026)
Crisis Peak Yield (2008–09)
AAA
48–51 bps (ICE BofA/FRED)
Long-term OAS not printed
2.02% (2016 ref: 3.20%)
4.75%–5.63% (1996–2026 avg 4.13%)
8.25% (Mar 2009)
AA
70 bps
Not printed
Not printed
Not printed (AAA + ~22 bps)
Not printed
A
82 bps
Not printed
Not printed
Not printed (AAA + ~34 bps)
Not printed
BBB
125–129 bps (2025 avg 108, 2026 avg 102)
187 bps (1996–2026 avg; 2021: 124 bps); 804 bps (Dec 2008)
Not directly printed
6.10%–6.16% (Dec 2026)
Not printed
BB (High Yield)
222 bps (+97 bps fallen-angel gap)
Broad HY avg 664 bps (Dec 2026)
Not directly printed
7.08%–7.10% (Dec 2026)
Not printed
Single-B (Ref)
—
—
4.94% (2016 ref: 6.23%)
7.05%–8.96% (1996–2026 avg 8.38%)
23.07% (Nov 2008)

What drives variation: Cash-flow predictability governs debt capacity—staples and defense primes comfortably hold 2.0x–2.5x Net Debt/EBITDA at investment grade, while cyclical machinery and materials producers must de-lever into peaks to avoid crossing the +97 bps BBB-to-BB fallen-angel spread cliff. Broad investment-grade OAS averages 81–99 bps in calm markets, but credit-spread widening during recessions amplifies refinancing stress far faster for BBB/BB issuers than for AAA/A balance sheets. [1][2][3][4]
5. Valuation Multiples and Rate/Growth Sensitivity
Over a 25-year history, the S&P 500 forward P/E averaged 16.75x (±1 standard deviation: 13.45x–20.04x), climbing to a 18.5x–19.1x 10-year average and 19.7x–19.9x 5-year average during the tech-heavy 2016–2026 decade. Because no 20-year sector-level quartile table of forward P/E or EV/EBITDA was present in the retrieved datasets, the table pairs available 5-year ETF trailing P/E averages and sub-sector EV/EBITDA prints with Gordon Growth / DCF sensitivity mechanics (where ⁠P/E = Payout / (Rf + ERP - g)⁠). [1][2][3][4]
Valuation Parameter
Diversified Industrials / Materials
Large-Cap Technology
Consumer Staples
Large & Regional Banks
Empirical P/E Anchor
XLI 5-yr trailing avg 23.7x (WorldPERatio); 20-yr forward P/E quartiles not retrieved
XLK 5-yr trailing avg 33.1x (WorldPERatio); 20-yr forward P/E quartiles not retrieved
XLP 5-yr trailing avg 23.5x (WorldPERatio); Damodaran P&G intrinsic example 18.0x
20-yr bank P/E and P/B quartiles not retrieved (trades below S&P 500 25-yr avg 16.75x)
Empirical EV / EBITDA Anchor
Zabella sub-sectors: Aero/Def 21.6x, Elec Eq 24.6x; 20-yr sector quartiles not retrieved
20-yr sector EV/EBITDA quartiles not retrieved
Zabella: Food Processing 10.0x; branded household quartiles not retrieved
N/A (value on P/E and P/TBV)
Mechanical Rate Sensitivity (+100 bps 10Y)
-23.8% Gordon Growth upper bound (from 18.8x→14.3x holding ERP/g constant)
-35.7% Gordon Growth upper bound (27.8x→17.9x; highest equity duration)
-25.0% Gordon Growth upper bound (21.7x→16.3x; bond-proxy duration)
-16.7% Gordon Growth upper bound (12.0x→10.0x; often cushioned by NIM lift)
Empirical Market-Wide Rate Sensitivity
Damodaran OLS regression: E/P = 3.34% + 0.716 × (10Y Yield) − 0.904 × (10Y−T-Bill Spread) (R² = 0.795) — each +100 bps in 10Y yield lifts E/P by ~72 bps (~-12.5% on a 20x P/E)



Growth & ROIIC Sensitivity
Counterpoint Global DCF (Ke = 6.7%): cutting expected NOPAT growth -300 bps (10%→7% or 15%→12%) reduces Year-1 earnings by only 2.6%–2.7% but cuts warranted P/E by -22.9% to -25.3% when ROIIC > Ke




What drives variation: Revenue visibility, switching costs, and return on incremental invested capital (ROIIC) drive wide intra-sector valuation gaps—electrical equipment (12.7% EBITDA margin) commands 24.6x EV/EBITDA versus 10.0x for higher-margin food processing (15.3%) due to specification-driven multi-year contracts. Market P/E also follows an inverted "U" against real interest rates (depressed during both deflationary crises and high inflation), and incremental growth lowers multiples whenever ROIIC falls below cost of capital. [1][2]
6. Banks-Only Operating & Balance-Sheet Parameters
Banks require a balance-sheet spread and credit-cycle engine—Pre-Provision Net Revenue (⁠NII + Noninterest Income − Noninterest Expense⁠) minus Loan Loss Provisions, bounded by CET1 regulatory capital—rather than standard EBITDA/FCF equations. Because exact 2008–2009 FDIC tabular provision rates were not printed in the retrieved snippets, recession provision ranges below are bounded by FDIC/FRED net-charge-off charts and internal ROA/ROE reconciliation. [1][2]
Bank Metric
Normal / Mid-Cycle
Mild Recession (2020-Style)
Severe Crisis (2008–09 Style)
Notes & Sub-Segment Split
Net Interest Margin (NIM)
3.22%–3.39% (FDIC 2015–19 avg 3.25%; FY23 3.30%, FY24 3.22%, FY25 3.30%, Q4 2025 3.39%)
2.50%–2.56% (FDIC ZIRP record low in Q2–Q3 2021)
Exact 2008–09 NIM not printed; typically ~3.1%–3.5% as short rates drop to 0%
Regionals lean heavier on NII; GSIBs carry larger capital-markets fee mix
Efficiency Ratio
56%–59% (FDIC 56.2%–57.4% in 2024–25; Fifth Third 59.2%; Damodaran 52.4%–57.1%)
Model-reconciled: 58%–64% (lower revenue denominator raises ratio)
Distressed peers exceed 70% (e.g., regional peer 73.5% in 2014 vs. 59.6% in 2018)
Noninterest Expense ÷ Net Operating Revenue (lower is better)
CET1 Capital Ratio
10.5%–12.1% (Fed/BPI industry 12.1%; Regionals 10.0%–11.2%)
~11.0% (Fed Q3 2022; buffered in 2020 by 0% RWA on PPP loans)
Pre-2008 <6.0%; regulatory stress thresholds at 7.0% (buffer) & 4.5% (min)
GSIB surcharge adds ~50–100+ bps to large money-center capital floors
Loan Loss Provisions / NCOs (% of Loans)
FDIC NCOs: 2015–19 avg 0.48%; 2023–25 0.61%–0.67% (credit cards 4.71% in Q1 2025)
2020 actual NCOs stayed 0.51%–0.54% via stimulus (FRED); front-loaded CECL provisions ~1.2%–1.6% (model estimate)
Exact 2008–09 tabular rate not printed; FRED USLSTL chart peaks near ~3.0%–3.5%
Forward-looking CECL provisions spike before actual charge-offs peak
Return on Assets (ROA)
1.10%–1.28% (FDIC 2015–19 avg 1.14%; FY23 1.10%, FY24 1.12%, FY25 1.20%, Q3 2026 1.28%)
Model-reconciled: ~0.60%–0.85%
Near 0% to negative (414 bank failures in 2008–11)
FDIC core leverage ratio 9.14%–9.38% (~10.7x–11x Assets/Equity)
Return on Equity (ROE)
11.8%–12.2% (FDIC 2024–25 prints; regional ROTCE 11.9%–14.7%)
FDIC comparison trough print 6.85%
Near 0% to negative (post-GFC recovery stayed 8.5%–10.0% in 2012–13)
Higher post-2010 CET1 ratios cap structural peak ROE relative to pre-2008

What drives variation: Loan composition and deposit stability separate winners from failures—credit card and non-owner-occupied CRE portfolios experience far steeper charge-offs than prime mortgages, while heavy uninsured deposits paired with long-duration HTM/AFS securities expose banks to severe unrealized-loss and funding shocks when rates jump. [1][2]
7. Quarterly Earnings Reactions & Guidance Dynamics
Consensus analysts systematically trim quarterly S&P 500 EPS estimates by 3.1%–3.2% (15-year average) to 4.2% (20-year average) during the quarter, creating a high structural beat rate in which forward guidance moves stocks far more than backward-looking pennies. Note that FactSet measures price reactions across a 4-day window (two trading days before to two trading days after release) rather than a strict 1-day distribution, and no standalone S&P 500 1-day percentile table was retrieved. [1][2]
Earnings Event Metric
Typical / Historical Average
Range / Distribution Notes
% of S&P 500 Beating EPS Consensus
75%–77% (10-yr avg); 78% (5-yr avg) (FactSet)
Drops to 65% in shock quarters (Q1 2020) and reaches 82%–85% in booms (2025–26)
% of S&P 500 Beating Revenue Consensus
~65%–75% (avg revenue surprise +1.5% 10-yr, +2.0% 5-yr)
62%–63% in slowdowns up to 79%–81% in expansions
% of Guidance Issuers Giving Negative EPS Guidance
60%–61% (10-yr avg); 57%–58% (5-yr avg)
Falls to 42%–49% during strong earnings uptrends
Stock Move on EPS Beat (T−2 to T+2)
+0.9% to +1.0% (FactSet 5-yr avg)
High-expectation names often "sell the news" (Bespoke data cited by BigGo: BofA beats 81% of quarters yet averages -0.6% on earnings day)
Stock Move on EPS Miss (T−2 to T+2)
Asymmetrically steeper than beat gain (exact 5-yr avg clipped in snippet; Q3 2026 all misses -1.1%, mega-cap misses -7.8%)
Overreaction amplified in heavily covered mega-caps with dense algorithmic trading
Beat + Guidance Raised (30-Day Excess)
+4.2% (private quant study by Halcyon, cited in secondary financial press)
Headline beat + guidance cut typically underperforms the index over the following quarter
Miss (<3%) + Guidance Maintained vs. Cut
Maintained/Raised: 70% recover within 45 trading days (med 31 days, 40% faster than cutters)
Miss + Guidance Cut: Decline extends 60+ days, recovery probability drops to 38%

What drives variation: Starting valuation multiples and algorithmic coverage magnify downside asymmetry—expensive growth stocks gain little from routine beats yet drop 7%–16%+ on decelerating KPIs or lowered guidance. In the simulation, weighting forward-guidance changes at roughly 2x–3x the current-quarter EPS surprise accurately mirrors market pricing. [1][2][3][4][5]
8. Total Shareholder Return (TSR) Benchmarks
Data gap note: Neither an exact 5- and 10-year individual S&P 500 stock TSR decile table (10th, 50th, 90th percentile) nor the exact percentage of individual companies outperforming their sector index over 10 years was present in retrieved sources. The table below summarizes verified sector-index annualized returns, long-run individual-stock skewness/drawdown base rates, and strategic-transformation TSR studies.
TSR & Dispersion Benchmark
Empirical Value / Range
Source & Calibration Context
S&P 500 Index Long-Term Annualized TSR
11.7% (long-run Quality study baseline); 14.1% trailing 10-yr (best yr +32.4%, worst -18.1%)
Baseline benchmark for market-relative scoring
10-Year Annualized Sector Index TSR
IT: 20.8% (best +57.8%, worst -28.2%); Industrials: 12.5%; Staples: 10.2% (best +27.6%, worst -8.4%); Materials: 8.3% (Novel Investor)
Annualized volatility diverges sharply: MSCI USA IT 21.9% vs. S&P Staples 13.2% (Curvo)
Individual-Stock Wealth Skewness
~4% of ~28,600 U.S. public stocks (1926–2024) generated all net wealth above 1-month T-bills (Bessembinder)
Extreme right skew implies fewer than half of individual stocks beat their cap-weighted sector average over 10 years
Individual-Stock Max Drawdowns (1985–2024)
85% median peak-to-trough price drawdown (2.5 yrs); 81% mean (3.9 yrs) across 6,500+ U.S. stocks (Counterpoint Global)
Diversified index drawdowns are milder (S&P 500 2007–09 max drawdown -56.8%)
TSR Persistence & Strategic Lift (BCG)
No observable link between past and future long-term TSR for non-transforming firms (short-run momentum ≤1 yr only)
Preemptive transformers beat reactive by +3.0 pp/yr (3-yr); R&D outspenders +5.1% (diminishing returns); long-term orientation +4.8% (+7% in turbulence); new-CEO transformation +9.2% vs. +4.6% (5-yr, after -3.9% Yr-1 dip)
Active Fund Outperformance (Ref)
Only ~12.5% (1 in 8) of active funds beat S&P Composite 1500 over 10 yrs (4%–10% for growth funds over 20 yrs, SPIVA)
Reinforces how difficult sustained benchmark outperformance is under right-skewed returns

What drives variation: Compounding by a small right-tail minority of high-ROIC innovators and successful corporate transformers drives long-term dispersion, while static incumbents mean-revert. Calibrating the simulation's median 10-year company TSR modestly below the cap-weighted sector mean—with wide right-tail rewards for disciplined capital allocation and steep drawdowns for strategic stagnation—reflects real equity markets. [1][2][3][4]
9. Mergers & Acquisitions (M&A)
Corporate M&A moves in 6-to-7-year waves, with S&P World Index firms historically allocating 9%–17% of cash expenditures to M&A (dipping to a 10-year low of 7% in 2025). Note that no Kroll / Duff & Phelps annual percentage of deals ending in goodwill impairment was retrieved, nor a 2000–2025 annual time series of exact cash/debt/stock financing shares. [1][2][3][4]
M&A Parameter
Empirical Benchmark / Range
Calibration Notes
Deal Size Distribution
Barbell-shaped: Megadeals (>$5B) = 26%–48% of global dollar value (2024–26, PwC) and 75% of 2025 strategic value growth (Bain); by count, only 1,080 pure M&A deals exceeded $500M in 2025 out of tens of thousands of total deals
>82% of corporate leaders plan 1–4 deals/yr (KPMG); 67% of >$1B strategic deals in 2026 were scope (new tech/markets) vs. scale
Average Acquisition Premium
~36% over target price 7 days pre-announcement (ECGI academic benchmark); target run-ups often start ~2 months prior
Median strategic EV/EBITDA purchase multiple: 10.4x (2025, Bain)
Target Announcement CAR (3-Day)
+16.0% overall (+20.1% no-stock/cash deals vs. +13.0% stock deals; Andrade, Mitchell & Stafford)
Target shareholders capture nearly all combined synergy value (+1.8% combined CAR)
Financing Mix (Cash / Debt / Stock)
Acquirers strongly prefer cash (~3:1 ratio vs. stock in academic samples; stock concentrates in larger deals); private credit and all-equity re-emerged in 2025–26 (Deloitte survey)
Exact 2000–2025 annual % cash/debt/stock breakdown not retrieved
Acquirer Announcement CAR (3-Day)
All-Cash: +0.4% (combined +3.6%); All-Stock: -1.5% (combined +0.6%; typically 2%–5% below cash); Mixed: intermediate; 43.6% of deals yield negative acquirer CAR
Serial acquirers with prior deal success earn +1.02% higher CAR (Jaffe et al.)
Goodwill Impairments & Deal Failure
No Kroll/Duff & Phelps goodwill-impairment % of deals retrieved. HBR (2011) summarized broad M&A failure-rate studies at 70%–90%, though definitions vary widely
Integration diligence (50%) and synergy realization (37%) top corporate execution risks (KPMG)
Sign-to-Close & Integration Timelines
Sign-to-Close: Median 6.4 months (2005–24, +25% over 20 yrs, McKinsey; 30–60d minimal antitrust, 6–12+ mo in-depth); PMI: several months (tuck-ins) to multiple years (large/complex)
Cross-border and regulatory scrutiny drive delays

What drives variation: Payment currency and relative deal size dominate acquirer reactions—small cash tuck-ins by experienced buyers often earn flat-to-slightly-positive returns, while large stock-financed deals typically lose 2%–5% (and extreme missteps like Global Payments/Worldpay drop 17% in a day). Notably, Savor & Lu (2009) show that successful stock acquirers outperform exogenously failed stock bidders by +13.6% to +31.2% over 1–3 years, indicating that the announcement drop primarily reflects Myers-Majluf overvaluation signaling rather than pure deal destruction. [1][2]
10. Divestitures, Spin-offs, and the Conglomerate Discount
Pure tax-free spin-offs (IRC Section 355, distributing ≥80% of subsidiary equity) and focus-increasing divestitures historically generate positive announcement returns and multi-year post-separation outperformance, though with wide winner-take-all dispersion. [1][2]
Restructuring Parameter
Empirical Benchmark / Range
Study / Source Context
Parent Post-Spin Excess Return
Positive short-run announcement CAR; +3.7% cumulative excess return (+0.27%/mo) over first 15 months post-spin (McConnell et al., 2001–12, n=146)
Capital-allocation efficiency improves immediately post-spin (largest for moderately diversified parents) before attenuating
Spun-Off Subsidiary Excess Return (1–3 Yrs)
~+10%/yr over 3 yrs (Cusatis et al., 1963–90); +11.3% to +13.4% in 12–18 mo (JPM, Lehman, Credit Suisse); +17.1% over 22 months (+31.6% raw, McConnell et al., 2001–12)
Driven by pure-play multiple re-rating, aligned equity incentives, and elevated takeover likelihood
Spin-Off Return Dispersion (Yr 1)
Top quartile +98% vs. bottom quartile -39% (Deloitte/Edge Group, 2000–14); Mean +29.5% vs. Median +4.9% (Spin-off Investor, 2000–15)
Planning >6 months yields 50% greater returns; healthcare (+45% Yr-1) and small-cap spins outperform
"Conglomerate Discount" Estimate
Berger-Ofek log excess value baseline -9.3%, dropping to -8.1% and -3.8% to -4.8% after governance controls (NYU/SSRN study)
Scholarly debate: Discount shrinks up to 65% during industry distress (Gopalan & Xie 2011); Hund, Monk & Tice (2024, CFR) argue Berger-Ofek largely reflects poor size/age matching

What drives variation: Pre-spin planning rigor, director industry experience combined with equity ownership, and how much debt the parent loads onto SpinCo separate the +98% top quartile from the -39% laggards. Modeling a modest 5%–10% conglomerate multiple discount in expansions—which narrows or converts into an internal-capital-market buffer during recessions—captures both sides of the academic evidence. [1][2]
11. Activist Investors
Shareholder activism reached record global and North American volumes in 2024–2026, supported by >$200 billion in AUM across the top 50 activist hedge funds (roughly 4x pre-GFC peaks). [1][2]
Activism Parameter
Empirical Benchmark / Range
Source & Trend Context
Annual Campaign Volume (North America)
168 (2024) → 202 (2025) → 94 in H1 2026 (+19% YoY; 184 global H1 record, Lazard)
Campaigns at $1B+ firms rose +15.2% YoY (Bloomberg); activists increasingly target industry leaders alongside laggards
Implied Annual Targeting Rate
No explicit S&P 500 targeting % printed; ~168–202 annual NA campaigns across ~4,800+ listed firms implies ~3%–5%/yr baseline (higher for bottom-quartile TSR)
30% of activists launched multiple campaigns (up from 23%)
Common Demand Mix (Multi-Demand)
M&A / Breakup: 40% (~1/3 in 2025); Capital Allocation: 39% (vs. 23% historical); Board Seats: 35%; Strategy / Ops (incl. AI): 23% (Lazard H1 2026)
Environmental/social framing drove 56% of net demand growth (2019–24)
Outcomes & Board Seat Win Rate
Activists won 75% of initial board seats sought at U.S. targets in 2025 (4-yr avg 64%, Barclays)
Vast majority won via settlement agreements rather than proxy votes (43 U.S. settlements YTD Q3 2025 vs. 29 in 2024); 23.6% of US shareholder proposals withdrawn
Announcement Stock Reaction
~+7% abnormal return around investment announcement (no 1-yr reversal); ~+6% outperformance over 3- and 5-yr horizons (academic literature cited by PwC)
Accompanied by measurable post-campaign ROA and capital-efficiency gains

What drives variation: Chronic TSR underperformance, unallocated cash balances, multi-division discounts, and questionable M&A or AI capex plans sharply increase targeting odds. Because settlements far outnumber full proxy fights, giving players a "Settle (grant 1–2 seats + adopt capital-return/divestiture demand) vs. Fight Proxy Contest (high cost, 64%–75% risk of losing seats)" choice accurately mirrors boardroom reality. [1][2][3][4][5][6][7][8][9][10][11]
12. CEO Careers, Turnover, and Executive Departure Reactions
S&P 500 CEO tenures have compressed since 2021 as boards link CEO retention more tightly to relative TSR and strategic transformation. Note that no standalone event-study abnormal return for CFO departures was present in retrieved sources. [1][2][3][4][5][6][7][8][9][10][11]
CEO / CFO Career Parameter
Empirical Benchmark / Range
Notes & Variation
Average & Median CEO Tenure (S&P 500)
Mean: 8.1–10.7 yrs (Spencer Stuart: 11.2 in 2021–22 → 8.3 in 2024 → 8.1 in 2025 → 10.7 in 2026 via marathoners; Conference Board: 7 yrs in 2024 → 9 yrs in 2025); Median: 7.8 yrs
Nearly 25% of S&P 500 (~40% of S&P 1500) CEOs leave within 5 yrs; Consumer avg 7.1 yrs; first-timers outlast seasoned hires (9.5 vs. 6.7 yrs)
Annual CEO Turnover Rate (Total)
10%–13% S&P 500 (50 exits in 2024 = 10%, 59 in 2025 = ~12%–13%; long-run academic panel 9.9%)
2024 S&P 1500 by sector: Industrials & Consumer 12%, Financials & TMT 7% (TMT jumped from 18 to 33 exits in 2025)
Forced vs. Voluntary Turnover Split
Academic panels: 2.1%–2.8% of firm-years forced vs. 7.2% voluntary (~21%–28% of exits forced; cross-sectional prob 0.25%–6.0%)
Strict proxy-disclosed "resignations under pressure" = 8%–10% of exits (9% S&P 500 in 2024, Spencer Stuart)
Underperformance Firing Sensitivity
42% of S&P 500 CEO changes in 2024 occurred at firms with bottom-quartile (<25th pct) TSR (up from 30% in 2017, Conference Board)
Boards also punish bad luck: industry drop from 90th→10th pct doubles forced CEO turnover (Jenter & Kanaan 2015); 90th pct short interest raises risk +40%–50%
Succession Pipeline & Governance
S&P 500 internal hires 77% (2024) → 67% (2025); external jumped 18% → 33% (Conference Board); S&P 1500 COOs/Presidents 48%, CFOs ~9%
Chair/CEO roles are split at 60% of S&P 500 boards (up from 47% in 2014)
Stock Reaction to CEO Departure
Conditional (MDPI 2021): Firing an underperformer citing performance yields positive CAR; firing an outperformer or giving vague/nontransparent reasons yields negative CAR (extreme shock CARs reach -12%, RFS)
Post-turnover stock volatility rises even after planned internal successions (NY Fed); Year-1 transformation TSR averages -3.9%
Stock Reaction to CFO Departure
No standalone empirical CFO-departure CAR table retrieved
For game design, model orderly CFO retirement near 0% and sudden/unexplained resignation as a negative governance/accounting risk signal

What drives variation: Idiosyncratic underperformance, industry turbulence, and board independence drive dismissal risk—a +1 SD (+2%) rise in industry volatility increases annual forced-turnover odds by +0.20 to +0.33 pp, whereas entrenched Chair/CEOs experience lower firing sensitivity. [1][2][3]
13. Macroeconomic Shock Regimes (2008–09, 2020, 2022)
Data gap note: Complete sector-by-sector tables of exact revenue, operating-margin, and forward-P/E changes across all three crises were not present in retrieved sources; the matrix below compiles verified index, credit, banking, and individual-company metrics alongside documented sector behaviors.
Macro Shock Episode
Broad Market & Macro Backdrop
Diversified Industrials / Materials
Large-Cap Technology
Consumer Staples
Large & Regional Banks
2008–09 Great Recession (Dec 2007–Jun 2009)
S&P 500 price -56.8%; 4Q operating EPS -56.7% over 9 qtrs; unemp 5.0%→10.0%; BBB OAS 804 bps; private wage growth 3.6%→1.3%
Deep capex/commodity slump; bulk materials FCF swung deeply negative (exact sector rev/margin table not retrieved)
Nasdaq fell -55.6% peak-to-trough on IT freeze (exact sector margin table not retrieved)
Defensive outperformer; inelastic demand insulated sales and margins vs. cyclicals
Crisis epicenter: 414 bank failures (2008–11); pre-crisis CET1 <6%; heavy credit losses pushed ROA/ROE near zero/negative
2020 COVID Shock (Feb–Apr 2020 + Rebound)
Q2 GDP -32.9% ann.; unemp 3.5%→14.7%; S&P 500 -33.8% crash then +16.2% FY; Q1 EPS -13.7% (CY est -17.8% EPS, -2.9% rev); 10Y <0.40%; Fwd P/E jumped 15.6x→20.3x
Bifurcated impact: aerospace/capex hit (Honeywell FCF -12.2%) vs. PPE demand surge (3M FCF +22.7%)
Major winner: remote-work/cloud acceleration lifted S&P 500 Growth +33.5% (vs. Value +1.4%) with multiple expansion
Resilient pantry-stocking demand and stable margins
NIM plunged to record low 2.50%–2.56% (Q2–Q3 2021); front-loaded provisions offset by trading fees & 0%-RWA PPP loans
2022 Rate-Hiking Cycle (2022–2023)
S&P 500 -19.7% price (-18.1% TR); 10Y yield rose to 4%–5%, pushing E/P−10Y ERP negative; nominal S&P 500 rev grew +9.8% on inflation
Input-cost/working-capital drag (Honeywell 2022 FCF -12.2%, 3M -31.5%) partly offset by nominal pricing
Hardest hit by duration compression: IT 10-yr worst annual TR -28.2% (Meta -64%); sharp multiple reset
Defensive relative winner: Staples 10-yr worst annual TR only -8.4%; pricing power buffered inflation
Bifurcated: NIM jumped +35 bps to 3.30% (2023), but unrealized HTM/AFS bond losses triggered Mar 2023 regional failures ($81.3B BTFP)

What drives variation: The shock's transmission channel dictates sector winners and losers—credit crises hammer banks and cyclicals (2008–09), zero-rate demand shocks supercharge long-duration tech (2020), and rapid rate hikes compress high-multiple tech while exposing asset-liability duration mismatches at banks (2022–2023). [1][2][3][4]
14. Accounting Scandals, Restatements, and SEC Enforcement
Outright fraud is rare among S&P 500 large caps, whereas technical "little r" revisions and non-fraud "Big R" (Form 8-K Item 4.02) restatements occur at steady low-single-digit annual base rates. [1][2][3][4]
Accounting Risk Metric
Annual Frequency / Share
Market Impact & Details
Total Restatements (Big R + little r)
4.8% of SEC registrants (2020 low) to 12.7% (2021 SPAC spike; 402 total in 2022, Audit Analytics)
Large Accelerated Filers represent only 21% of 2023 restatements (vs. 62% small non-accelerated); 68% of income-impacting restatements lower net income
Material "Big R" (Item 4.02) Restatements
~3%/yr of public companies (2005–2024 PCAOB avg; 262–304 filings/yr in 2022–23; Big R = 38% of total in 2022)
29% follow an auditor change in the prior year (vs. 11% baseline); top 2023 issues: revenue recognition (16%), expense recording (13%), accruals (12%)
Fraud Share of Big R Restatements
3%–7% of Big R restatements (3% in 2018–22; 7% over 10-yr study)
Implies ~0.1%–0.2%/yr fraud rate across all public companies
SEC Accounting & Auditing Enforcement
44 (FY21) → 68 (FY22) → 83 (FY23, $583M settlements), then -68% YoY in FY25 (Cornerstone Research)
Roughly <1%–1.5%/yr of registrants; 63% of FY22 actions alleged revenue-recognition and/or ICFR violations
Stock Drop: Routine / Technical Item 4.02
-1.1% avg 1-day CAR (med -0.5%); -2.0% avg 20-day CAR (med -2.6%) (SEC-API, 2007–23 ex-2021)
64% filed after-hours; companies self-identify 83% of issues
Stock Drop: Core / Material Restatement
-9.2% avg 2-day CAR (~half, -4.8%, from expected litigation); Sued firms: -20% pre-announcement (T−30 to T−2) + -20% on [0, +1]
Driven by core-account overstatements and class-action litigation risk
Stock Drop: Accused Accounting Fraud
-38% average value loss on announcement (misconduct research cited by Columbia Law Blue Sky Blog)
Often accompanied by forced CEO/CFO dissociation and finance-experienced CEO succession

What drives variation: Market penalties hinge on intent and litigation probability—technical accounting reclassifications trim just 1%–2% from share prices, whereas core revenue overstatements and accused fraud destroy 9% to 38%+ of market value and elevate executive-ouster risk. [1][2]
Summary Table: Suggested Game Parameter Ranges per Sector
The master table below translates Sections 1–14 into internally reconciled starting game parameters (Midpoint [Low–High]), ensuring P&L lines (⁠Gross Margin − R&D − SG&A ≈ EBIT⁠), FCF conversion (⁠NI + D&A + SBC − Gross Capex − ΔNWC⁠), and buyback/dilution math stay self-consistent across quarters. Parameters flagged with ⁠†⁠ fill retrieved data gaps via accounting/DCF reconciliation rather than direct 20-year sector quartiles. Convert annual rates to quarterly steps inside the simulation loop.
Game Parameter
Diversified Industrials / Materials
Large-Cap Technology
Consumer Staples
Large & Regional Banks
Organic Revenue Growth (Annual)†
4.5% [2%–7%]
10.0% [6%–16%]
3.5% [1.5%–5.5%]
4.5% [2%–9%]
Gross Margin (% of Rev)
35% [30%–42%]
65% [45%–75%]
46% [35%–55%]
N/A (NIM: 3.25% [2.5%–3.5%])
R&D % of Revenue
3.0% [2.0%–4.5%]
13.5% [7.0%–18.0%]
1.5% [0.5%–2.5%]
0% (embedded in OpEx)
SG&A % of Revenue
17.5% [14%–21%]
22.5% [10%–30%]
27.5% [20%–34%]
Efficiency Ratio: 57% [52%–64%]
Operating Margin (EBIT %)
14.5% [10%–20%]
29.0% [22%–36%]
17.0% [11%–22%]
PPNR/Assets†: 1.9% [1.5%–2.2%]
EBITDA Margin (% of Rev)
19.0% [14%–24%]
33.5% [25%–40%]
20.5% [15%–25%]
N/A
Gross Capex (% of Rev)†
4.5% [3.0%–6.0%]
6.5% [3.0%–12.0%]*
3.8% [2.5%–5.0%]
~1.5% [1.0%–2.0%]
FCF Margin (GAAP % of Rev)
10.5% [6%–15%]
26.0% [15%–35%]
12.5% [7%–16%]
N/A (ROA: 1.15% [0.6%–1.3%])
Bank Provisions / CET1 / ROE
N/A
N/A
N/A
Prov: 0.5% norm / 1.4%–3.0%† rec; CET1: 11.5% [10%–13%]; ROE: 12.5% [7%–15%]
Revenue per Employee ($K)
$450K [$300K–$750K]
$900K [$400K–$2,000K]
$550K† [$350K–$750K]
$500K [$130K reg – $850K GSIB]
Voluntary / Total Turnover (Annual)
12% Vol / 30% Total
15% Vol / 22% Total
14% Vol / 25%† Total
15% Vol / 22%† Total
Merit Wage Inflation (Annual)
3.5% [1.3% rec – 4.0%]
3.6% [1.3% rec – 4.5%]
3.5% [1.3% rec – 4.0%]
3.5% [1.3% rec – 4.0%]
SBC % of Revenue
0.9% [0.5%–1.5%]
5.5% [3.0%–10.0%]
0.7% [0.4%–1.2%]
2.0% [1.5%–3.5%]
Gross Dilution / Net Share Change†
+0.8% / -1.6% [-1% to -2.5%]
+2.0% / -1.0% [-2.5% to +1%]
+0.6% / -0.9% [-0.5% to -1.5%]
+1.0% / -2.0% [-3.5% to 0%]
Dividend Payout (% of NI)
40% [30%–50%]
20% [0%–35%]
60% [50%–75%]
32% [25%–40%]
Buybacks (% of FCF; Banks % of NI)
45%† [30%–55%]
65%† [50%–80%]
30%† [20%–40%]
32% of NI [0% rec – 40%]
Target Leverage & Credit Rating†
1.8x [1.0–2.8x] · A/BBB+
0.0x [-1.0–1.0x] · AA/A
2.2x [1.5–2.8x] · A/BBB+
10.5x Assets/Eq · A/BBB+
Forward P/E (Mid-Cycle Range)†
19x [15x–22x]
26x [20x–32x]
21x [17x–24x]
11.5x [9x–14x]
EV / EBITDA (Mid-Cycle Range)†
12.5x [10x–15x]
18.0x [14x–24x]
14.0x [11x–16x]
N/A
Realized P/E Sensitivity (+100 bps 10Y)†
-12% [-10% to -15%]
-18% [-15% to -22%]
-12% [-10% to -15%]
-8% [-5% to -12%]
Cross-Sector Engine Defaults (All Archetypes)
Earnings: 76% beat rate; Beat +1%, Beat+Raise +4.2%, Miss+Cut -5% to -10% · Bond OAS: AAA 50, AA 70, A 82, BBB 125 (avg 187, crisis 804), BB 222+ bps · M&A: 36% premium, 6.4 mo close, Cash Acq +0.4% vs. Stock -1.5% to -4% · Spin-Off: Parent +3.7%, SpinCo +13%–17% (high variance) · Activism: ~4%/yr base (3x if bottom-quartile TSR), +6%–7% pop, 64%–75% seat win · CEO Firing: ~2.5%/yr base (2x–3x if bottom-quartile TSR), med tenure 7.8 yrs · Accounting: 3%/yr Big R (-2% routine / -9% core / -20% sued), ~0.1%–0.2%/yr fraud (-38%).




*Set Large-Cap Technology gross capex to 25%–40% of revenue only if modeling an AI hyperscaler sub-archetype. [1][2]

1. https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/margin.html (Operating and Net Margins - NYU Stern)
2. https://www.zabella.net/blog/ebitda-margin-by-industry (EBITDA Margin by Industry: December 2026 - Yury Zabella)
3. https://www.basisreport.com/resources/fcf-margin-by-industry-sector-benchmarks (FCF Margin by Industry: Sector Benchmarks (2024) - Basis Report)
4. https://www.apollo.com/wealth/insights-news/insights/daily-spark/it-capex-now-accounts-for-more-than-a-third-of-s-p-500-capex-spending (IT Capex Now Accounts for More Than a Third of S&P 500 Capex)
5. https://en.macromicro.me/charts/153312/world-csp-industry-average-capital-expenditure-revenue-of-major-companies (World - Average CapEx-to-Revenue Ratio for Major Companies)
6. https://www.qooper.io/blog/employee-turnover-statistics (Employee Turnover Statistics: U.S. Rates and Industry Benchmarks)
7. https://www.fdic.gov/quarterly-banking-profile/data-tables-q1-2025.pdf (FDIC Quarterly Banking Profile)
8. https://www.federalreserve.gov/publications/files/202211-supervision-and-regulation-report.pdf (Supervision and Regulation Report | Federal Reserve)
9. https://manuals.plus/m/3b0c912e2eec59a717fced453b396b08bc38bfe60f1391725a0756722dd925d6 (S&P 500 DIPs (Annual) - Product document)
10. https://www.newyorkfed.org/medialibrary/media/research/staff_reports/sr1042.pdf (Bank Funding Risk, Reference Rates, and Credit Supply)
11. https://www.scielo.org.mx/j/ineco/a/c8BhZGWdmRJ4NLZNwPtqX5m/?lang=en (Bank runs in practice and theory - SciELO México)
