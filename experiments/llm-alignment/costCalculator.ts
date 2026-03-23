/**
 * Feasibility & pricing calculator for LLM-based translation + alignment.
 *
 * Based on real measurements from Koch - Het Diner (326 words, 17 sentences, 48 API calls per page).
 *
 * Pipeline steps per page:
 *   1. Translation (llama-3.3-70b) — 1 call
 *   2. Alignment (gpt-oss-120b) — 1 call per sentence
 *   3. Idiom detection (gpt-oss-120b) — 1 call per sentence
 *   4. Idiom verification (gpt-oss-120b) — ~76% of sentences
 *
 * Usage:
 *   npx tsx experiments/llm-alignment/costCalculator.ts
 *
 * Adjust CONFIG to explore different scenarios.
 */

// ── Cost model (per page) ──────────────────────────────────────────────

const COST_MODEL = {
  // Page composition (measured from Koch - Het Diner, Mar 2026)
  wordsPerPage: 326,
  sentencesPerPage: 17,
  avgWordsPerSentence: 19,

  // Translation (llama-3.3-70b-versatile, 1 call per page)
  // Measured: 886 prompt, 1017 completion
  translation: {
    inputTokensPerPage: 886,
    outputTokensPerPage: 1017,
    inputPricePerM: 0.59,
    outputPricePerM: 0.79,
  },

  // Alignment (gpt-oss-120b, 1 call per sentence)
  // Measured per-sentence avg: 584 prompt (447 system + 137 user), 1110 completion (includes CoT reasoning)
  alignment: {
    systemPromptTokens: 447,
    userTokensPerSentence: 137,
    outputTokensPerSentence: 1110,
    inputPricePerM: 0.15,
    outputPricePerM: 0.60,
    promptCachingDiscount: 0.5,
  },

  // Idiom detection (gpt-oss-120b, 1 call per sentence)
  // Measured per-sentence avg: 1277 prompt (1186 system + 91 user), 488 completion
  idiomDetection: {
    systemPromptTokens: 1186,
    userTokensPerSentence: 91,
    outputTokensPerSentence: 488,
    inputPricePerM: 0.15,
    outputPricePerM: 0.60,
    promptCachingDiscount: 0.5,
  },

  // Idiom verification (gpt-oss-120b, ~76% of sentences trigger verification)
  // Measured per-call avg: 423 prompt (355 system + 68 user), 187 completion
  // 13 out of 17 sentences needed verification
  idiomVerification: {
    verificationRate: 13 / 17,    // ~76% of sentences trigger verification
    systemPromptTokens: 355,
    userTokensPerSentence: 68,
    outputTokensPerSentence: 187,
    inputPricePerM: 0.15,
    outputPricePerM: 0.60,
    promptCachingDiscount: 0.5,
  },

  // Infrastructure
  // Vercel: free tier, Supabase: free tier, Redis: $0.2 per 100k commands (pay-per-use)
  infrastructure: {
    fixedMonthly: 0,
    redisCommandsPerPage: 6,
    redisPricePerCommand: 0.2 / 100_000,
  },
};

type CostBreakdown = {
  translation: number;
  alignment: number;
  idiomDetection: number;
  idiomVerification: number;
  total: number;
};

function costPerPage(m: typeof COST_MODEL): CostBreakdown {
  // Translation (1 call per page, llama-3.3-70b)
  const tInput = (m.translation.inputTokensPerPage / 1e6) * m.translation.inputPricePerM;
  const tOutput = (m.translation.outputTokensPerPage / 1e6) * m.translation.outputPricePerM;

  // Alignment (per-sentence, gpt-oss-120b, system prompt cached)
  const aCachedSysPrice = m.alignment.inputPricePerM * (1 - m.alignment.promptCachingDiscount);
  const aPerSentInput =
    (m.alignment.systemPromptTokens / 1e6) * aCachedSysPrice +
    (m.alignment.userTokensPerSentence / 1e6) * m.alignment.inputPricePerM;
  const aPerSentOutput = (m.alignment.outputTokensPerSentence / 1e6) * m.alignment.outputPricePerM;
  const aTotal = m.sentencesPerPage * (aPerSentInput + aPerSentOutput);

  // Idiom detection (per-sentence, gpt-oss-120b, system prompt cached)
  const dCachedSysPrice = m.idiomDetection.inputPricePerM * (1 - m.idiomDetection.promptCachingDiscount);
  const dPerSentInput =
    (m.idiomDetection.systemPromptTokens / 1e6) * dCachedSysPrice +
    (m.idiomDetection.userTokensPerSentence / 1e6) * m.idiomDetection.inputPricePerM;
  const dPerSentOutput = (m.idiomDetection.outputTokensPerSentence / 1e6) * m.idiomDetection.outputPricePerM;
  const dTotal = m.sentencesPerPage * (dPerSentInput + dPerSentOutput);

  // Idiom verification (subset of sentences, gpt-oss-120b, system prompt cached)
  const vCachedSysPrice = m.idiomVerification.inputPricePerM * (1 - m.idiomVerification.promptCachingDiscount);
  const vPerSentInput =
    (m.idiomVerification.systemPromptTokens / 1e6) * vCachedSysPrice +
    (m.idiomVerification.userTokensPerSentence / 1e6) * m.idiomVerification.inputPricePerM;
  const vPerSentOutput = (m.idiomVerification.outputTokensPerSentence / 1e6) * m.idiomVerification.outputPricePerM;
  const vCalls = m.sentencesPerPage * m.idiomVerification.verificationRate;
  const vTotal = vCalls * (vPerSentInput + vPerSentOutput);

  return {
    translation: tInput + tOutput,
    alignment: aTotal,
    idiomDetection: dTotal,
    idiomVerification: vTotal,
    total: tInput + tOutput + aTotal + dTotal + vTotal,
  };
}

// ── Tier & scaling config ──────────────────────────────────────────────

type Tier = {
  name: string;
  pricePerMonth: number;
  monthlyPageLimit: number;
  utilizationRate: number;   // avg fraction of limit actually used
  readingMinPerPage: number;
};

const CONFIG = {
  tiers: [
    {
      name: 'Free',
      pricePerMonth: 0,
      monthlyPageLimit: 25,      // ~1.7 hours reading — enough for a few chapters
      utilizationRate: 0.60,     // free users are less engaged on average
      readingMinPerPage: 4,
    },
    {
      name: 'Basic',
      pricePerMonth: 5,
      monthlyPageLimit: 100,     // ~6.7 hours reading — casual daily reader
      utilizationRate: 0.70,
      readingMinPerPage: 4,
    },
    {
      name: 'Pro',
      pricePerMonth: 14,
      monthlyPageLimit: 400,     // ~27 hours reading — dedicated learner, ~1 hr/day
      utilizationRate: 0.70,
      readingMinPerPage: 4,
    },
  ] as Tier[],

  // User scenarios to model
  scenarios: [
    { name: 'Launch',       users: [50,   5,   2]   },
    { name: 'Growing',      users: [200,  30,  10]  },
    { name: 'Established',  users: [500,  100, 30]  },
    { name: 'Scale',        users: [2000, 300, 100] },
  ],

  // What % of pages read need new translation (rest already cached from other users)
  pctNewPages: 0.7,
};

// ── Calculations ───────────────────────────────────────────────────────

function calculate(c: typeof CONFIG) {
  const cpp = costPerPage(COST_MODEL);

  return c.scenarios.map(scenario => {
    const tierResults = c.tiers.map((tier, i) => {
      const users = scenario.users[i];
      const avgNewPagesPerUser = tier.monthlyPageLimit * tier.utilizationRate * c.pctNewPages;
      const totalNewPages = Math.round(users * avgNewPagesPerUser);
      const groqCost = totalNewPages * cpp.total;
      const revenue = users * tier.pricePerMonth;

      return {
        tierName: tier.name,
        price: tier.pricePerMonth,
        users,
        monthlyLimit: tier.monthlyPageLimit,
        avgNewPagesPerUser: Math.round(avgNewPagesPerUser),
        totalNewPages,
        groqCost,
        revenue,
        costPerUser: avgNewPagesPerUser * cpp.total,
        marginPerUser: tier.pricePerMonth - avgNewPagesPerUser * cpp.total,
      };
    });

    const totalUsers = scenario.users.reduce((a, b) => a + b, 0);
    const totalNewPages = tierResults.reduce((a, t) => a + t.totalNewPages, 0);
    const totalGroqCost = tierResults.reduce((a, t) => a + t.groqCost, 0);
    const totalRevenue = tierResults.reduce((a, t) => a + t.revenue, 0);
    const redisCost = totalNewPages * COST_MODEL.infrastructure.redisCommandsPerPage * COST_MODEL.infrastructure.redisPricePerCommand;
    const infraCost = COST_MODEL.infrastructure.fixedMonthly + redisCost;
    const totalCost = totalGroqCost + infraCost;
    const profit = totalRevenue - totalCost;
    const margin = totalRevenue > 0 ? (profit / totalRevenue) * 100 : -Infinity;

    // Rate limit check — peak hour assumes all pages compressed into 1 hour
    const peakPagesPerMin = totalNewPages / (30 * 60);  // spread across a month of 1-hour peaks
    const gptOssCallsPerPage = COST_MODEL.sentencesPerPage * 2 + Math.round(COST_MODEL.sentencesPerPage * COST_MODEL.idiomVerification.verificationRate);
    const peakGptOssRpm = peakPagesPerMin * gptOssCallsPerPage;
    const rawTokPerPage =
      COST_MODEL.sentencesPerPage * (COST_MODEL.alignment.systemPromptTokens + COST_MODEL.alignment.userTokensPerSentence + COST_MODEL.alignment.outputTokensPerSentence) +
      COST_MODEL.sentencesPerPage * (COST_MODEL.idiomDetection.systemPromptTokens + COST_MODEL.idiomDetection.userTokensPerSentence + COST_MODEL.idiomDetection.outputTokensPerSentence) +
      Math.round(COST_MODEL.sentencesPerPage * COST_MODEL.idiomVerification.verificationRate) * (COST_MODEL.idiomVerification.systemPromptTokens + COST_MODEL.idiomVerification.userTokensPerSentence + COST_MODEL.idiomVerification.outputTokensPerSentence);
    const peakGptOssTpm = peakPagesPerMin * rawTokPerPage;

    return {
      name: scenario.name,
      tierResults,
      totalUsers,
      totalNewPages,
      totalGroqCost,
      infraCost,
      totalCost,
      totalRevenue,
      profit,
      margin,
      peakGptOssRpm,
      peakGptOssTpm,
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
  return p > 80 ? `${p.toFixed(0)}% !!` : p > 50 ? `${p.toFixed(0)}% !` : `${p.toFixed(0)}%`;
}

function print(c: typeof CONFIG) {
  const cpp = costPerPage(COST_MODEL);
  const results = calculate(c);

  console.log('\n' + '='.repeat(74));
  console.log('  Interlinear Reader — Pricing & Scaling Calculator');
  console.log('  Based on measured data: Koch - Het Diner (326 words, 17 sentences/page)');
  console.log('='.repeat(74));

  // Unit economics
  console.log('\n+- Unit Economics --------------------------------------------------------+');
  console.log(`|  Cost per page: ${usd(cpp.total)}`);
  console.log(`|    Translation:       ${usd(cpp.translation).padStart(7)}  (${((cpp.translation / cpp.total) * 100).toFixed(0)}%)`);
  console.log(`|    Alignment:         ${usd(cpp.alignment).padStart(7)}  (${((cpp.alignment / cpp.total) * 100).toFixed(0)}%)`);
  console.log(`|    Idiom detection:   ${usd(cpp.idiomDetection).padStart(7)}  (${((cpp.idiomDetection / cpp.total) * 100).toFixed(0)}%)`);
  console.log(`|    Idiom verification:${usd(cpp.idiomVerification).padStart(7)}  (${((cpp.idiomVerification / cpp.total) * 100).toFixed(0)}%)`);
  console.log(`|`);
  const gptOssCallsPerPage = COST_MODEL.sentencesPerPage * 2 + Math.round(COST_MODEL.sentencesPerPage * COST_MODEL.idiomVerification.verificationRate);
  console.log(`|  API calls per page: ${gptOssCallsPerPage + 1} (1 translate + ${COST_MODEL.sentencesPerPage} align + ${COST_MODEL.sentencesPerPage} detect + ${Math.round(COST_MODEL.sentencesPerPage * COST_MODEL.idiomVerification.verificationRate)} verify)`);
  console.log(`|  New page rate: ${(c.pctNewPages * 100).toFixed(0)}% (rest served from cache)`);
  console.log('+------------------------------------------------------------------------+');

  // Tier overview
  console.log('\n+- Tiers ----------------------------------------------------------------+');
  console.log(`|  ${'Tier'.padEnd(8)} ${'Price'.padEnd(8)} ${'Limit'.padEnd(12)} ${'Reading'.padEnd(10)} ${'Util'.padEnd(6)} ${'Avg cost'.padEnd(12)} ${'Margin'.padEnd(10)}`);
  console.log('|  ' + '-'.repeat(68));
  for (const tier of c.tiers) {
    const readingHrs = (tier.monthlyPageLimit * tier.readingMinPerPage / 60).toFixed(0);
    const avgNewPages = tier.monthlyPageLimit * tier.utilizationRate * c.pctNewPages;
    const costPerUser = avgNewPages * cpp.total;
    const marginPerUser = tier.pricePerMonth - costPerUser;
    const marginPct = tier.pricePerMonth > 0 ? ((marginPerUser / tier.pricePerMonth) * 100).toFixed(0) + '%' : '';
    console.log(`|  ${tier.name.padEnd(8)} ${usd(tier.pricePerMonth).padEnd(8)} ${(tier.monthlyPageLimit + ' pg/mo').padEnd(12)} ${('~' + readingHrs + ' hrs').padEnd(10)} ${((tier.utilizationRate * 100).toFixed(0) + '%').padEnd(6)} ${usd(costPerUser).padEnd(12)} ${tier.pricePerMonth > 0 ? usd(marginPerUser) + ' (' + marginPct + ')' : 'n/a (-' + usd(costPerUser) + ')'}`);
  }
  console.log('+------------------------------------------------------------------------+');

  // Scenarios
  const tierNames = c.tiers.map(t => t.name);
  console.log('\n+- Scenarios -------------------------------------------------------------+');
  console.log('|' + ''.padEnd(72) + '|');
  const header = `|  ${''.padEnd(14)} ${tierNames.map(n => n.padStart(7)).join(' ')}  | ${'Pages/mo'.padStart(9)} ${'Groq'.padStart(8)} ${'Revenue'.padStart(9)} ${'Profit'.padStart(9)} |`;
  console.log(header);
  console.log('|  ' + '-'.repeat(70) + '|');

  for (const r of results) {
    const userStrs = r.tierResults.map(t => String(t.users).padStart(7)).join(' ');
    console.log(
      `|  ${r.name.padEnd(14)} ${userStrs}  | ${fmt(r.totalNewPages).padStart(9)} ${usd(r.totalGroqCost).padStart(8)} ${usd(r.totalRevenue).padStart(9)} ${usd(r.profit).padStart(9)} |`
    );
  }

  console.log('|' + ''.padEnd(72) + '|');
  console.log('+------------------------------------------------------------------------+');

  // Detailed per-scenario
  for (const r of results) {
    console.log(`\n  +- ${r.name} (${fmt(r.totalUsers)} users) ${''.padEnd(48 - r.name.length - fmt(r.totalUsers).length)}+`);

    for (const t of r.tierResults) {
      if (t.users === 0) continue;
      console.log(`  |  ${t.tierName}: ${t.users} users x ~${t.avgNewPagesPerUser} new pg/mo = ${fmt(t.totalNewPages)} pg -> Groq: ${usd(t.groqCost)}, Rev: ${usd(t.revenue)}`);
    }

    console.log(`  |`);
    console.log(`  |  Total:   ${usd(r.totalCost)} (Groq: ${usd(r.totalGroqCost)})`);
    console.log(`  |  Revenue: ${usd(r.totalRevenue)}`);
    const profitLabel = r.profit >= 0 ? 'Profit' : 'Loss';
    console.log(`  |  ${profitLabel}:  ${usd(r.profit)} (${r.margin.toFixed(0)}% margin)`);
    console.log(`  |`);
    console.log(`  |  Rate limits (gpt-oss-120b, peak hour):`);
    console.log(`  |    RPM: ${fmt(r.peakGptOssRpm, 0)} / 1,000  ${pct(r.peakGptOssRpm, 1000)}`);
    console.log(`  |    TPM: ${fmt(r.peakGptOssTpm, 0)} / 250,000  ${pct(r.peakGptOssTpm, 250000)}`);
    console.log(`  +----------------------------------------------------------------------+`);
  }

  // Break-even analysis
  console.log('\n+- Break-even Analysis ---------------------------------------------------+');
  const freeTier = c.tiers[0];
  const freeCostPerUser = freeTier.monthlyPageLimit * freeTier.utilizationRate * c.pctNewPages * cpp.total;
  console.log(`|  Free user costs: ${usd(freeCostPerUser)}/mo each`);
  console.log(`|`);

  for (let t = 1; t < c.tiers.length; t++) {
    const tier = c.tiers[t];
    const avgNewPages = tier.monthlyPageLimit * tier.utilizationRate * c.pctNewPages;
    const marginPerUser = tier.pricePerMonth - avgNewPages * cpp.total;
    const freeUsersCovered = Math.floor(marginPerUser / freeCostPerUser);
    console.log(`|  ${tier.name} margin: ${usd(marginPerUser)}/mo -> covers ${freeUsersCovered} free users each`);
  }
  console.log(`|`);

  for (const freeCount of [50, 200, 500, 1000]) {
    const freeCost = freeCount * freeCostPerUser;
    const coverages = c.tiers.slice(1).map(tier => {
      const avgNewPages = tier.monthlyPageLimit * tier.utilizationRate * c.pctNewPages;
      const margin = tier.pricePerMonth - avgNewPages * cpp.total;
      return `${Math.ceil(freeCost / margin)} ${tier.name}`;
    });
    console.log(`|  ${String(freeCount).padStart(4)} free users -> need ${coverages.join(' OR ')} to break even`);
  }
  console.log('+------------------------------------------------------------------------+\n');
}

print(CONFIG);
