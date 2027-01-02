# BavariaLearn.de • Free beta and paid launch review
1 January 2027 · Germany · Website and source review for the operator and developer

**Decision.** Keep payments off. The lowest-risk interim version is an independent, static library of original practice material with locally hosted assets, no tracking, no account requirement and no API calls. Keep access to existing account support, exports and erasure. Pause the public Gemini features until the audience and service contract align. This is a risk recommendation, not a finding that a regulator has ordered closure.

## Evidence and limits

I retrieved the live [home](https://bavarialearn.de/), [Impressum](https://bavarialearn.de/impressum), [privacy notice](https://bavarialearn.de/datenschutz), [terms](https://bavarialearn.de/nutzungsbedingungen), [about page](https://bavarialearn.de/ueber-uns) and [published web bundle](https://bavarialearn.de/assets/index-BYuJHZri.js). All five pages returned HTML and the bundle was available. I compared those with [Exam_generation at 37fb2318](https://github.com/PraveenGudi-am/Exam_generation/tree/37fb2318a4dd7df5dfd98f06a458ce903f64010f), dated 30 December 2026. Line numbers below refer to that snapshot.

**Live** means public text, HTML or code delivered to a browser. **Source** means the repository, which does not establish the running server revision. **Verify** means deployment, contract, legal classification or actual behaviour needs separate evidence. I did not log in, send a paper, execute a payment, inspect customer records, test native apps, trace actual third-party traffic, or access provider consoles. Code that can transmit data is not evidence that a specific child's information has been sent. This is a focused compliance review, not a penetration test, legal opinion or certification.

## A. Act now, even while free

### 1. Pause the public Gemini path • Live + source • Provider terms

The home and About pages expressly address pupils. Terms §3 and components/AccountModal.tsx:603 permit accounts from 16 and supervised younger guests. The privacy notice names Gemini. [server.ts:105–117](https://github.com/PraveenGudi-am/Exam_generation/blob/37fb2318a4dd7df5dfd98f06a458ce903f64010f/server.ts#L105-L117) initializes the API-key client. Lines 381–508 and 668 show text, optional file and paper flows.

[Google's Gemini API terms](https://ai.google.dev/gemini-api/terms), age and regional restrictions, cover apps directed at or likely to be used by under-18s and require Paid Services for EEA-facing API clients. These are independent conditions. A paid API account, parental consent or a teacher disclaimer alone does not cure the audience issue. No API billing status or bespoke agreement was established.

**Change.** Disable generation, answer keys and correction server-side and remove their public calls until covered. Obtain written confirmation for the actual product and age group, or use a service contract permitting this audience. A genuinely adult-operated, separate tool may be possible after review. An age checkbox on this same pupil-facing site is weak evidence. Leave original non-AI materials online.

**Acceptance.** Keep a dated contract, approved audience, billing/project evidence, data-processing terms and retention record. Confirm all three flows, including older installed web versions, make no unapproved calls.

### 2. Stop sending marks and school context to analytics • Live + source

[App.tsx:944–950](https://github.com/PraveenGudi-am/Exam_generation/blob/37fb2318a4dd7df5dfd98f06a458ce903f64010f/App.tsx#L944-L950) builds progress_entry_added with actual grade, subject, school type and class. Lines 798–810 include attachment and sign-in flags on generation. services/analytics.ts:5–16 gates events on consent. The production bundle includes these payloads. The banner describes anonymous statistics and the privacy notice gives examples like page views. A school grade linked to an analytics identifier is not safely described as anonymous. A grade is not automatically GDPR Article 9 data.

**Change.** Remove grade and learning fields at the call sites. Prefer disabling GA4 on all learning, authentication and progress views. Adopt a strict event allowlist covering URL parameters too. Check past event definitions and retention in GA4. If data was collected, document scope, lawful basis and deletion action. Review incident duties under GDPR Arts 33–34 if there was an actual personal data breach. This review does not establish one.

**Acceptance.** With synthetic records, record requests before choice, after refusal, after analytics opt-in, after withdrawal and after reload. No grades, school profiles, auth-link parameters, text or filenames should reach analytics in any state.

### 3. Remove advertising from the learning experience • Live + source

The AdSense meta tag is not proof of ad delivery. The code intentionally gates scripts and excludes several routes. But App.tsx:673–682 allows the home generator as a publisher screen. index.html:35–67 and config/legalConfig.ts:146–180 grant ad personalization with the ads choice. The home route remains eligible even for primary-school work. The initial HTML and config/legalConfig.ts:59–101 can infer analytics from a legacy ads choice. A stored version is not a validity check.

**Change.** Switch off ad scripts and personalization across the beta, including initial HTML. Clear or invalidate incompatible choices, default every optional purpose to false, and require a new choice after material changes. A parent using a shared device cannot establish every subsequent user's age. If advertising returns, isolate adult pages, confirm applicable consent and [Google CMP requirements](https://support.google.com/adsense/answer/13554020?hl=en), and verify route changes and withdrawal after scripts have loaded. The custom banner alone does not establish CMP certification. config/monetizationConfig.ts currently has an empty affiliate list. No ad earnings were verified.

### 4. Separate the device from the account • Live + source

[App.tsx:320–340](https://github.com/PraveenGudi-am/Exam_generation/blob/37fb2318a4dd7df5dfd98f06a458ce903f64010f/App.tsx#L320-L340) imports up to ten local papers and ten progress records when a verified account initializes. A family tablet or school computer may contain someone else's work. Normal sign-out clearing helps but cannot identify who created a guest record. The notice describes local guest storage and optional sync without clearly describing this transition.

**Change.** Default to no import. Offer an explicit, item-by-item import after sign-in, identify the destination and offer discard. Keep guest and per-user history separate. Avoid persisting signed-in records in shared guest keys. Make saving optional and offer a visible clear-device action. Review local history, progress, preferences and offline caches under [TDDDG §25](https://www.gesetze-im-internet.de/ttdsg/__25.html). Storage strictly necessary for an expressly requested service can be exempt. Automatic long-term history deserves separate justification.

**Acceptance.** Guest A creates a synthetic worksheet, B signs in on the same browser, then C switches accounts. No earlier work appears or uploads without a deliberate choice. Repeat after reload, offline use and session expiry.

### 5. Minimize correction material • Live + source

components/InputForm.tsx:118–119, 553–554 and 679 show a local warning and file acknowledgement. These are useful. They cannot reliably anonymize handwritten names, metadata, faces, health information or third-party schoolwork. App.tsx:820–853 copies form data into saved history. services/firebase.ts:548–559 writes up to 20,000 characters of reference text and the result, including correction mode. The bundle confirms reference-text persistence. The raw file and text derived from it have different lifetimes.

**Change.** Disable identifiable pupil submissions. For a first version, take structured topics only. Later strip metadata, offer redaction before transmission, default to transient correction and require a separate save action. Omit referenceText from saved objects by default. Review historical records under a documented retention policy. Name the appropriate lawful basis separately for the adult account, child data, any third-party student and cloud saving. An adult's contract does not automatically cover a different person's data. Check GDPR Art 14 for indirectly obtained information and Art 9 if relevant.

**Acceptance.** Use a fictitious marker in a test correction. Verify it is absent from local history, Firestore, logs, analytics and exported metadata unless specifically required and disclosed. Verify provider handling separately.

### 6. Fix incomplete account erasure • Live + source

[services/firebase.ts:775–801](https://github.com/PraveenGudi-am/Exam_generation/blob/37fb2318a4dd7df5dfd98f06a458ce903f64010f/services/firebase.ts#L775-L801) limits one deletion batch to 488 papers and ten progress entries. firestore.rules:59–60,106 and services/firebase.ts:1020 permit a quota of 500. Default is 30. A full permitted account could leave 12 papers behind. [Firestore does not cascade deletion](https://firebase.google.com/docs/firestore/manage-data/delete-data). The live notice promises complete cloud erasure. No affected account was established.

**Change.** Temporarily prevent higher quotas, check for existing above-limit or orphaned records through the authorized operator, and use a resumable privileged deletion job. Reauthenticate first, stop writes, remove all pages of subcollections, verify zero remaining entries, then finish profile and identity removal. Explain any lawfully retained billing records and backup expiry. Do not report completion while work remains.

**Acceptance.** Test 0, 30, 488, 489 and 500 papers with ten progress records, interrupted deletion, retries and expired authentication. Verify from the service side. Test historical orphan cleanup separately.

## B. Correct disclosures and operating practices during beta

### 7. Make first load local • Live

index.html:24–26 and the live HTML request Google Fonts before banner interaction. The privacy notice does not separately explain those requests. The checklist calls self-hosting optional. I would prioritize it because it removes an unnecessary third-party connection and a publicly visible source of complaints. This does not establish damages or an automatic fine.

Host licensed font files with licence notices or use system fonts. Remove both preconnects and the stylesheet URL. Review data/apiGuards.ts:497–498 and regenerate offline assets. Confirm a fresh browser makes no font request to Google on any route. Review Firebase initialization and any enabled bot protection separately.

### 8. Align retention and consent language with deployment • Live + source

* The notice lists 15-minute IP rate limits and a 30-day guest cookie. server.ts:45–63 and data/apiGuards.ts:272–365 also implement a separate IP-keyed guest-credit window of 30 days. Expiration on lookup is not physical removal. Pruning depends on map size. Minimize the identifier, implement scheduled deletion, and distinguish the three purposes and periods in the notice.
* The retention table says at most 30 cloud papers. That is a default, not a hard cap. App.tsx:211–235 also persists up to 30 local papers and 200 local progress entries. State actual limits, inactivity policy, guest import, and browser deletion instructions. Explain how correction outputs may preserve input even when the file is discarded.
* Replace generic provider-dependent statements with verified service, purpose, recipients, lawful basis, applicable processing terms, transfer safeguard, retention period or meaningful criteria. Verify Cloud Run and Firestore locations independently, logs, backups, Gemini billing and retention, Google/Apple sign-in configuration, and actual admin access. Verify each claim using console evidence before publication. Update data/privacyContent.ts, data/termsContent.ts, config/legalConfig.ts, data/ssrRenderer.ts and any modal duplicates. Check text with and without JavaScript.
* The live terms §6 combine a negligence limitation and a reference to BGB §599. Have German counsel remove or rewrite it. A free online tool does not automatically qualify for a gift-law defence. Preserve statutory rights. See [§309 BGB](https://www.gesetze-im-internet.de/bgb/__309.html).

### 9. Verify the responsible operator and free-service classification • Live + verify

The Impressum, terms, privacy notice and internal checklist identify Ashwini Deshpande. This is consistent across the reviewed materials. A different developer or contact mailbox need not be a defect. Document who determines purposes and means, owns or licenses the code and domain, controls Firebase, handles rights requests and will contract with customers. If you both determine the processing, evaluate joint controllership under GDPR Art 26. If one processes only on instructions, evaluate Art 28. Do not silently transfer existing user data to a new seller.

Check [DDG §5](https://www.gesetze-im-internet.de/ddg/__5.html) and continued editorial responsibility. A private-beta label does not determine commercial status. Check actual ad revenue, sponsor offers, affiliate activity and market-facing activity with the local trade office now. [GewO §14](https://www.gesetze-im-internet.de/gewo/__14.html) ties notification to commencing a trade. No paid contract or actual ad revenue was proven here.

A consumer contract can fall under digital-product and distance-selling rules even at €0 if personal data are provided beyond what is needed to perform the contract or meet legal duties. Assess [BGB §312(1a)](https://www.gesetze-im-internet.de/bgb/__312.html) and [§327(3)](https://www.gesetze-im-internet.de/bgb/__327.html). Optional, independent consent alone does not settle the classification. Keep refusal consequence-free and review possible withdrawal duties for existing account contracts. The paid cancellation button is a separate issue.

### 10. Document child protection and content rights • Verify

The [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) applies independently of payment. Art 8's German age threshold of 16 applies when relying on consent for online services offered directly to children. It does not settle the provider contract, other lawful bases or a minor's ability to purchase. Provide age-appropriate explanations. Keep adults as account holders and exclude school grading and identifiable classroom uploads pending review.

docs/COMPLIANCE_BETA_CHECKLIST.md contains a preliminary DPIA screening. Reassess now using actual data flows, vulnerable users, AI evaluation, recipients and monitoring. Complete an Art 35 impact assessment before processing likely to present high risk. If mandatory, [BDSG §38](https://www.gesetze-im-internet.de/bdsg_2018/__38.html) can require a data protection officer even below 20 staff. Keep a processing register, vendor agreements, access records, rights and incident procedures. Review AI literacy and transparency, including clear labels on generated output. Institutional evaluation of learning outcomes raises separate [AI Act Annex III](https://ai-act-service-desk.ec.europa.eu/en/ai-act/annex-3) questions. A home practice mark alone does not establish a high-risk classification.

Preserve the independence disclaimer, original-content policy and takedown channel. Verify the source and licence of sample papers, topic pages, diagrams, fonts, logos and exported assets. Link to official curricula rather than reproducing protected materials. Document teacher review for claims of alignment and scoring accuracy. No exhaustive similarity search or trademark clearance was performed.

## C. Paid subscriptions • Release gates for German families

1. **Identify the seller.** Confirm employment and self-employment permissions for the actual operator, trade notification where required, [tax registration](https://www.elster.de/elsterweb/infoseite/unternehmensgruendung?device=c&locale=de_DE), VAT and invoices. Match the seller across provider accounts, checkout, receipts, support, terms and Impressum. Limit initial territory deliberately. Reassess cross-border tax before expanding.
2. **Resolve distance learning before promising feedback.** Send the ZFU or German education counsel a demonstration of the actual paid package, export samples, course structure, automated versus human review, opportunities for individual questions, saved marks and progress tracking. Ask whether it supplies structured instruction and provider monitoring of learning success. Under [FernUSG §1](https://www.gesetze-im-internet.de/fernusg/__1.html), remuneration matters. The current genuinely free workflow is lower concern under this specific statute. [§12](https://www.gesetze-im-internet.de/fernusg/__12.html) and [§7](https://www.gesetze-im-internet.de/fernusg/__7.html) make required authorization important to contract validity. AI-only checks are not conclusively classified by this review. A standalone worksheet library with self-check keys is the simpler starting offer. Do not assume a free correction add-on bundled into a subscription avoids review.
3. **Replace beta promises consistently.** Search App.tsx:1115,1149, components/PricingView.tsx:32–107, components/AccountModal.tsx:713, SSR pages, legal modal, onboarding and email for free-only claims. Preserve a clear free tier if offered. Never automatically migrate beta users into billing. Require an adult's explicit paid order. Publish terms before purchase covering limits, technical requirements, availability, changes, support, refunds and statutory remedies. Check [BFSG §3](https://www.gesetze-im-internet.de/bfsg/__3.html) and document whether the microenterprise service exemption applies.
4. **Build a compliant purchase.** Show total consumer price, billing interval, full term cost, renewal, minimum term, cancellation, included quantities and what happens at limits immediately before purchase. Use “Zahlungspflichtig bestellen” or an equally unambiguous final label. Email durable confirmation, terms, required disclosures, withdrawal instructions and model form. See [Art 246a §1 EGBGB](https://www.gesetze-im-internet.de/bgbeg/art_246a__1.html), [BGB §312j](https://www.gesetze-im-internet.de/bgb/__312j.html) and [§312f](https://www.gesetze-im-internet.de/bgb/__312f.html).
5. **Build two different exit paths.** For covered online contracts, implement a prominent “Vertrag widerrufen” → “Widerruf bestätigen” flow during the applicable withdrawal period, generally 14 days. Record receipt and confirm on a durable medium. Distinguish continuing services from downloadable content. Do not assume first use removes withdrawal rights. Review early-performance requests, proportional charges and refunds under [§355](https://www.gesetze-im-internet.de/bgb/__355.html), [§356](https://www.gesetze-im-internet.de/bgb/__356.html) and [§356a](https://www.gesetze-im-internet.de/bgb/__356a.html). Separately offer a continuously accessible “Verträge hier kündigen” → “Jetzt kündigen” path without mandatory login, with ordinary and extraordinary cancellation, savable proof and immediate electronic confirmation of the end date. See [§312k](https://www.gesetze-im-internet.de/bgb/__312k.html). Account deletion cannot replace these rights.
6. **Keep renewal simple.** Start monthly. For standard fixed-term consumer agreements, review [§309 no. 9 BGB](https://www.gesetze-im-internet.de/bgb/__309.html) before automatic renewal. Avoid a further locked annual term. For typical permitted indefinite rollovers allow termination on at most one month's notice. Maintain digital-service updates and remedies under [§327f](https://www.gesetze-im-internet.de/bgb/__327f.html).
7. **Connect billing to delivery.** Existing usage counters and admin plan fields are insufficient evidence of payment. Maintain verified payment events, entitlement history, invoice reconciliation and a controlled refund workflow. Keep invoice retention separate from learning history. Test failed payments, duplicate notifications, cancellation without credentials, withdrawal, refund, deletion with an active subscription and the end of access. Verify all paths on mobile and desktop before accepting a real order.

## D. Evidence to retain for sign-off

- Dated service terms, written audience approval, provider billing status, data agreements, region, retention and backup settings.
- A signed operator/roles record, trade and tax determination, age and lawful-basis assessment, DPIA and DPO decision, content licences and distance-learning assessment.
- Clean-browser request records for all consent states, shared-device and deletion test results using synthetic records, published notices and a release identifier matching production.
- Test order, confirmation, withdrawal, cancellation, refund and invoice records. Record who tested each, date, result and unresolved items.

If a warning letter arrives, keep the full letter, envelope, deadline and dated site version. Obtain prompt German legal review before signing a penalty-backed undertaking. Recovery of warning costs is restricted in some cases under [UWG §13](https://www.gesetze-im-internet.de/uwg_2004/__13.html). The restriction does not eliminate every injunction or claim.
