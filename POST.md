Linea: from my Dutch commute to an open-source repo

Every morning on the train to work, I'd pull out a Dutch book and try to read it. I'm not a complete beginner, but the gaps were everywhere: an unknown word every other sentence, an idiom that made no sense, a whole sentence where I only got the general shape. The grinding part was never the reading; it was the hop out of the book to a dictionary app and back again.

I found myself the target user of the thing I would end up building.

Readlang and LingQ do exactly what I wanted on paper: click a word, get the meaning. But their scaffolding is too abrupt: one click, the whole translation appears. The answer arrives before the question. I never got to think, and thinking is the entire game, apparently.

The psycholinguistics literature kept confirming what my commute told me: you remember what you produce better than what you consume ("the generation effect"). So I settled on my brilliant, academically-adjacent core method: partially reveal the answer. Tap an unknown word and you get a three-stage chain card: first a cloze of the sentence plus a definition, all in the target language; then a fill-in-the-blank; and only last, one L1 word — the only English in the card, shown like a bail clause. You work for the answer. If you know the word, you never see the translation.

I built it the honest way: happy path first, hope for the rest. Next.js webapp, Groq LLMs for sentence splitting, translation, idiom detection and definitions, Supabase, Vercel, Upstash Redis, Posthog, Sentry, the whole shebang. Multiple agent terminals open, all simultaneusly working on their own worktree. And because I was feeling bold, I built the entire scaffolding of a SaaS I was not financially prepared to run: pricing tiers, free limits, subscriptions. I was one polished landing page away from making zero euros.

The beta consisted of friends and the occasional Reddit user. Final attendance: 70. Some read a few pages in it. Most just closed the tab, which is its own kind of data. What I learned; building is more than vibecoding: auth, abuse, rate limits, cache invalidation, latency on every click, retention, all contirbuiting to the UX. A reader who had one bad session never returned. The product misson was good enough to attract some attention but not good enough to love. It never crawled out of the closed beta.

AAt some point during the developemnt of this project, I found myself opting more and more for open-source and self-hosted software for building. It even helped me make the switch from 100 eur pm Claude Code to OpenCode hosted locally. So I made the project local-first and open-sourced it: data stays local (with the exception of the translations), the app works without a platform. A repo isn't a product, which is nice, because it means I never have to sell it.

Just build the thing. The product may die, but the knowledge compunds forever.