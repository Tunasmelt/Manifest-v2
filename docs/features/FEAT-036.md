# FEAT-036 — Mobile public profiles, follows and collections

## Intent
Make public authors and curated collections reachable on mobile, with current follow state, public document paging and truthful failure states.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-148 | Mobile public author pages show profile and paged public writing | COMP-09 |
| REQ-149 | Mobile follow/unfollow updates counts and refreshes Following | COMP-09 |
| REQ-150 | Mobile curated collections expose ordered public entries and notes | COMP-09 |

## Acceptance
- REQ-148.a: the mobile author controller loads an actual public profile and only that author's public writing, follows real cursors without duplicate documents and resolves Reader owner-ID entry through existing public discovery; missing/private-only owner-ID resolution reports unavailable rather than exposing private content
- REQ-148.b: device review reaches public author pages from discovery cards, collections and the Reader, pages public writing, opens its Reader and covers signed-out, empty, missing and failed-read states [review]
- REQ-149.a: mobile follow/unfollow applies only actual acknowledged relationship and follower-count changes, retains the target author's own following count, prevents duplicate requests and refreshes the actual Following feed after either change
- REQ-149.b: device review exercises follow/unfollow, refreshed Following on return, self/signed-out/unknown-state guards, pending actions and truthful retained state after a failed mutation [review]
- REQ-150.a: mobile collection controllers load the actual collection index and ordered entries with notes, exclude private/draft documents, distinguish empty from missing/error and expose only permitted Reader documents
- REQ-150.b: device review reaches collection index/detail from Explore, opens entries and authors, preserves order/notes and covers empty, missing and failed-read/retry states [review]

## Edge cases
- EC-1: failed profile, page, collection or Following reads retain previous acknowledged data with explicit errors; failed follow writes leave relationship/counts unchanged; pending controller actions do not submit duplicate requests or mix pages
- EC-2: signed-out and self-follow attempts cannot mutate follows; a signed-in profile response with unknown relationship cannot be treated as false; fresh author/collection/following reads omit documents rolled back from public and all public results omit draft tokens and collaborator grants

## Agreed interfaces
- Reuse POST /editor/discover profile/explore/follow/followingFeed/collections/collection via mobileNeonDiscover. No server policy, migration, dependency, production or hosted-resource change. Public discovery API reads and the new author/collection routes do not require sign-in; follow and Following still require the actual authenticated API. Existing tab-group authentication and comments/sharing/editor behavior stay unchanged.
- apps/mobile/lib/public-discovery.ts is native-runtime independent. Export DiscoverySend = <C extends DiscoveryCommand>(command:C)=>Promise<DiscoveryResults[C['kind']]>. Controllers use that actual transport, not fabricated successful API responses. Each has snapshot() and asynchronous methods returning boolean success; synchronous busy locks prevent overlapping actions. Failures retain last acknowledged data, cursor and counts with explicit error fields; snapshots are safe for native UI to mirror before/after awaits.
- createMobileAuthorController(target:{username:string}|{ownerId:string},viewerUid:string|null,send,pageSize=20) exposes snapshot {status:loading|ready|error,profile:DiscoveredProfile|null,documents:DiscoveredDocument[],nextCursor:DiscoveryCursor|null,busy:boolean,error?,pageError?,followError?}, load(), loadMore(), setFollowing(following:boolean). A Reader owner-ID target resolves username through an existing explore(ownerId,pageSize:1) public result, then loads profile and its public explore page; absent/mismatched public resolution fails not-found. Username entry uses profile directly. Load publishes a complete profile+page acknowledgement together. Pagination sends the server cursor with the same owner filter, appends without duplicates and preserves cursor/data on failure.
- setFollowing requires a signed-in non-self viewer, loaded profile and known boolean relationship; do not infer false from null. After successful follow, update following and followerCount only: FollowResult.followingCount belongs to the ACTOR, not the target profile. Keep the target profile's followingCount unchanged. No optimistic toggle. Native UI offers sign-in for signed-out viewers, no self-follow, and retry for unknown/failed relationship state.
- createMobileFollowingController(viewerUid:string|null,send,pageSize=20) exposes snapshot {status,documents:DiscoveredDocument[],busy,error?}, load(). Load actual followingFeed each time it gains focus or is selected, after changes made on author pages; reset the component/controller when viewer identity changes. Existing API returns latest documents up to pageSize without a cursor: label the limit honestly, do not invent pagination or infer absence of follows from an empty publication list.
- createMobileCollectionController(slug:string|null,send) exposes snapshot {status,collections:CollectionSummary[],collection:DiscoveredCollection|null,busy,error?}, load(). Null slug loads the existing newest-ten index; a slug loads detail with backend order/notes and public filtering. No collection-management controls or fake all-collections pagination. Missing and network errors are not empty success.
- Native routes: author/[key].tsx accepts a username key, or owner-ID key with by=id from a public Reader; collections/index.tsx and collection/[slug].tsx show index/detail. Use existing tokens/primitives and separate accessible 44px+ navigation targets. Author pages use a real Load more action when the API supplies a cursor. Collections expose document and author navigation with editor notes.
- DocCard adds a separate author link without nested pressable propagation or losing the Reader target. Reader stores its opened document ownerId and offers View author only for public reading; opening profiles never replaces/blocks Reader state. RootNavigator exempts only the new public route groups from auth/onboarding redirect and account overlay, like existing read. Mutation authorization stays on the server.
- Replace Explore's once-loaded Following state with a focus-refreshing FollowingFeed component keyed to viewer identity, using the new controller; preserve existing Discover search/filter/paging. Add a Collections entry in Explore. Reuse current DocCard/discoveryCard and actual API types; add no duplicate data layer or global event bus.
- Acceptance uses dedicated loopback manifest_feat036_test, existing profile/editor/publication/discovery migrations, local signed JWKS sessions, actual HTTP handler and discoveryAnswer transport. Seed curated collections directly only in that test database. New tests fail on assertions against initial controller stubs; no source-string UI assertions or mocked successful APIs.
- Physical review remains deferred under the owner's latest instruction. Complete implementation, local checks and a review artifact; leave review-only answers and final acceptance open until actual device evidence exists. Preserve FEAT-035's separate open review. Keep production and Firebase Spark unchanged.

## Paths
- apps/mobile/lib/public-discovery.ts
- apps/mobile/components/discovery/FollowingFeed.tsx
- apps/mobile/app/author/[key].tsx
- apps/mobile/app/collections/index.tsx
- apps/mobile/app/collection/[slug].tsx
- apps/mobile/app/(tabs)/explore/index.tsx
- apps/mobile/app/read/[id].tsx
- apps/mobile/app/_layout.tsx
- apps/mobile/components/DocCard.tsx
- tests/acceptance/feat-036-mobile-discovery.test.ts
- tests/unit/feat-036-discovery.test.ts
- docs/reviews/feat-036/README.md

## Open questions
- none
