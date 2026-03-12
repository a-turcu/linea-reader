/**
 * Feasibility & pricing calculator for LLM-based translation + alignment.
 *
 * Usage:
 *   npx tsx experiments/llm-alignment/costCalculator.ts
 *
 * Adjust CONFIG to explore different scenarios.
 */

// ── Cost model (per page) ──────────────────────────────────────────────

const COST_MODEL = {
  // Page composition (from real Oorlogswinter data)
  wordsPerPage: 300,
  sentencesPerPage: 30,
  avgWordsPerSentence: 10,

  // Translation (llama-3.3-70b-versatile, 1 call per page)
  translation: {
    inputTokensPerPage: 650,   // 150 system + 500 user
    outputTokensPerPage: 500,
    inputPricePerM: 0.59,
    outputPricePerM: 0.79,
  },

  // Alignment (gpt-oss-120b, per-sentence, reasoning: medium)
  alignment: {
    systemPromptTokens: 400,
    userTokensPerSentence: 35,
    outputTokensPerSentence: 750,  // includes ~700 reasoning tokens
    inputPricePerM: 0.15,
    outputPricePerM: 0.60,
    promptCachingDiscount: 0.5,    // 50% off cached system prompt
  },

  // Vercel
  vercel: {
    proBasePricePerMonth: 20,
  },
};

function costPerPage(m: typeof COST_MODEL): { translation: number; alignment: number; total: number } {
  const tInput = (m.translation.inputTokensPerPage / 1e6) * m.translation.inputPricePerM;
  const tOutput = (m.translation.outputTokensPerPage / 1e6) * m.translation.outputPricePerM;

  // Per-sentence alignment with prompt caching
  const cachedInputPrice = m.alignment.inputPricePerM * (1 - m.alignment.promptCachingDiscount);
  const perSentInput =
    (m.alignment.systemPromptTokens / 1e6) * cachedInputPrice +
    (m.alignment.userTokensPerSentence / 1e6) * m.alignment.inputPricePerM;
  const perSentOutput = (m.alignment.outputTokensPerSentence / 1e6) * m.alignment.outputPricePerM;

  const aTotal = m.sentencesPerPage * (perSentInput + perSentOutput);

  return {
    translation: tInput + tOutput,
    alignment: aTotal,
    total: tInput + tOutput + aTotal,
  };
}

// ── Tier & scaling config ──────────────────────────────────────────────

const CONFIG = {
  // Tier definitions
  tiers: {
    free: {
      name: 'Free',
      pricePerMonth: 0,
      pagesPerDay: 3,             // ~12 min reading, enough to try it out
      readingMinPerPage: 4,
    },
    basic: {
      name: 'Basic',
      pricePerMonth: 5,
      pagesPerDay: 15,            // ~1 hour reading
      readingMinPerPage: 4,
    },
    pro: {
      name: 'Pro',
      pricePerMonth: 12,
      pagesPerDay: 50,            // ~3+ hours, effectively unlimited for most
      readingMinPerPage: 4,
    },
  },

  // User scenarios to model
  scenarios: [
    { name: 'Launch',       freeUsers: 50,   basicUsers: 5,   proUsers: 2   },
    { name: 'Growing',      freeUsers: 200,  basicUsers: 30,  proUsers: 10  },
    { name: 'Established',  freeUsers: 500,  basicUsers: 100, proUsers: 30  },
    { name: 'Scale',        freeUsers: 2000, basicUsers: 300, proUsers: 100 },
  ],

  // What % of users are active on any given day
  dailyActiveRate: 0.4,

  // What % of pages read need new translation (rest already cached)
  pctNewPages: 0.7,
};

// ── Calculations ───────────────────────────────────────────────────────

function calculate(c: typeof CONFIG) {
  const cpp = costPerPage(COST_MODEL);

  const tiers = Object.values(c.tiers);

  return c.scenarios.map(scenario => {
    const userCounts = [scenario.freeUsers, scenario.basicUsers, scenario.proUsers];

    // Per-tier monthly volumes
    const tierResults = tiers.map((tier, i) => {
      const users = userCounts[i];
      const dauUsers = users * c.dailyActiveRate;
      const pagesPerDayTotal = dauUsers * tier.pagesPerDay * c.pctNewPages;
      const pagesPerMonth = pagesPerDayTotal * 30;
      const groqCost = pagesPerMonth * cpp.total;
      const revenue = users * tier.pricePerMonth;
      const readingMinPerDay = tier.pagesPerDay * tier.readingMinPerPage;

      return {
        tierName: tier.name,
        price: tier.pricePerMonth,
        users,
        dauUsers,
        pagesPerMonth: Math.round(pagesPerMonth),
        groqCost,
        revenue,
        readingMinPerDay,
      };
    });

    const totalUsers = userCounts.reduce((a, b) => a + b, 0);
    const totalPagesPerMonth = tierResults.reduce((a, t) => a + t.pagesPerMonth, 0);
    const totalGroqCost = tierResults.reduce((a, t) => a + t.groqCost, 0);
    const totalRevenue = tierResults.reduce((a, t) => a + t.revenue, 0);
    const vercelCost = COST_MODEL.vercel.proBasePricePerMonth;
    const totalCost = totalGroqCost + vercelCost;
    const profit = totalRevenue - totalCost;
    const margin = totalRevenue > 0 ? (profit / totalRevenue) * 100 : -Infinity;

    // Rate limit check (peak minute: assume all DAU pages compressed into 1 hour)
    const totalDAUPages = tierResults.reduce((a, t) => a + t.dauUsers * c.tiers[Object.keys(c.tiers)[tierResults.indexOf(t)] as keyof typeof c.tiers].pagesPerDay * c.pctNewPages, 0);
    const peakPagesPerMin = totalDAUPages / 60;
    const peakAlignCallsPerMin = peakPagesPerMin * COST_MODEL.sentencesPerPage;
    const peakAlignTpm = peakAlignCallsPerMin * (COST_MODEL.alignment.systemPromptTokens + COST_MODEL.alignment.userTokensPerSentence + COST_MODEL.alignment.outputTokensPerSentence);

    return {
      name: scenario.name,
      tierResults,
      totalUsers,
      totalPagesPerMonth,
      totalGroqCost,
      vercelCost,
      totalCost,
      totalRevenue,
      profit,
      margin,
      peakPagesPerMin,
      peakAlignCallsPerMin,
      peakAlignTpm,
    };
  });
}

// ── Output ─────────────────────────────────────────────────────────────

function fmt(n: number, d = 0): string { return n.toLocaleString('en-US', { maximumFractionDigits: d }); }
function usd(n: number): string {
  if (Math.abs(n) < 0.01 && n !== 0) return '$' + n.toFixed(4);
  return '$' + n.toFixed(2);
}
function pct(used: number, limit: number): string {
  const p = (used / limit) * 100;
  return p > 80 ? `${p.toFixed(0)}% 🔴` : p > 50 ? `${p.toFixed(0)}% 🟡` : `${p.toFixed(0)}% 🟢`;
}

function print(c: typeof CONFIG) {
  const cpp = costPerPage(COST_MODEL);
  const results = calculate(c);

  console.log('\n' + '═'.repeat(70));
  console.log('  Interlinear Reader — Pricing & Scaling Calculator');
  console.log('═'.repeat(70));

  // Unit economics
  console.log('\n┌─ Unit Economics ───────────────────────────────────────────────┐');
  console.log(`│  Cost per page: ${usd(cpp.total)} (translation: ${usd(cpp.translation)}, alignment: ${usd(cpp.alignment)})`);
  console.log(`│  DAU rate: ${(c.dailyActiveRate * 100).toFixed(0)}%    New page rate: ${(c.pctNewPages * 100).toFixed(0)}%`);
  console.log('└────────────────────────────────────────────────────────────────┘');

  // Tier overview
  console.log('\n┌─ Tiers ────────────────────────────────────────────────────────┐');
  for (const tier of Object.values(c.tiers)) {
    const readingMin = tier.pagesPerDay * tier.readingMinPerPage;
    const costPerUserMonth = tier.pagesPerDay * c.dailyActiveRate * c.pctNewPages * 30 * cpp.total;
    const marginPerUser = tier.pricePerMonth - costPerUserMonth;
    console.log(`│  ${tier.name.padEnd(8)} ${usd(tier.pricePerMonth).padEnd(6)}/mo  ${tier.pagesPerDay} pages/day (~${readingMin} min)  cost: ${usd(costPerUserMonth)}/user/mo  margin: ${tier.pricePerMonth > 0 ? usd(marginPerUser) : 'n/a'}`);
  }
  console.log('└────────────────────────────────────────────────────────────────┘');

  // Scenarios
  console.log('\n┌─ Scenarios ────────────────────────────────────────────────────┐');
  console.log('│' + ''.padEnd(68) + '│');

  const header = `│  ${''.padEnd(14)} ${'Free'.padStart(7)} ${'Basic'.padStart(7)} ${'Pro'.padStart(7)}  │ ${'Pages/mo'.padStart(9)} ${'Groq'.padStart(8)} ${'Revenue'.padStart(9)} ${'Profit'.padStart(9)} │`;
  console.log(header);
  console.log('│  ' + '─'.repeat(66) + '│');

  for (const r of results) {
    const t = r.tierResults;
    const profitColor = r.profit >= 0 ? '' : '';
    console.log(
      `│  ${r.name.padEnd(14)} ${String(t[0].users).padStart(7)} ${String(t[1].users).padStart(7)} ${String(t[2].users).padStart(7)}  │ ${fmt(r.totalPagesPerMonth).padStart(9)} ${usd(r.totalGroqCost).padStart(8)} ${usd(r.totalRevenue).padStart(9)} ${usd(r.profit).padStart(9)} │`
    );
  }

  console.log('│' + ''.padEnd(68) + '│');
  console.log('│  (+ Vercel Pro base: $20/mo fixed)' + ''.padEnd(33) + '│');
  console.log('└────────────────────────────────────────────────────────────────┘');

  // Detailed per-scenario
  for (const r of results) {
    console.log(`\n  ┌─ ${r.name} (${fmt(r.totalUsers)} users) ─────────────────────────────────────┐`);

    for (const t of r.tierResults) {
      if (t.users === 0) continue;
      console.log(`  │  ${t.tierName}: ${t.users} users → ${fmt(t.pagesPerMonth)} pages/mo → Groq: ${usd(t.groqCost)}, Rev: ${usd(t.revenue)}`);
    }

    console.log(`  │`);
    console.log(`  │  Groq:    ${usd(r.totalGroqCost)}`);
    console.log(`  │  Vercel:  ${usd(r.vercelCost)}`);
    console.log(`  │  Total:   ${usd(r.totalCost)}`);
    console.log(`  │  Revenue: ${usd(r.totalRevenue)}`);
    const profitLabel = r.profit >= 0 ? 'Profit' : 'Loss';
    console.log(`  │  ${profitLabel}:  ${usd(r.profit)} (${r.margin.toFixed(0)}% margin)`);
    console.log(`  │`);
    console.log(`  │  Rate limits (peak hour):`);
    console.log(`  │    Alignment RPM: ${fmt(r.peakAlignCallsPerMin, 0)} / 1,000  ${pct(r.peakAlignCallsPerMin, 1000)}`);
    console.log(`  │    Alignment TPM: ${fmt(r.peakAlignTpm, 0)} / 250,000  ${pct(r.peakAlignTpm, 250000)}`);
    console.log(`  └─────────────────────────────────────────────────────────────┘`);
  }

  // Break-even analysis
  console.log('\n┌─ Break-even Analysis ─────────────────────────────────────────┐');
  const fixedCost = COST_MODEL.vercel.proBasePricePerMonth;
  const basicTier = c.tiers.basic;
  const proTier = c.tiers.pro;
  const basicMarginPerUser = basicTier.pricePerMonth - (basicTier.pagesPerDay * c.dailyActiveRate * c.pctNewPages * 30 * cpp.total);
  const proMarginPerUser = proTier.pricePerMonth - (proTier.pagesPerDay * c.dailyActiveRate * c.pctNewPages * 30 * cpp.total);
  const freeCostPerUser = c.tiers.free.pagesPerDay * c.dailyActiveRate * c.pctNewPages * 30 * cpp.total;

  console.log(`│  Fixed cost: ${usd(fixedCost)}/mo (Vercel Pro)`);
  console.log(`│`);
  console.log(`│  Free user costs:     ${usd(freeCostPerUser)}/mo each`);
  console.log(`│  Basic user margin:   ${usd(basicMarginPerUser)}/mo each`);
  console.log(`│  Pro user margin:     ${usd(proMarginPerUser)}/mo each`);
  console.log(`│`);

  // How many paying users to cover N free users + fixed costs
  for (const freeCount of [50, 200, 500, 1000]) {
    const freeCost = freeCount * freeCostPerUser;
    const toCover = fixedCost + freeCost;
    const basicNeeded = Math.ceil(toCover / basicMarginPerUser);
    const proNeeded = Math.ceil(toCover / proMarginPerUser);
    console.log(`│  ${freeCount} free users → need ${basicNeeded} Basic OR ${proNeeded} Pro to break even`);
  }
  console.log('└────────────────────────────────────────────────────────────────┘\n');
}

print(CONFIG);
