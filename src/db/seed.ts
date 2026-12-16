import { count } from "drizzle-orm";
import type { AppDb } from "./index";
import {
  userProfile,
  courses,
  courseSources,
  units,
  lexiconTerms,
} from "./schema";
import type {
  Stage1Data,
  Stage2Data,
  Stage3Data,
  PimsleurData,
} from "@/lib/types";

const UNIT_1_STAGE_1: Stage1Data = {
  conceptBrief: {
    headline: "Why Systems Don't Explode When One Server Fails",
    plainEnglish:
      "Instead of trusting one giant computer to do everything, modern cloud apps run identical copies across separate data centers. A smart traffic director checks which copies are healthy and sends users only to working servers, while critical writes are safely repeatable.",
    analogy:
      "Think of a restaurant kitchen with three identical prep stations and an expediter at the pass. If one stove breaks, the expediter routes tickets to the other two stations without diners ever noticing—and if a waiter accidentally calls out the same order twice, the kitchen recognizes the ticket number so they don't cook two meals.",
    whyItMatters:
      "In architecture reviews and incident postmortems, saying 'we have backups and retry logic' sounds junior. Naming fault tolerance, multi-AZ redundancy, health-checked load balancing, and idempotency signals production maturity immediately.",
    keyTakeaways: [
      "Redundancy eliminates single points of failure across independent failure domains.",
      "Automated failover reroutes traffic when liveness/readiness probes fail.",
      "Idempotency ensures retried network requests never cause duplicate side effects like double-charging.",
    ],
  },
  exercises: [
    {
      id: "u1-s1-q1",
      type: "mcq",
      prompt:
        "If an engineer says 'even if the client clicks Pay twice or the network times out and retries, we won't charge the customer twice,' which core property are they describing?",
      options: [
        "Idempotency",
        "Vertical scaling",
        "Cold-start mitigation",
        "Eventual compaction",
      ],
      correctIndex: 0,
      explanation:
        "Idempotency guarantees that applying the same operation multiple times produces the exact same state as applying it once—critical for safe retries in distributed systems.",
      termRef: "Idempotency",
    },
    {
      id: "u1-s1-q2",
      type: "mcq",
      prompt:
        "Why do production systems deploy identical stateless application nodes across multiple Availability Zones (AZs) instead of just running three copies on one physical host?",
      options: [
        "To eliminate correlated hardware, power, and network single points of failure",
        "Because single servers cannot run more than one container process",
        "To guarantee zero network latency between database writes",
        "To avoid needing any load balancer at the edge",
      ],
      correctIndex: 0,
      explanation:
        "Availability Zones are physically isolated failure domains with independent power, cooling, and networking—preventing a localized outage from taking down every replica simultaneously.",
      termRef: "Single Point of Failure (SPOF)",
    },
    {
      id: "u1-s1-q3",
      type: "true_false",
      statement:
        "High availability guarantees that zero individual server failures will ever occur inside your cloud environment.",
      isTrue: false,
      explanation:
        "High availability assumes individual nodes WILL fail; it keeps the overall service operational through redundancy, health checks, and automated failover.",
      termRef: "Fault Tolerance",
    },
    {
      id: "u1-s1-q4",
      type: "mcq",
      prompt:
        "When a downstream payment gateway starts timing out, what pattern stops your API from endlessly hammering it and burning out all your own server threads?",
      options: [
        "Circuit Breaker with exponential backoff",
        "DNS round-robin caching",
        "SQL outer join indexing",
        "TLS certificate pinning",
      ],
      correctIndex: 0,
      explanation:
        "A Circuit Breaker trips open after repeated failures to fail fast, protecting your thread pools and giving the degraded downstream dependency breathing room to recover.",
      termRef: "Circuit Breaker",
    },
  ],
};

const UNIT_1_STAGE_2: Stage2Data = {
  registerPrimer: {
    intro:
      "Upgrade casual descriptions into crisp architectural vocabulary. Focus on replacing vague nouns ('stuff', 'backups', 'breaks') with exact operational mechanisms.",
    keyUpgrades: [
      {
        layman: "We keep extra servers running in case one dies.",
        pro: "We maintain multi-AZ redundancy to eliminate single points of failure.",
        why: "Specifies the isolation boundary (multi-AZ) and the risk mitigated (SPOF).",
      },
      {
        layman: "If a request fails and retries, it won't mess things up twice.",
        pro: "All mutating endpoints enforce idempotency keys to guarantee safe retries.",
        why: "'Idempotency keys' names the concrete mechanism rather than waving at safety.",
      },
      {
        layman: "We stop calling a broken service so it doesn't drag us down too.",
        pro: "We wrap downstream dependencies in a circuit breaker to prevent cascading failures.",
        why: "Connects the pattern (circuit breaker) directly to the failure mode (cascading failures).",
      },
    ],
  },
  exercises: [
    {
      id: "u1-s2-m1",
      type: "term_match",
      prompt: "Match each everyday explanation to its precise systems engineering term.",
      pairs: [
        {
          layman: "Safe to retry without causing duplicate side effects",
          technical: "Idempotency",
        },
        {
          layman: "One component whose outage brings down the entire system",
          technical: "Single Point of Failure (SPOF)",
        },
        {
          layman: "Automatically shifting traffic away from a failed node",
          technical: "Automated Failover",
        },
        {
          layman: "Failing fast when a dependency is unhealthy to stop domino outages",
          technical: "Circuit Breaker",
        },
      ],
    },
    {
      id: "u1-s2-f1",
      type: "fill_precision",
      sentenceWithBlank:
        "Because mobile networks drop packets frequently, our checkout API requires a client-generated ______ key so retried POST requests never double-bill a customer.",
      laymanHint: "safe to run more than once with the same result",
      options: ["idempotency", "sharding", "polymorphic", "serialization"],
      correctOption: "idempotency",
      explanation:
        "An idempotency key lets the server deduplicate retried write operations deterministically.",
      termRef: "Idempotency",
    },
    {
      id: "u1-s2-l1",
      type: "layman_to_pro",
      context:
        "You are in an Architecture Review explaining why the new billing service won't go down during an AWS zone outage or double-charge customers during network glitches.",
      laymanPrompt:
        "Even if one server center crashes, our other copies take over right away, and if a payment request retries, it won't charge the user twice.",
      targetTerms: [
        "multi-AZ redundancy",
        "automated failover",
        "idempotency",
        "single point of failure",
      ],
      sampleProAnswer:
        "We eliminated single points of failure through multi-AZ redundancy with automated failover, and every billing mutation enforces idempotency keys so network retries never result in duplicate charges.",
      spokenRecommended: true,
    },
    {
      id: "u1-s2-l2",
      type: "layman_to_pro",
      context:
        "A VP asks how your team prevents a slow third-party fraud API from taking down the entire checkout experience.",
      laymanPrompt:
        "If the fraud vendor starts hanging, we cut off calls to them for a bit and degrade smoothly instead of letting our whole site crash.",
      targetTerms: ["circuit breaker", "cascading failure", "graceful degradation"],
      sampleProAnswer:
        "We isolate the third-party fraud API behind a circuit breaker so latency spikes trip fast and trigger graceful degradation, preventing cascading failures across checkout.",
      spokenRecommended: true,
    },
  ],
};

const UNIT_1_STAGE_3: Stage3Data = {
  scenario: {
    title: "Architecture Review: Defending Payment Resilience",
    setting: "Weekly Principal Architecture Review Board",
    yourRole: "Staff Systems Architect",
    aiPartnerRole: "Principal Architect (Reviewer)",
    objective:
      "Convince the Principal Architect that your payment ingestion tier can survive an Availability Zone outage, handle client network retries safely, and resist slow downstream vendors without cascading outages.",
    targetTerms: [
      "multi-AZ redundancy",
      "automated failover",
      "idempotency",
      "circuit breaker",
      "cascading failure",
    ],
    openingLine:
      "Walk me through your payment service resilience model. Last quarter, a single regional hiccup caused duplicate charges and stalled our entire checkout pool—what specifically changes in your new design?",
    followUpTopics: [
      "Probe how duplicate retries from mobile clients are prevented at the API and database boundary.",
      "Challenge what happens if the downstream card processor starts responding in 12 seconds instead of failing immediately.",
      "Ask how they verify failover actually works before an incident hits.",
    ],
    proModelResponse:
      "First, we eliminated single points of failure by deploying stateless ingestion nodes with multi-AZ redundancy behind health-checked load balancers for automated failover. Second, every write requires a client-supplied idempotency key persisted atomically with the ledger transaction, neutralizing duplicate charges on retry. Finally, we wrapped the card processor in a circuit breaker with strict timeouts and graceful degradation so tail-latency spikes cannot trigger cascading failures across our worker pool.",
  },
};

const UNIT_1_PIMSLEUR: PimsleurData = {
  intro:
    "Hands-free Pimsleur Fluency Session: Listen to the prompt, pause and speak your professional answer out loud before the countdown finishes, then shadow the expert model phrasing.",
  drills: [
    {
      id: "u1-p1",
      order: 1,
      conceptTag: "Single Point of Failure & Redundancy",
      narratorPrompt:
        "A director asks why we are running the API in three separate Availability Zones. Explain this cleanly without saying 'extra backups.'",
      laymanCue: "Avoid: 'We keep extra servers running in case one dies.'",
      pauseSeconds: 7,
      modelProResponse:
        "We deploy with multi-AZ redundancy to eliminate single points of failure and ensure automated failover if an availability zone degrades.",
      breakdownNote:
        "Notice how 'multi-AZ redundancy' + 'eliminate single points of failure' immediately signals cloud architecture fluency.",
      targetTerms: ["multi-AZ redundancy", "single point of failure", "automated failover"],
    },
    {
      id: "u1-p2",
      order: 2,
      conceptTag: "Idempotent Writes",
      narratorPrompt:
        "Now explain to a product manager why mobile clients can safely retry failed checkout requests without double-charging users.",
      laymanCue: "Avoid: 'If it sends twice, we ignore the second one.'",
      pauseSeconds: 7,
      modelProResponse:
        "Our payment endpoints enforce idempotency keys, guaranteeing that retried write operations are safely deduplicated without duplicate side effects.",
      breakdownNote:
        "Pairing 'enforce idempotency keys' with 'without duplicate side effects' is crisp and unambiguous.",
      targetTerms: ["idempotency", "deduplicated"],
    },
    {
      id: "u1-p3",
      order: 3,
      conceptTag: "Circuit Breakers & Cascading Failures",
      narratorPrompt:
        "An executive asks what happens when a third-party vendor slows to a crawl. Answer in one crisp sentence.",
      laymanCue: "Avoid: 'We stop calling them so our app doesn't freeze.'",
      pauseSeconds: 7,
      modelProResponse:
        "We isolate external dependencies behind circuit breakers with strict timeouts so vendor degradation triggers graceful degradation instead of cascading failures.",
      breakdownNote:
        "'Isolate behind circuit breakers' + 'cascading failures' frames the architectural boundary like a Staff Engineer.",
      targetTerms: ["circuit breaker", "graceful degradation", "cascading failure"],
    },
    {
      id: "u1-p4",
      order: 4,
      conceptTag: "Graduated Recall Synthesis",
      narratorPrompt:
        "Combine all three concepts into a 15-second architecture summary for an incident review: redundancy, retry safety, and vendor isolation.",
      laymanCue: "Synthesize: multi-AZ redundancy, idempotency, and circuit breakers.",
      pauseSeconds: 10,
      modelProResponse:
        "Our tier achieves fault tolerance through multi-AZ redundancy with automated failover, enforces idempotency keys across all mutating endpoints, and wraps third-party calls in circuit breakers to prevent cascading failures.",
      breakdownNote:
        "That single sentence hits five senior-level systems concepts cleanly with zero filler.",
      targetTerms: [
        "fault tolerance",
        "multi-AZ redundancy",
        "idempotency",
        "circuit breaker",
        "cascading failure",
      ],
    },
  ],
};

const UNIT_2_STAGE_1: Stage1Data = {
  conceptBrief: {
    headline: "Why Fast Apps Don't Ask the Database Everything Every Time",
    plainEnglish:
      "Databases are built for safe, permanent storage, which makes reading from disk relatively slow under heavy traffic. Caching keeps hot answers in ultra-fast memory right next to your app, while asynchronous queues let heavy work happen in the background so users get an instant response.",
    analogy:
      "A librarian keeps the 20 most-requested books on a cart behind the front desk (cache) instead of walking down to the basement archive (database) every minute. And if someone asks to digitize a 500-page manuscript, the librarian hands them a claim ticket and places it in the scanning inbox (message queue) so the line keeps moving.",
    whyItMatters:
      "Knowing when to cite cache-aside, TTL invalidation, p99 tail latency, and backpressure separates engineers who guess at speed from architects who design predictable performance at scale.",
    keyTakeaways: [
      "p99 latency measures the slowest 1% of user requests—far more revealing than averages.",
      "Cache invalidation and TTL tuning prevent stale reads without causing thundering herds.",
      "Asynchronous queues decouple bursty traffic from downstream workers and manage backpressure.",
    ],
  },
  exercises: [
    {
      id: "u2-s1-q1",
      type: "mcq",
      prompt:
        "Why do senior engineers track p99 latency instead of just average (mean) response time?",
      options: [
        "Averages hide severe tail-latency spikes experienced by your heaviest or unluckiest users",
        "p99 latency is always lower and looks better on executive dashboards",
        "Mean latency cannot be measured on HTTP APIs",
        "p99 measures CPU utilization rather than response time",
      ],
      correctIndex: 0,
      explanation:
        "A small percentage of slow requests (tail latency) can ruin checkout flows or trigger cascading retries even when the mean looks healthy.",
      termRef: "Tail Latency (p99)",
    },
    {
      id: "u2-s1-q2",
      type: "mcq",
      prompt:
        "When a popular cache key expires and 5,000 concurrent requests slam the primary database simultaneously to recompute it, what is that failure pattern called?",
      options: [
        "Cache Stampede (Thundering Herd)",
        "Split-Brain Consensus",
        "Cold-Path Serialization",
        "Schema Drift",
      ],
      correctIndex: 0,
      explanation:
        "A cache stampede (or thundering herd) overwhelms the origin store when many clients miss the same expired key at once.",
      termRef: "Cache Stampede",
    },
    {
      id: "u2-s1-q3",
      type: "true_false",
      statement:
        "Moving PDF report generation onto an asynchronous message queue reduces user-facing API latency by decoupling ingestion from heavy background processing.",
      isTrue: true,
      explanation:
        "Queues absorb traffic spikes and let the API return immediately (e.g., HTTP 202 Accepted) while workers process jobs at a sustainable throughput.",
      termRef: "Asynchronous Decoupling",
    },
  ],
};

const UNIT_2_STAGE_2: Stage2Data = {
  registerPrimer: {
    intro:
      "Move from 'making it faster' to articulating exact latency percentiles, caching strategies, and queue backpressure mechanics.",
    keyUpgrades: [
      {
        layman: "Sometimes the site gets really slow for a few users even though averages look fine.",
        pro: "We're seeing p99 tail-latency degradation masked by healthy median response times.",
        why: "Pinpoints the statistical distribution issue rather than sounding anecdotal.",
      },
      {
        layman: "When the cache resets, everyone hits the database at once and slows it down.",
        pro: "Synchronized TTL expirations are triggering a cache stampede against our primary read store.",
        why: "Identifies both the root cause (synchronized TTLs) and the phenomenon (cache stampede).",
      },
    ],
  },
  exercises: [
    {
      id: "u2-s2-m1",
      type: "term_match",
      prompt: "Match the casual performance description to the precise technical term.",
      pairs: [
        {
          layman: "The slowest 1% of requests dragging down UX",
          technical: "Tail Latency (p99)",
        },
        {
          layman: "Thousands of requests slamming the DB when one cached item expires",
          technical: "Cache Stampede",
        },
        {
          layman: "Signaling upstream producers to slow down when workers are overloaded",
          technical: "Backpressure",
        },
        {
          layman: "Separating fast user intake from slow background jobs via a queue",
          technical: "Asynchronous Decoupling",
        },
      ],
    },
    {
      id: "u2-s2-l1",
      type: "layman_to_pro",
      context:
        "You are updating leadership on why you added Redis jitter and a message queue ahead of Black Friday.",
      laymanPrompt:
        "We staggered when cached items expire so everyone doesn't hit the database together, and moved slow email tasks to a background queue so checkout stays snappy.",
      targetTerms: [
        "TTL jitter",
        "cache stampede",
        "asynchronous decoupling",
        "p99 latency",
      ],
      sampleProAnswer:
        "We introduced TTL jitter to prevent cache stampedes on hot keys and applied asynchronous decoupling for post-checkout notifications, stabilizing p99 latency under peak traffic.",
      spokenRecommended: true,
    },
  ],
};

export async function seedInitialData(db: AppDb): Promise<void> {
  const [{ value: profileCount }] = await db.select({ value: count() }).from(userProfile);
  const today = new Date().toISOString().slice(0, 10);

  if (profileCount === 0) {
    await db.insert(userProfile).values({
      displayName: "Learner",
      xp: 120,
      dailyXp: 20,
      dailyXpGoal: 50,
      streakDays: 3,
      lastActiveDate: today,
      hearts: 5,
      maxHearts: 5,
      heartsEnabled: true,
      ttsVoice: "alloy",
      preferredModel: "gpt-4o-mini",
    });
  }

  const [{ value: courseCount }] = await db.select({ value: count() }).from(courses);
  if (courseCount > 0) {
    return;
  }

  const [course] = await db
    .insert(courses)
    .values({
      title: "Distributed Systems & Cloud Architecture Fluency",
      description:
        "Master the exact architectural vocabulary needed to lead design reviews, defend scalability trade-offs, and explain resilience clearly to both Principal Engineers and executives.",
      domain: "Systems Architecture",
      targetPersona: "Staff Software / Systems Architect",
      targetAudience: "Principal Engineers & Architecture Review Board",
      accentToken: "emerald",
      isSample: true,
    })
    .returning();

  const sampleRawText = `Distributed Systems Production Handbook (Sample Source)
1. Resilience & Failure Domains: High-availability services eliminate single points of failure (SPOFs) via multi-AZ redundancy and automated failover triggered by health checks. Mutating endpoints require client-generated idempotency keys to ensure safe retries without duplicate side effects. External dependencies are wrapped in circuit breakers with timeouts and graceful degradation to prevent cascading failures.
2. Performance, Caching & Queues: Teams monitor p99 tail latency rather than relying on averages. Cache-aside patterns with TTL jitter prevent cache stampedes (thundering herds) against primary databases. Message queues enable asynchronous decoupling and enforce backpressure during burst workloads.
3. Data Consistency & Replication: Distributed databases balance strong consistency against eventual consistency under network partitions (CAP theorem). Read replicas offload read throughput while introducing replication lag that APIs must tolerate via read-your-writes strategies.
4. Observability & Incident Command: Production observability rests on structured logs, metrics, and distributed tracing across service boundaries. Teams manage reliability via Service Level Indicators (SLIs), Service Level Objectives (SLOs), and error budgets.`;

  await db.insert(courseSources).values({
    courseId: course.id,
    sourceType: "text",
    title: "Distributed Systems Production Handbook (Starter Guide)",
    origin: "Pre-loaded Sample Curriculum",
    rawText: sampleRawText,
    chunks: [
      {
        index: 0,
        sourceTitle: "Distributed Systems Production Handbook",
        text: sampleRawText,
      },
    ],
    wordCount: sampleRawText.split(/\s+/).length,
  });

  const insertedUnits = await db
    .insert(units)
    .values([
      {
        courseId: course.id,
        orderIndex: 1,
        title: "Resilience, Failover & Safe Retries",
        summary:
          "Explain fault tolerance, multi-AZ redundancy, idempotency keys, and circuit breakers with architectural precision.",
        laymanHook:
          "How apps stay online when servers crash and avoid double-charging on retries.",
        technicalGoal:
          "Articulate failure domains, idempotent write boundaries, and cascading-failure isolation in an architecture review.",
        sourceExcerpt:
          "High-availability services eliminate single points of failure (SPOFs) via multi-AZ redundancy and automated failover. Mutating endpoints enforce idempotency keys, and external dependencies are isolated behind circuit breakers to prevent cascading failures.",
        isUnlocked: true,
        stage1Completed: false,
        stage2Completed: false,
        stage3Completed: false,
        checkpointPassed: false,
        masteryScore: 0,
        stage1Data: UNIT_1_STAGE_1,
        stage2Data: UNIT_1_STAGE_2,
        stage3Data: UNIT_1_STAGE_3,
        pimsleurData: UNIT_1_PIMSLEUR,
      },
      {
        courseId: course.id,
        orderIndex: 2,
        title: "Tail Latency, Caching & Backpressure",
        summary:
          "Move beyond 'making it fast' to discussing p99 latency, cache stampedes, TTL jitter, and asynchronous decoupling.",
        laymanHook:
          "Why fast apps keep hot answers in memory and push heavy tasks to background workers.",
        technicalGoal:
          "Diagnose tail-latency bottlenecks and justify caching/queueing topologies to stakeholders.",
        sourceExcerpt:
          "Teams monitor p99 tail latency rather than relying on averages. Cache-aside patterns with TTL jitter prevent cache stampedes against primary databases. Message queues enable asynchronous decoupling and enforce backpressure.",
        isUnlocked: true,
        stage1Completed: false,
        stage2Completed: false,
        stage3Completed: false,
        checkpointPassed: false,
        masteryScore: 0,
        stage1Data: UNIT_2_STAGE_1,
        stage2Data: UNIT_2_STAGE_2,
        stage3Data: null,
        pimsleurData: null,
      },
      {
        courseId: course.id,
        orderIndex: 3,
        title: "Consistency Models & Replication Trade-offs",
        summary:
          "Discuss CAP trade-offs, eventual vs. strong consistency, replication lag, and read-your-writes guarantees fluently.",
        laymanHook:
          "Why two database copies can briefly disagree—and when that's totally fine vs. dangerous.",
        technicalGoal:
          "Defend consistency guarantees and read-replica routing decisions during database reviews.",
        sourceExcerpt:
          "Distributed databases balance strong consistency against eventual consistency under network partitions. Read replicas offload read throughput while introducing replication lag that APIs mitigate via read-your-writes routing.",
        isUnlocked: false,
        stage1Completed: false,
        stage2Completed: false,
        stage3Completed: false,
        checkpointPassed: false,
        masteryScore: 0,
      },
      {
        courseId: course.id,
        orderIndex: 4,
        title: "Observability, SLOs & Error Budgets",
        summary:
          "Frame production health using SLIs, SLOs, error budgets, and distributed tracing instead of vague 'uptime' talk.",
        laymanHook:
          "How engineering leaders decide when to ship new features vs. pause and fix reliability.",
        technicalGoal:
          "Lead executive reliability reviews grounded in SLO burn rates and error-budget policy.",
        sourceExcerpt:
          "Production observability rests on structured logs, metrics, and distributed tracing across service boundaries. Teams govern release velocity via SLIs, SLOs, and error budgets.",
        isUnlocked: false,
        stage1Completed: false,
        stage2Completed: false,
        stage3Completed: false,
        checkpointPassed: false,
        masteryScore: 0,
      },
    ])
    .returning();

  const u1 = insertedUnits[0];
  const u2 = insertedUnits[1];
  const u3 = insertedUnits[2];
  const u4 = insertedUnits[3];

  const now = new Date();
  await db.insert(lexiconTerms).values([
    {
      courseId: course.id,
      unitId: u1.id,
      term: "Idempotency",
      phoneticHint: "eye-dem-POH-ten-see",
      laymanEquivalent: "Safe to run twice without causing duplicate effects",
      technicalDefinition:
        "A property of an operation whereby executing it multiple times with the same parameters yields the same system state as executing it once.",
      proUsageExample:
        "Every mutating billing endpoint enforces client-supplied idempotency keys so network retries never result in duplicate charges.",
      masteryLevel: 35,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u1.id,
      term: "Single Point of Failure (SPOF)",
      phoneticHint: "spoff",
      laymanEquivalent: "One weak link that crashes the whole app if it breaks",
      technicalDefinition:
        "Any non-redundant component whose failure halts operation of the entire system.",
      proUsageExample:
        "Migrating to multi-AZ active-active deployment eliminated our load tier as a single point of failure.",
      masteryLevel: 40,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u1.id,
      term: "Circuit Breaker",
      phoneticHint: "SER-kit BRAY-ker",
      laymanEquivalent: "Automatically cutting off a broken service so it doesn't drag us down",
      technicalDefinition:
        "A stability pattern that detects repeated failures to a dependency and temporarily short-circuits requests to prevent resource exhaustion and cascading outages.",
      proUsageExample:
        "Wrapping the third-party fraud vendor in a circuit breaker prevented its latency spike from causing a cascading failure in checkout.",
      masteryLevel: 25,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u1.id,
      term: "Graceful Degradation",
      phoneticHint: "GRAYSS-ful deg-ruh-DAY-shun",
      laymanEquivalent: "Keeping core features working with a simpler fallback when something breaks",
      technicalDefinition:
        "The ability of a system to preserve essential functionality at reduced capability rather than failing catastrophically during partial outages.",
      proUsageExample:
        "When the recommendation engine times out, our storefront falls back to cached trending items for graceful degradation.",
      masteryLevel: 20,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u2.id,
      term: "Tail Latency (p99)",
      phoneticHint: "pee-ninety-nine",
      laymanEquivalent: "How slow the slowest 1% of requests feel to users",
      technicalDefinition:
        "The 99th-percentile response time threshold below which 99% of requests complete, exposing worst-case user experience hidden by averages.",
      proUsageExample:
        "Although median latency stayed at 40ms, garbage-collection pauses drove p99 tail latency past 1.8 seconds.",
      masteryLevel: 30,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u2.id,
      term: "Cache Stampede",
      phoneticHint: "kash stam-PEED",
      laymanEquivalent: "Everyone hitting the database at once the second a cached answer expires",
      technicalDefinition:
        "A thundering-herd overload triggered when a hot cache entry expires and many concurrent requests recompute it simultaneously against the origin store.",
      proUsageExample:
        "Adding randomized TTL jitter and single-flight request coalescing eliminated cache stampedes during flash sales.",
      masteryLevel: 15,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u2.id,
      term: "Backpressure",
      phoneticHint: "BAK-presh-er",
      laymanEquivalent: "Telling senders to slow down when workers can't keep up",
      technicalDefinition:
        "A flow-control mechanism where a saturated downstream consumer signals upstream producers to throttle intake rather than exhausting memory or crashing.",
      proUsageExample:
        "Bounded queues apply backpressure at the ingestion gateway so traffic bursts never trigger out-of-memory kills.",
      masteryLevel: 10,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u3.id,
      term: "Eventual Consistency",
      phoneticHint: "ih-VEN-choo-ul kon-SIS-ten-see",
      laymanEquivalent: "Copies might briefly disagree, but they'll all catch up shortly",
      technicalDefinition:
        "A consistency guarantee that if no new updates are made to a given item, all replicas will converge to the same value over time.",
      proUsageExample:
        "Because profile bio updates tolerate brief replication lag, we chose eventual consistency to maximize write availability.",
      masteryLevel: 0,
      nextReviewAt: now,
    },
    {
      courseId: course.id,
      unitId: u4.id,
      term: "Error Budget",
      phoneticHint: "ER-er BUH-jit",
      laymanEquivalent: "How much downtime we can afford before pausing feature launches",
      technicalDefinition:
        "The allowable unreliability threshold (100% minus the SLO target) used to balance product release velocity against reliability investment.",
      proUsageExample:
        "After burning 85% of our monthly error budget, we froze non-critical releases to prioritize failover hardening.",
      masteryLevel: 0,
      nextReviewAt: now,
    },
  ]);
}
