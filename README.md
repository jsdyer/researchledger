# Research Ledger

A public browser application at **https://coolcode.ca/researchledger/** for finding the research behind a claim. It searches Crossref and retains dated, Canadian-topic metadata samples. Visitors need no API key or account.

<!-- coolcode:guide -->
Pick salmon, wildfire smoke or another topic to open real papers from the latest weekly sample. Try Surprise me for a single paper, or browse by university, funding award or recorded update. Each count covers this sample only.
Open a paper and follow a suggested title to see what it shares with the first one. A matching name can refer to different people. Check the DOI at the publisher, trace a reported award or ask OpenAlex for an open copy.
The local filter searches metadata. To go further, try a suggested live search or enter a topic, title, author or DOI. Citing papers follows a study forward to papers that cite it or back through its references in Europe PMC. Try Ship noise and orcas. Paper trails compares reference lists by DOI. Start with a connected pair and replace one paper with a shared reference. Topic trends compares ten complete years of title matches. Try wildfire in SciX and PubMed, then add a PubMed phrase of your own. Open Datasets to compare research affiliations in two countries, then follow a dataset DOI to its repository. Live searches send terms to the selected index and do not start weekly collection.
Open Grant connections and try UBC imaging. Switch to Brain interfaces for a project with all three output types. Choose a year to filter publications, or follow a shared record to a second award.
Try CiNii Japan to compare Canada and カナダ in article title searches. Choose Both pages, then follow a matching ID to the original catalogue record.
<!-- /coolcode:guide -->

## Compare searches in Japan

[CiNii Japan](https://coolcode.ca/researchledger/?view=cinii) compares two title searches in [CiNii Research](https://cir.nii.ac.jp/?lang=en), operated by the National Institute of Informatics, Japan. Each [OpenSearch article query](https://support.nii.ac.jp/en/cir/r_opensearch) requests the first page ordered by relevance. The large totals are the index counts at collection time. All overlap counts and filters refer only to the saved pages.

Join by the complete CiNii Research ID (CRID), stored as a string. For example, two pages of 100 results with 23 common IDs yield 177 distinct IDs. The second search adds 77 IDs beyond the first page. Different IDs can represent the same work. Index coverage, ordering, alternate titles and transliteration affect the result. Matches do not establish paper language, author nationality or collaboration. An undated result remains undated.

The page can filter by search, publication decade and topic clue. The collector normalizes the returned title with Unicode NFKC and case folding, then checks for substrings in the configured word lists. These are informal clues and may miss terms or match unrelated material. A paper may have several clues. Open an ID to inspect the original record. Filters stay on the device. An external click opens CiNii.

### Refresh and access

Add the [NII application ID](https://support.nii.ac.jp/en/cinii/api/developer) to the GitHub Actions repository secrets as `CINII_APP_ID`. The existing Pages workflow makes two requests with a pause on the first main build without a capture, every Monday at 05:43 UTC and on manual runs. For a manual run use **Actions → Research Ledger → Run workflow** on main. Leave **Refresh saved research sample** unchecked to update CiNii alone. Set it to refresh the original sources too.

Edit [web/cinii-config.json](web/cinii-config.json) to change the pair of title terms, choose a page limit from 1 to 200, or add English and Japanese keyword clues under a short English label. Use two well-populated searches. Rerun the workflow manually after changing settings. Both pages must contain the expected number of results, with valid and unique identifiers in each. Empty or truncated responses keep the previous pair together. The source terms and limits travel with the capture so a failed refresh still labels the old edition correctly.

The [saved comparison](https://coolcode.ca/researchledger/data/cinii.json) records the latest attempt and the last successful check separately. A failed check publishes the warning and earlier data and fails a dedicated job. The [health file](https://coolcode.ca/researchledger/api-health.json) contains just the variable name, state and times. An offline build without a sample shows a pending state. The browser does not call the keyed endpoint. Do not log the query URL or retain the provider response.

Credit the National Institute of Informatics, Japan. This non-commercial comparison keeps CRIDs, ranks, aggregate counts, publication years and derived topic labels. Article titles, names, abstracts and full text stay out of the published sample. [NII Web API regulations](https://support.nii.ac.jp/sites/default/files/cinii/en_webapi-term.pdf) and [source-specific rights](https://support.nii.ac.jp/en/cinii/copyright) apply. Consult NII before adapting the integration for commercial use.


## Grant connections

[Follow US NIH core project numbers](https://coolcode.ca/researchledger/?view=connections) through [issued US patents](https://reporter.nih.gov/exporter/patents), [paper links](https://reporter.nih.gov/exporter/linktables), [publication years and titles](https://reporter.nih.gov/exporter/publications) and the [DataCite public DOI index](https://support.datacite.org/docs/api). A project match means reported shared funding. It does not establish a direct relationship between outputs, a patent assignment or a causal sequence.

Run `python3 scripts/connections.py /path/to/empty-cache` to build a new edition. Use `--offline` with a retained cache to reproduce it. As of December 13, 2026 the importer selects US patent projects with an exact British Columbia institutional label or a matching DataCite dataset award from an R01 prefix search. It then requires linked papers from the 2008–2025 NIH publication and project-link files. The core ID keeps the activity code, institute and serial number. The file omits investigator details and abstracts. The same patent, PMID or DOI can credit more than one project. Dataset versions count separately. DataCite depositors can omit or vary grant references. This is a dated discovery sample.

The controls search local metadata only. A search link contains the chosen project and filters. Following a record opens the selected external publisher, PubMed, NIH or Patent Attic. No key is required. Reuse the core project number for funding searches, PMID for citations and DOI for dataset details. Credit NIH RePORTER, NLM and DataCite. Metadata used for identification remains subject to original rights.


## Explore links between papers

### Who cited this paper?

[Citing papers](https://coolcode.ca/researchledger/?view=citations) adds a different question to Paper trails. Choose **Ship noise and orcas** to look up the 2016 paper by Veirs and colleagues. **Cited by** lists studies that refer to it. **References** looks the other way, including a 2012 paper on how blue whales respond to noise. Follow either direction from any indexed record, switch direction on the selected study, or use **Previous step** to retrace a path. Each result shows the publication year and the difference in calendar years from the selected paper. A publication year can reflect a future journal issue. A citation can challenge a finding.

Search by title, topic, DOI or DOI link. The **Find in Europe PMC** button on Research records sends that paper’s DOI. Coverage favours life sciences. An empty list can reflect missing links or incomplete indexing. Search records and citation lists can report different counts. The displayed list total comes from that list’s own response.

The [Europe PMC REST service at EMBL-EBI](https://europepmc.org/RestfulWebService) uses `https://www.ebi.ac.uk/europepmc/webservices/rest/`. [EMBL-EBI terms](https://www.ebi.ac.uk/about/terms-of-use/) apply. This browser view displays bibliographic metadata and links to the original records. On 2026-12-12 all three routes returned HTTP 200 with cross-origin access allowed. The service also returned occasional timeouts and a temporary 503 during repeat checks. Failed requests preserve the last page.

| GET route | Inputs and reuse |
| --- | --- |
| `search` | A topic, title or exact DOI field query. Use the DOI to join to Crossref. Follow the returned cursor for more results. |
| `{source}/{id}/citations` | Papers that cite the selected record. Use the source and identifier together. MED identifiers are PubMed IDs. |
| `{source}/{id}/references` | Papers the selected record cites. Entries without source and identifier remain readable but cannot start a new step. |

Each action requests one JSON page of up to eight items. Results, checks in UTC and the previous 30 steps stay in tab memory. Opening the tab alone sends nothing to Europe PMC. Submitted terms, selected identifiers and paging parameters go directly to EMBL-EBI without credentials or a referrer. There is no scheduled collection, key, proxy or public archive for this view. A rate-limit response pauses requests for one minute. Query and response helpers live in `web/citation-model.mjs`.

### Explore datasets internationally

[Datasets](https://coolcode.ca/researchledger/?view=datasets) opens a saved sea ice comparison for Canada and the United Kingdom over the ten most recent complete calendar years. Pick a country bar to browse dataset DOIs. Open a related DOI to see the connection reported by the depositor. Try your own phrase, publication years and one or two affiliations. A selected year in Topic trends can prefill this form. Only an explicit search or request for more records contacts DataCite.

The [DataCite Public REST API](https://support.datacite.org/docs/api) requires no sign-up, key or proxy. The application and weekly collector use the same query builder in web/dataset-model.mjs. GET https://api.datacite.org/dois with resource-type-id=dataset, a quoted phrase and publicationYear range, optional affiliation-country (ISO alpha-2), page size eight and a page number. Worldwide omits the country filter. [Filter definitions](https://support.datacite.org/docs/api-queries) explain that the country comes from a creator’s or contributor’s institutional ROR identifier. Records can count for multiple countries. Missing ROR links reduce coverage. Counts describe dataset DOIs, including distinct versions and parts, and cannot measure national output or where fieldwork took place.

On 2026-12-12 the public API returned HTTP 200 and allowed the CoolCode origin for both the example and a custom phrase. One request per selected side returns the full match count and a page of records. The browser caches up to 32 successful pages in memory for 15 minutes and pauses on HTTP 429. The DataCite [numbered page limit](https://support.datacite.org/docs/how-should-i-set-up-my-query-via-the-rest-api-to-retrieve-large-numbers-of-records-10000) applies after 10,000 records. Search terms, dates and affiliations go directly to DataCite. A selected DOI opens its resolver. Linked data access and licences vary.

The weekly job runs node scripts/datasets.mjs after the Crossref sample. This checks the two totals, years, record types and DOIs before replacing web/data/datasets.json atomically. A failed pair leaves the last good file in place. The sample stores up to three creator names, a publisher, the first reported rights label and up to five related DOIs per record. It contains no abstracts, files or visitor searches. Other tools can reuse stable DOI links, deposited relations, publication years and affiliation filters.

### Papers and trends

[Paper trails](https://coolcode.ca/researchledger/?view=trails) starts with two papers sharing the largest number of reference DOIs in the weekly sample. Follow a shared reference, try an unrelated study, or pick **Trace references** from a research record. The denominator for overlap is the shorter DOI list. A missing link may reflect incomplete deposits. Searching by title or DOI consults Crossref directly. Previous pairs, new DOI lookups and topic checks live in the tab. The original records view keeps its selections.

[Topic trends](https://coolcode.ca/researchledger/?view=trends) charts title matches across ten complete calendar years. Compare two phrases in the same index or the same phrase across two indexes. Each peak at 100% divides counts by the maximum for that series. Select a year to inspect the original counts and open the corresponding source search. The indexes overlap, and indexing, publication dates, stemming, phrase matching and coverage differ. PubMed may count a work in more than one year. Compare direction before interpreting absolute differences. A live PubMed phrase issues one count request per year, spaced by at least half a second. Failed searches retain the previous comparison.

Data Drawer can open a saved comparison directly, such as [microplastics in PubMed and SciX in 2021](https://coolcode.ca/researchledger/?view=trends&index=PubMed&topic=microplastics&year=2021) or [sea ice and wildfire in SciX in 2020](https://coolcode.ca/researchledger/?view=trends&index=SciX&topic=sea-ice&other=wildfire&year=2020). Topic IDs use lowercase ASCII words separated by hyphens. Only saved topics and years can be selected by a link. Switching views preserves any changes in the tab. No linked phrase initiates a live lookup.

The Monday 05:43 UTC Pages workflow runs `python3 scripts/trails.py` on trusted main with three GitHub Actions repository secrets. To request a fresh set manually, run the existing Pages workflow on main with **Refresh saved research sample** enabled. This also refreshes the Crossref sample. Earlier validated data remains available if a source fails. No visitor keys, external Workers or downloads are required. The collector does not retain abstracts, provider responses, private request URLs or article text.

| Provider | Endpoint and access | How to combine |
| --- | --- | --- |
| [SciX](https://scixplorer.org/scixhelp/api-scix/) | `https://api.adsabs.harvard.edu/v1/search/query` with `SCIX_API_TOKEN` as bearer token | Title phrase and year facets. The collector requests counts only. |
| [NCBI PubMed](https://www.ncbi.nlm.nih.gov/books/NBK25497/) | `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi` with `NCBI_API_KEY` in the POST body for scheduled requests | Publication year and title phrase. Counts only. Custom browser searches are keyless. |
| [Semantic Scholar](https://api.semanticscholar.org/license/?utm_source=api) | `https://api.semanticscholar.org/graph/v1/paper/batch` with `SEMANTIC_SCHOLAR_API_KEY` in the x-api-key header | Internal screening of existing Crossref DOIs for likely reference lists. No API fields, counts, or graph edges are republished from this service. |
| [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) | `https://api.crossref.org/works/` and exact DOI, no key | Recheck every selected paper. Crossref supplies the saved Paper trails titles, dates, DOIs and citation edges. Normalize the full DOI, ignore duplicate and self references. |

This research has made use of SciX, a scientific literature search and discovery platform, funded by NASA under Cooperative Agreement 80NSSC21M0056. See [NCBI policies and disclaimers](https://www.ncbi.nlm.nih.gov/home/about/policies/).

The weekly [public graph and trends](https://coolcode.ca/researchledger/data/trails.json) data contains years, series indexed by provider and title phrase, paper metadata and outgoing reference lists by DOI. The [status file](https://coolcode.ca/researchledger/data/trail-status.json) contains checked, topics, sources and references. A later archive can chart the same phrases by year independently for each provider. Edit TOPICS in scripts/trails.py to change the weekly selection, then refresh the capture before publishing a changed list.

## Explore without typing

The [reading list](https://coolcode.ca/researchledger/browse/) links directly to papers and nonempty groups such as [salmon](https://coolcode.ca/researchledger/#explore=salmon), [funding awards](https://coolcode.ca/researchledger/#explore=awards) and [Dalhousie](https://coolcode.ca/researchledger/#explore=campus-dal). Explore links always use the latest sample. Counts overlap. A DOI outside the latest sample opens a prefilled lookup that still needs a click.

Edit `web/discovery.json` to change topic shortcuts (stable ID, label, reading prompt, then case-insensitive title fragments) or suggested live searches. The offline build and weekly deployment regenerate the directory and its DOI groups from the same capture. Empty groups disappear. Broad fragments can include tangential papers.

Surprise me draws without replacement in this tab from the latest capture. Random match respects current filters. Suggestions use the full selected capture or returned live results. They prioritize shared award text under the same funder, deposited DOI links, matching author names, shared funders and journal titles. Opening a suggestion clears filters. These are ways to find another paper. They establish neither authorship identity nor agreement between studies.

## What works

- Three real saved searches: `Canada wildfire smoke health`, `Canada freshwater climate change`, and `Canada open government data` (25 ranked journal-article results each, deduplicated by DOI).
- Live Crossref searches by topic, title, author and exact DOI. Publication-date filters apply to searches, not DOI lookups. Up to 40 results are fetched per explicit submission.
- Local filter over title, authors, funders, journal, publisher and DOI; date/title/cited-by sorting; publication-year bars for the current view.
- Evidence detail: authors, publisher, publication date, journal, cited-by count, funding organizations and awards, directional update/relation links, deposit/index/capture dates.
- Citation copy, CSV export and JSON evidence receipts that retain the capture time, source query and original selected metadata.
- Weekly retained snapshots with citation-count and bibliographic-field comparison against the immediately preceding capture. The first real capture is explicitly a baseline, never invented historical evidence.

## Funding records

The [funding guide](https://coolcode.ca/researchledger/funding-records/) follows a freshwater paper with two deposited award identifiers for Environment and Climate Change Canada. Funding filters apply to the current saved capture or live results after topic, affiliation and text filtering. Options display distinct works per funder and keep name-only groups separate from identified funders. Award text matches a case-insensitive substring on a funding entry from the chosen group. The CSV retains funder-to-award associations in its funding entries column. Fields come from the Crossref work deposit and cannot establish grant amounts.

The [funding coverage JSON](https://coolcode.ca/researchledger/data/funding-coverage.json) reports the capturedAt timestamp from the latest retained capture and counts distinct work DOIs in workCount, worksWithFunding and worksWithAwardText. The build regenerates those measurements offline.

## Open copies by DOI

The [worked open-copy guide](https://coolcode.ca/researchledger/open-copies/) follows five research DOIs from retained Crossref samples. Its JSON snapshot records each OpenAlex DOI check independently of the Crossref capture date. OpenAlex draws much of its open-access information from Unpaywall and links the best open location when available. An absent location, a DOI without a match, and a temporary source failure are distinct outcomes. Only an exact DOI with an explicitly open work and location and a usable HTTPS link can produce an open-copy result. A missing licence leaves reuse terms unknown.

Select a record to see its saved example check where available. Press Check OpenAlex to send that DOI directly to the [OpenAlex API](https://help.openalex.org/data/works/open-access/). Recent successful or unlisted responses are reused for 15 minutes in the tab. No visitor lookup is saved to the public file. The [authentication guidance](https://help.openalex.org/api/authentication/) permits basic queries without a key or contact address. No article text or PDFs are archived.

Configure the list of retained example DOIs in `openCopyExamples` in `web/config.json`, then run `python3 scripts/open_copies.py` with Node installed. This collector and the browser use the same location-validation code. The weekly workflow refreshes the Crossref sample and these DOI checks before the tests, build, data commit and Pages deployment. A failed provider response keeps the prior deployed snapshot. The offline build reads the committed files.

## Sources and interpretation

[Crossref's REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) provides bibliographic metadata deposited by publishers and other trusted sources. [Crossref's API guidance](https://www.crossref.org/documentation/retrieve-metadata/rest-api/tips-for-using-the-crossref-rest-api/) explains query filters, caching and date semantics. The implementation was checked against the live API on 2026-11-23; the API returned `Access-Control-Allow-Origin: *` for browser reads.

The fixed queries use the `type:journal-article` filter; live searches also find reports, books and other registered content. The fixed queries are discovery samples, **not all Canadian research**. They can include tangential matches or records from elsewhere. Their ranking and membership can change. The publication timeline counts only displayed results, not total research production. “New to sample” does not mean newly published. An earlier publication date is not evidence this tool archived the record on that date.

Crossref cited-by counts are partial and may rise or fall when metadata changes. Funding and corrections are recorded only where metadata supplies them. `update-to` is directional and often appears on a correction notice pointing at an affected paper; an empty field does not mean a work is uncorrected, unretracted or unfunded. Always follow the DOI to the publisher and check current status. Deposit/index dates describe registry changes, not necessarily changes to the article.

No abstracts or full text are mirrored. Publisher content and images are not fetched. A DOI link may lead to content requiring access. Citations are simple bibliographic strings, not guaranteed APA/MLA formatting.

## Collection and retention

`python3 scripts/collect.py` fetches the three fixed searches sequentially with an identifying User-Agent and `mailto=jeffdyer@gmail.com`. It validates every record, waits between requests, and retries 429/503 responses with backoff. Partial failures leave the previous data untouched.

The Pages workflow refreshes at **05:43 UTC on Mondays** or when manually dispatched with **Refresh saved research sample** enabled. GitHub schedules are best effort. Tests and build/browser checks must succeed before changed data is committed and deployed. The app retains the latest **16 actual captures** in `web/data/ledger.json`; older committed data remains in Git history. New captures do not manufacture a pre-launch history. The build itself is offline and works from the last committed collection.

### Privacy and API behavior

Saved sample browsing requests only static site files. Live search in Research records sends the submitted query/DOI and date filters directly to `api.crossref.org`, together with the public project contact address. The provider sees normal connection metadata. No secret key is embedded. Repeated identical queries use a 15-minute cache **in tab memory**, limited to 20 entries. Requests are explicit, serialized and spaced; rate-limit responses set a cooldown, with no polling. Queries, results and clipboard text are not written to persistent browser storage or published. Exported files are saved only at the visitor's request.

The standard CoolCode shared visit counter is included by the site template. Research text is rendered as text, not executable HTML. CSV cells are quoted and formula prefixes escaped.

## Development

Python 3.12+ and Node 24+. No npm installation needed.

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
```

CI also installs `tests/browser-requirements.txt` and runs `tests/browser_smoke.py` against the built project subpath. It checks saved-data browsing, filtering, exports, a mocked live search, safe rendering and mobile overflow. Builds output `dist/` (not committed). Keep all asset paths relative for GitHub Pages project hosting.

`tool.json` is the CoolCode catalogue record. No CNAME is used; the parent catalogue owns `coolcode.ca`.

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/researchledger/actions) with the published timestamps in the [target list](https://github.com/jsdyer/jsdyer.github.io/blob/main/services/refresh-watchdog/targets.json).
<!-- /schedule-reliability -->

## Institution discovery and saved searches

`web/config.json` defines expandable institutions, full-name queries and affiliation aliases. The collector requests up to 100 recent Crossref matches per institution using `query.affiliation`, then only retains records with a matching supplied author affiliation. Saint Mary's also requires Halifax/Nova Scotia/Canada context to distinguish similarly named universities. This is incomplete discovery, not an institution publication census; no institutional association is inferred from title keywords.

The institution filter acts on recorded affiliations in the selected capture or live result set. It sends `query.affiliation` alongside a new live topic/title/author request. DOI lookup remains a direct identifier lookup. Saved searches are opt-in in `coolcode:researchledger:searches:v1`, removable individually and exportable as JSON. Restoring a saved search does not automatically query Crossref.

Weekly feeds at `feeds/dal.xml`, `feeds/smu.xml`, `feeds/ubc.xml` and `feeds/sfu.xml` contain the latest recorded institutional sample with stable DOI GUIDs. They can be added to Feed Harbour. Capture timestamps are feed build dates, not invented publication dates. Personal searches never become public feeds.

To expand, append an institution with a unique ID, label, full `query`, lowercase `aliases`, and optional required geographic `context`. Run the existing workflow with `refresh=true`. The first deployment of this upgrade collects institution coverage automatically; later source pushes retain the offline build. Schedule and guard remain unchanged (`43 5 * * 1` UTC). No additional key is needed.

Institution collection requests a bounded relevance-ranked sample from the current and previous four calendar years, then verifies the supplied affiliation. It is not an exhaustive list of the latest papers. Missing affiliation metadata is excluded rather than inferred.

### Navigation on subpages

Keep the CoolCode tool home link and search on independently opened records
and guides. Pages without the shared layout use `/assets/tool-finder.js` alone,
which adds no visit counter. After editing a template, run
`python3 scripts/build.py` and publish through the existing main branch
workflow. Check a nested page on CoolCode after deployment.

## Browser download size

Saved captures share identical metadata fields. A change in a title, author, award or any nested field creates a separate value. All comparisons remain available locally. The complete public JSON keeps its address and is the fallback when streaming decompression or the smaller copy is unavailable. No new service is needed.

Run `python3 scripts/build.py` to regenerate the browser copies. The build compares gzip sizes and warns if an optimized file exceeds 500,000 bytes. This is a project performance target. After building, run `node tests/check-downloads.mjs` to compare every decoded field with the original and exercise fallback responses.
