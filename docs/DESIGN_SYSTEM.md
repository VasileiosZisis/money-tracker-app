# Design System - CashContour

This document describes the UI system currently implemented in the app. It is the reference for new screens and component work.

The [Native Mobile Design Specification](MOBILE_DESIGN_SPEC.md) is the
owner-approved companion for native navigation, component behavior and workspace
composition. It shares the brand tokens below.

## Design direction

The product should feel like a calm personal finance workspace, not a generic admin panel and not a digital bank clone.

Core traits:

- soft neutral background with lightly tinted surfaces
- restrained teal primary accent
- strong hierarchy around money totals and monthly context
- compact, deliberate spacing with clear grouping and little wasted space
- subtle borders and soft elevation
- desktop-first shell with a left sidebar rail and compact contextual top bar
- responsive layouts that collapse cleanly on smaller screens

## Browser and touch icons

- The supplied CashContour ICO lives at `app/favicon.ico`, providing the automatic `/favicon.ico` browser fallback. Keep only this copy of the ICO.
- Root-layout metadata references the 16px and 32px PNG browser icons and the 180px Apple touch icon under `public/branding/favicons/`. The same folder's `site.webmanifest` references the supplied 192px and 512px Android icons and keeps ordinary browser display behavior. These icons use the supplied artwork rather than switching with the app's light/dark theme.

## Product identity and sharing

- Use CashContour for user-facing product names, including both setup variants
  and the account-menu fallback. The fallback initials are CC.
- The official website is `https://www.cashcontour.com`. Workspace browser titles
  follow `<Workspace> — CashContour`; the homepage and 404 use their existing
  absolute titles without appending another brand suffix.
- `public/branding/cashcontour-social-v2.png` is the shared 1200 × 630 Open Graph
  and Twitter/X image. It combines CashContour branding and a large white/mint
  headline with the homepage's notebook, receipt, pen and coffee still life on
  navy. The message remains “Your money. A clearer picture.” The versioned filename
  gives the new artwork its own image URL; the original card remains available
  as a previous version. The generation brief is recorded in
  `docs/asset-prompts/cashcontour-social-v2.md`.
- Public-page sharing descriptions and alternative text describe the product;
  never include personal records or financial figures in metadata.

## Theme tokens

Theme tokens live in `app/globals.css` as CSS variables.

### Light mode

- `--background`: `#edf2f7`
- `--foreground`: `#0b1220`
- `--card`: `rgba(255, 255, 255, 0.96)`
- `--card-foreground`: `#0b1220`
- `--popover`: `#ffffff`
- `--popover-foreground`: `#0b1220`
- `--primary`: `#0f5264`
- `--primary-foreground`: `#f7fcfd`
- `--secondary`: `#d4e0ea`
- `--secondary-foreground`: `#172235`
- `--muted`: `#e4e9ef`
- `--muted-foreground`: `#526176`
- `--accent`: `#cfe6e3`
- `--accent-foreground`: `#0b4654`
- `--destructive`: `#a61b12`
- `--destructive-foreground`: `#fff7f7`
- `--success`: `#0e6b50`
- `--success-foreground`: `#f1fff9`
- `--warning`: `#92570a`
- `--warning-foreground`: `#fffaf0`
- `--info`: `#0f5264`
- `--border`: `rgba(71, 85, 105, 0.34)`
- `--input`: `#b8c6d3`
- `--ring`: `rgba(15, 82, 100, 0.38)`
- `--chart-1`: `#0f5264`
- `--chart-2`: `#b55432`
- `--chart-3`: `#5274a5`
- `--chart-4`: `#7a6aa6`
- `--chart-5`: `#6b7c55`

### Dark mode

- `--background`: `#060c14`
- `--foreground`: `#eef4fa`
- `--card`: `rgba(16, 29, 46, 0.96)`
- `--card-foreground`: `#eef4fa`
- `--popover`: `#111d2d`
- `--popover-foreground`: `#eef4fa`
- `--primary`: `#8fd8cf`
- `--primary-foreground`: `#04110f`
- `--secondary`: `rgba(148, 163, 184, 0.24)`
- `--secondary-foreground`: `#f1f5f9`
- `--muted`: `rgba(148, 163, 184, 0.12)`
- `--muted-foreground`: `#aebacc`
- `--accent`: `rgba(143, 216, 207, 0.24)`
- `--accent-foreground`: `#e8fffc`
- `--destructive`: `#ff8c8c`
- `--destructive-foreground`: `#1a0607`
- `--success`: `#7ddbb5`
- `--success-foreground`: `#04140d`
- `--warning`: `#ffd28b`
- `--warning-foreground`: `#1b1103`
- `--info`: `#8fd8cf`
- `--border`: `rgba(148, 163, 184, 0.30)`
- `--input`: `rgba(148, 163, 184, 0.40)`
- `--ring`: `rgba(143, 216, 207, 0.48)`
- `--chart-1`: `#8fd8cf`
- `--chart-2`: `#f39a72`
- `--chart-3`: `#8fb5e7`
- `--chart-4`: `#b7a2e1`
- `--chart-5`: `#adc68e`

### Contrast hierarchy

- Page backgrounds, cards, inset surfaces, and interactive surfaces must remain visibly distinct in both themes.
- Borders should clearly define cards and controls without becoming the strongest element on the page; input borders are intentionally stronger than standard borders.
- Muted text must remain comfortably readable and should not visually merge with disabled or decorative content.
- Secondary and muted surfaces use neutral gray-blue values; accent surfaces use a visibly greener teal tint so their roles are easy to distinguish.
- Semantic success, warning, and destructive colors must remain distinct from the primary teal and from each other.
- Chart colors may use a broader set of restrained hues because data series must be distinguishable at a glance.
- Background overlays should add depth without washing the page and surface tokens into the same value range.

### Sidebar tokens

- Light mode uses `rgba(255, 255, 255, 0.92)` for `--sidebar`, `#0f5264` for `--sidebar-primary`, `#d9e3ec` for `--sidebar-accent`, and `rgba(71, 85, 105, 0.30)` for `--sidebar-border`.
- Dark mode uses `rgba(11, 22, 36, 0.96)` for `--sidebar`, `#8fd8cf` for `--sidebar-primary`, `rgba(148, 163, 184, 0.18)` for `--sidebar-accent`, and `rgba(148, 163, 184, 0.28)` for `--sidebar-border`.
- Sidebar text and ring colors follow the corresponding foreground and primary theme colors.
- Active navigation uses `--sidebar-primary`; inactive hover states use `--sidebar-accent`.

### Background treatment

The `body` uses only the solid `--background` theme color. Do not add body-level background images, gradients, or fixed overlays. Create depth through the existing surface, border, and elevation tokens instead.

## Typography

Fonts:

- UI text: Inter
- Numeric emphasis: JetBrains Mono

Hierarchy:

- Page titles: `text-3xl` to `text-4xl`, `font-semibold`, tight tracking
- Major numeric values: mono, `text-4xl` to `text-5xl`
- Section titles: `text-base` to `text-lg`, `font-semibold`
- Body text: `text-sm` or `text-base`, generous line height
- Meta labels: `text-xs` or `text-sm`, muted color, often uppercase tracking when used as an eyebrow

Rules:

- Reserve mono for money amounts, currency figures, and high-signal numeric summaries.
- Keep descriptive copy in muted foreground, not primary text.
- Use uppercase tracked eyebrows sparingly to separate page context from the main heading.

## Spacing

Spacing uses Tailwind's 4px base scale, with 8px increments as the main visual rhythm. The interface should feel compact by default while preserving clear grouping and readable touch targets.

Common spacing patterns:

- Page stack: `gap-5` or `gap-6`
- Standard card padding: `p-4`; shared card headers, content, and footers use the corresponding `px-4`, `pt-4`, and `pb-4` directional utilities.
- Compact summary and inset-card padding: `p-3` or `p-4`
- Prominent one-off surfaces: `p-6` maximum when the extra space supports hierarchy
- Form stack spacing: `gap-4`
- Dense inline controls: `gap-2` or `gap-3`

Rules:

- Prefer compact, consistent gaps over oversized whitespace.
- Keep filters and supporting controls grouped tightly inside cards.
- Avoid crowding labels, values, or interactive targets even when reducing density.
- Page gutters should generally use `px-3` to `px-5`; avoid `px-6` or larger shell gutters without a specific layout need.

## Radius

The global radius token is `--radius: 0.625rem` (10px).

Practical usage:

- Inputs and buttons: `rounded-lg`
- Pills and badges: `rounded-full`
- Standard cards: `rounded-2xl`
- Small inset panels inside cards: `rounded-xl`
- Icon containers and compact controls: `rounded-lg`
- Large shell surfaces: `rounded-2xl` maximum; the flush sidebar keeps square outer corners

Rules:

- Do not use sharp corners for primary interactive controls or cards.
- Avoid arbitrary pixel radii in page code; use the shared radius scale.
- Reserve `rounded-full` for true pills, status badges, and circular geometry.

## Shadows and elevation

Elevation is defined through CSS variables and mapped in Tailwind:

- `shadow-surface`: primary card elevation
- `shadow-floating`: stronger emphasis for primary buttons, active nav items, and key chips

Light mode shadows use slate at `0.28` and `0.24` alpha. Dark mode shadows use black at `0.70` and `0.62` alpha so elevated surfaces remain visible against the deeper background.

Rules:

- Use borders first, shadows second.
- Keep elevation soft and diffused.
- Avoid stacking multiple strong shadows on the same element.

## Layout principles

### Public homepage

- `/` uses five open editorial sections outside the authenticated shell: a dark
  hero, cool off-white transaction tracking, mint monthly planning, dark Insights,
  and a dark closing invitation without a footer. Alternate text/art placement on
  desktop; below 768px always place copy before imagery. Keep header links
  visible without a menu and contain the artwork and previews within the viewport.
- The fixed palette uses homepage-scoped `--home-*` CSS variables in
  `app/globals.css`; saved light/dark app preferences do not affect it. The
  header reuses the existing dark-background CashContour SVG branding.
  There is no homepage theme toggle. Use solid fills without gradients or
  elevated section cards; realistic shading belongs to the photographed objects.
- Homepage fills: navy `#060c14`, cool off-white `#edf2f7`, planning mint
  `#7ddcd4`, and bright mint `#9aebe1` for dark-section accents and primary
  buttons. Preview panels use `#f7f9fc`. These are scoped to the homepage and
  preserve the account workspace theme tokens.
- Bind homepage text explicitly to `--font-inter` with a sans-serif fallback.
  Oversized, tightly tracked headings lead each section; monetary preview values
  use `--font-jetbrains-mono`. Headings scale down on phones.
- Transparent still-life artwork lives under `public/homepage/`: notebook,
  receipt, coffee and pen; grocery bag, milk, apple and receipt; calendar,
  pencil and a navy paper envelope with a clean triangular flap; open notebook,
  calculator, sticky notes, pen and coffee. These assets were extracted with the
  built-in Image Gen tool from the approved concepts, with text, UI panels and
  backgrounds removed. Extraction prompts are recorded in
  `docs/HOMEPAGE_ARTWORK.md`. All copy, controls and previews are native HTML.
- A responsive static image of the demo's monthly income/expenses graph sits
  above the closing invitation. `public/homepage/monthly-result-graph.svg` is
  exported from the existing rendered chart, with fixed homepage typography
  and colors. Its title and legend remain native HTML;
  graph presentation and its fixed color variables are scoped in
  `components/homepage/homepage-graph.module.css`.
- Floating preview panels contain static fictional EUR examples without visible
  Sample data labels. Preview rows are descriptive; the three Insights rows link to
  the existing demo Insights view. Get started and Sign in open `/login`, Try
  demo opens `/demo`, and feature exploration opens the corresponding demo view.
  How it works targets tracking; header Insights targets
  the Insights section. These two navigation links use an 800ms eased scroll,
  with immediate scrolling when reduced motion is preferred. Manual scroll,
  touch, pointer, keyboard and history navigation cancel an active scroll.
  Preserve hash history and move keyboard focus to the destination on completion;
  without JavaScript the links remain native anchors.
- A dedicated client motion component progressively enhances server-rendered
  content. Content already visible at hydration stays in place; prepare offscreen
  headings, copy blocks, artwork and previews before they enter view, then reveal
  them once with a 24px upward fade over 650ms and short staggering. Keyboard
  focus immediately reveals pending content. Separate inner artwork/preview
  layers initialize their offsets before entering view and use continuous
  native-scroll parallax capped at 24px, only at widths of 768px or more.
  Breakpoint changes do not restart reveals. Reduced motion disables reveals,
  parallax and animated anchor scrolling.
  Content stays visible without JavaScript or animation APIs; observers,
  listeners, animations and animation frames are cleaned up on navigation.

### Public login

- `/login` uses an open editorial layout outside the authenticated shell, with
  the actual CashContour SVG brand linked home and a Back to home link at the
  opposite end of the header. Do not add cards, a theme toggle or a footer.
  Reuse the homepage's responsive logo dimensions and header-link text sizes:
  17px on desktop, 15px on tablet and 14px on mobile. Header presentation is
  scoped in `app/(auth)/login/login-header.module.css`.
- Login-scoped `--login-*` variables in `app/globals.css` provide solid navy
  `#060c14`, mint `#9aebe1`, off-white `#eef4fa` and muted `#aebacc` regardless
  of saved app theme preferences. Bind text explicitly to `--font-inter`.
- Desktop uses an approximately 56/44 split. Oversized Your money / A clearer
  picture copy and the homepage notebook, receipt, coffee and pen artwork occupy
  the left; Welcome to CashContour and the focused sign-in area occupy the right.
  Reuse `public/homepage/hero-still-life.png` without a preview panel.
- Below 1024px hide the promotional copy and artwork, center the sign-in area
  beneath the header, and keep both buttons full width with comfortable gutters.
  The header may wrap on narrow phones. Short screens scroll naturally.
- Continue with Google uses the existing shared Button and sign-in icon with
  scoped mint styling; Try demo is a navy button with a mint outline. Retain
  visible keyboard focus and restrained solid-color hover treatments.
  Match homepage button sizing: 64px height with 20px text on desktop, and
  52px height with 16px text below 1024px. Login buttons remain full width.
- OAuth errors appear as an inline alert above the buttons: Google sign-in could
  not complete, followed by Please try again. All visible copy omits trailing
  periods.
- CSS-only entrance motion fades content up 12px over 450ms with short staggered
  delays. Reduced motion disables it, and focus entering the page immediately
  reveals all content. Text and navigation remain readable without JavaScript.

### Setup and onboarding

- Real onboarding and `/dev/setup` share an open centered form, maximum width
  520px, outside the app shell. The header uses the actual CashContour SVG logo
  linked to `/`, at homepage responsive sizes. No artwork, marketing cards,
  additional navigation, footer or theme toggle is shown.
- Setup-scoped `--setup-*` variables in `app/globals.css` provide solid navy
  `#060c14`, mint `#9aebe1`, off-white `#eef4fa`, muted `#aebacc`, input fill
  `#0e1824` and border `#344252`, independent of saved app theme preferences.
  Bind Inter explicitly. Native select popups use a dark color scheme.
- First-time setup presents Set up your / workspace, A few details to make
  CashContour yours, Base currency, Account time zone and a checked Create
  starter categories option. The time-zone-only update presents Confirm your /
  time zone and Keep your financial day consistent across devices. The second
  heading line is mint; headings are 52px on desktop and 36px below 768px.
- Selects are 56px high on desktop and 48px below 1024px. Primary actions are
  full-width mint, matching homepage controls at 64px/20px on desktop and
  52px/16px below 1024px. Checkbox text has no surrounding card.
- Setup presentation copy omits trailing periods. Browser time-zone guidance
  remains visible. Errors are inline alerts above the fields; preview completion
  is a live status. The local preview adds a compact toolbar above the shared form.
- Keep natural scrolling, comfortable gutters and clear keyboard focus. There
  is no entrance animation; reduced motion disables hover transitions. Setup
  does not alter the saved app theme. The Settings time-zone control keeps its
  existing appearance and guidance.

### Public not-found page

- Unknown public URLs use the server-rendered root not-found page, outside the
  authenticated shell. Reuse the CashContour SVG brand and homepage responsive
  logo dimensions in a simple header linked to `/`.
- `app/not-found.module.css` scopes the fixed navy `#060c14`, mint `#9aebe1`,
  off-white `#eef4fa` and muted `#aebacc` variables independently of app theme
  preferences. Bind Inter explicitly, use solid fills and centered typography,
  and omit artwork, cards, extra navigation and a footer.
- Present a mint 404 numeral scaling from 160px to 280px, followed by Page not
  found, a short explanation and one Back to home link styled with the shared
  button primitive. The heading is 48px on desktop and 32px on mobile; the
  button matches homepage sizing at 64px/20px on desktop and 52px/16px below
  1024px. All copy omits trailing periods.
- Keep content immediately visible, allow natural scrolling on short screens,
  and preserve clear focus outlines. There is no entrance animation; reduced
  motion disables the button hover transition. Recovery links work without
  JavaScript.

### Public demo

- `/demo` reuses the app's sidebar shell, contextual bar, shared financial rows,
  summary and metric cards, form fields, filter disclosure, handling forms, and
  Insights presentation. The four sidebar destinations are Dashboard,
  Transactions, Planned items, and Insights, all under `/demo?view=...`.
- The contextual bar uses the fixed September 15, 2026 example date and selected
  demo workspace; it never starts the real account midnight-refresh watcher.
- Keep one compact banner directly below the contextual bar with `Demo · Sample
  data`, the example date, EUR/UTC, Reset demo, Create your account, and the theme
  toggle. Explain that edits last for the tab session and do not transfer.
- Dashboard and Insights use the same section headings, card composition, number
  hierarchy, icons, badges, empty states, charts, and responsive history tables
  as the account workspaces. Spending pace shows an amount per day with its
  comparison badge. Transactions uses the same 300px creation column at `xl`.
- Account identity, Sign out, Categories, Settings, template creation/editing,
  balance-adjustment management, and CSV controls stay hidden. Planned items
  uses a full-width shared list with demo monthly handling editors; its seeded
  templates remain fixed. Demo Total Balance keeps its existing four ranges.
- Disable editing and conflicting navigation while restoring or updating data.
  Reset remains available to recover a failed restore. Show request/validation
  errors and storage limitations inline; transient successes use the toaster.
- Homepage Get started has an adjacent outline Try demo action; login offers
  Try demo without signing in beneath its Google sign-in button.

### App shell

- Local development adds a separate Development sidebar group with Setup preview.
  It opens the standalone onboarding frame rather than placing setup in the app shell.
  A compact preview toolbar switches first-time/time-zone versions, shows an error,
  resets fictional selections and links back to the dashboard. Reuse the real setup
  presentation and fields; simulated completion is announced inline.

- Desktop uses the shadcn sidebar pattern with `SidebarProvider`, a full-height flush-left sidebar rail, and the page `main` element as the primary content container.
- Primary navigation lives in the sidebar.
- The sidebar header is one 72px-high row with 12px horizontal padding and 8px gaps, ordered Toggle navigation, CashContour symbol, and CashContour wordmark. The 36px toggle sits outside the dashboard branding link, whose accessible label is `CashContour home`. The symbol is 43.2px wide and the wordmark is up to 165.6px wide; their layout slots match the artwork widths without reserving extra logo space. The wordmark shrinks proportionally on narrow phones. Transparent light/dark SVGs live in `public/branding/` and switch with the existing theme class.
- The desktop sidebar is 288px wide. Its header toggle hides the whole sidebar, releases its width and adjacent gap to page content, and moves focus to the top-bar reopen button. Reopening navigation moves focus to the sidebar-header toggle. Hidden navigation cannot receive keyboard focus. The main content retains its left gutter when the sidebar is hidden, keeping the top bar within the viewport.
- Sidebar opening and closing use a 250ms ease-in-out transition. Desktop animates the sidebar width, panel slide and opacity, and the shell's gutter and adjacent gap together; the inner panel retains its full width so the branding and navigation do not squeeze during the transition. Mobile animates the drawer slide and backdrop opacity with the same timing. Reduced-motion preferences disable these transitions. Closed navigation becomes inert immediately, and focus handoffs do not scroll the page.
- Desktop sidebar nav items should use icon plus single-line labels, not secondary description text.
- Sidebar user identity shows the avatar and display name as one full-row account-menu trigger, with initials as the avatar fallback.
- The account menu opens above the profile row and contains Sign out. Settings remains visible as a footer navigation item directly below the profile row.
- Desktop sidebar user identity and Settings visually reuse the same row treatment as the primary nav links: matching spacing, icon box sizing, corner radius, and hover language.
- Import, Export, and Theme do not appear as sidebar items; they live in Settings.
- The desktop sidebar should sit flush against the left edge, span the full viewport height, and use square outer corners instead of an inset card treatment.
- Authenticated pages use a `h-18` contextual bar at the top of `main`, matching the 72px sidebar header height. The bar sits flush with the viewport top at every width; the app shell adds no top padding, including below the 1024px desktop breakpoint.
- The contextual bar uses three aligned regions: current page at the left edge, the account-time-zone current date centered, and days remaining before month end at the right edge. It refreshes server-rendered data when that account-local date crosses midnight.
- The contextual bar uses the sidebar background token and extends its bottom border through the main-content gutters, from the sidebar edge to the right viewport edge.
- Current-page labels reuse the app navigation labels; all three contextual-bar items use `text-xl`, foreground color, and semibold weight.
- Below `sm`, the contextual bar remains one line but uses compact text, an abbreviated day-and-month date, and a non-shrinking sidebar trigger so the full current-page label remains readable. From `sm` upward, it keeps the full date and `text-xl` treatment.
- The Transactions page relies on the contextual bar for its page title and begins directly with working controls; transient action feedback uses the global toaster and does not reserve page layout space. Do not repeat an `Entries` eyebrow, `Transactions` heading, introductory description, or summary cards for Selected Month, Visible Entries, and Current Filter.
- The Transactions workspace keeps Add Transaction in the left column. The Transactions list card in the right column contains its title, month picker, and advanced filter disclosure in its header. The month input and primary Apply action match the compact Monthly Snapshot controls. An adjacent outline Filter action opens an inline card containing type, category, and subcategory controls with Apply and Reset actions. Advanced-filter choices cascade so type limits categories and category limits subcategories; resetting advanced filters preserves the selected month.
- The Add Transaction card stays at content height, uses a title-only header, and presents one full-width field per row in this order: Date, Type, Amount, Category, Subcategory, Source, and Note.
- The Transactions list and Dashboard Recent transactions share the same title treatment, row surface, padding, and summary alignment. Transaction rows use the same visual language across both lists: semantic trending icons replace type badges, category labels use `text-sm`, and dates sit above `text-base` mono amounts colored with success or destructive tokens. List dates omit the year because the selected month already provides that context.
- Transaction and Dashboard Transactions & Plans summary rows keep the icon plus their primary/secondary text on the left and the date or planned day above the amount in a right-aligned stack at every width. Row actions and expanded workflows remain below this summary line.
- In the Transactions list, the secondary text beneath the category shows Subcategory, Source, and Note in that order. Join the available values with ` / `, omit the line when all values are empty, and let long text wrap. Dashboard Recent transactions keeps its optional subcategory line.
- Collapsed transaction rows expose only a `View/Edit` action. The expanded editor contains `Close/Cancel`, Delete, and Save changes; Save changes remains disabled until the current form differs from the stored transaction.
- The Categories workspace mirrors the Transactions layout: Add category stays at content height in the 300px left column, while one unified Categories list with type/status controls in its card header occupies the flexible right column. The compact type control offers All, Income, and Expense; the adjacent Filter disclosure offers Active or Inactive status, with Active as the default.
- Category rows use the same semantic trending icons as transaction rows. The category name is the primary label, all subcategory names appear on the optional secondary line separated by ` / `, and collapsed rows expose only `View/Edit`.
- An expanded category editor stages category and subcategory renames, additions, and removals until Save changes. It uses `Close/Cancel`, Archive for active categories or Restore for inactive categories, and keeps Save changes disabled until the staged values differ from the stored category.
- Inline editors and balance-adjustment disclosures open and close immediately through local client state, allow only one related workflow to be open, and shallowly synchronize their existing query parameters through the native history API. Keep real no-scroll hrefs as deep-link and progressive-enhancement fallbacks; normal page-to-page links retain standard scroll behavior.
- The Planned workspace follows the same responsive shell as Categories: a content-height 300px creation card in the left column and one unified Planned items list with compact controls in its card header in the flexible right column. On smaller screens the creation card stacks before the list workspace.
- Settings appears in the sidebar footer below the profile row. Its single page
  uses non-sticky anchor links to Account time zone, Import, Export, and Theme
  sections, all rendered together. Account time zone keeps the native styled
  select and one primary save action; Import keeps its explicit preview and
  confirmation workflow; Theme offers explicit Light and Dark choices. Setup
  uses the same time-zone control and explicitly asks the user to confirm the
  browser-suggested IANA time zone.
- The creation card switches between Add bill and Add income tabs, with Add bill selected by default. Only the selected vertical form renders, and new items are always Active. The list controls offer All, Bill, or Income plus an Active or Inactive status disclosure; All and Active are the defaults.
- Planned creation and expanded edit forms keep Name as the required template identity and include optional Source and Note fields for future generated transactions. Creation forms order fields as Name, Amount, Category, Subcategory, Source, Note, then due or expected day.
- Planned bills and planned income share the same list card and URL-backed filter state; their composite editor state expands locally and remains shallowly synchronized to the URL. Rows use the Categories/Transactions visual language: a destructive bill icon or success income icon, category with optional subcategory, and a right-aligned day/amount stack. Planned-item names, status labels, and active badges are omitted from collapsed rows. Collapsed rows expose only `View/Edit`; expanded editors provide `Close/Cancel`, Delete, Activate or Deactivate, and Save changes. In All views, bills appear before income, and the empty list state is `No planned items`.
- Main content should use the full available width inside the shell, with individual pages deciding their own internal width constraints where needed.

### Mobile behavior

- Below 1024px, mobile uses the same shadcn sidebar as an off-canvas drawer, with a preferred width of 288px capped at the viewport width minus 32px. Its header toggle closes the drawer; closed drawer contents cannot receive keyboard focus.
- The mobile drawer should also open edge-to-edge without outer padding or rounded outer corners.
- The contextual bar includes the sidebar trigger below 1024px and whenever the desktop sidebar is hidden so navigation can always be reopened. Toggle buttons expose their current state with `aria-expanded`.
- Keep actions reachable without requiring dense toolbars.
- Tables should degrade into stacked cards where needed.

### Dashboard composition

- Give each card group a semibold section label with a thin divider extending
  to the right. **Overview** contains Total Balance,
  Monthly Snapshot, and Monthly Spendings. **Outlook** contains Planning &
  Forecast and its Needs Attention panel. **Activity** contains Transactions &
  Plans. Use 28px between groups, 12px from each label to its first card, and
  16px between top-level cards in a group.
- Lead with the selected month and the net result. Place the title and period controls for Total Balance, Monthly Snapshot, and Monthly Spendings inside their respective cards.
- In Monthly Snapshot, place Income total, Expense total, and Projected net left—in that order—in one secondary metric row below Net left now and before the cash-flow chart. Mirror the Total Balance primary/secondary metric structure, use `gap-6` between secondary metrics, and render secondary values at `text-xl` so both lead cards align visually.
- Dashboard composition uses five distinct responsive rows: Total Balance with Monthly Snapshot (`md` two-column), Spending by category at full width, the six planning metrics, Needs Attention at full width, and Transactions & Plans. Planning metrics use one column below `1280px` and two equal columns from `1280px`, ordered as Forecast remaining spend | Safe to spend, Daily safe spend | Weekly safe spend, and Spending pace | Income realization. In Transactions & Plans, Recent Transactions occupies one column and a unified Planned Items card occupies two columns from `1280px`; below that breakpoint, both cards use separate full-width rows with Planned Items below Recent Transactions.
- Forecast remaining spend, Safe to spend, Daily safe spend, Weekly safe spend, Spending pace, and Income realization use the same compact label/value block with the icon vertically centered against that block and no descriptive helper below the amount. For the current selected month, Forecast remaining spend places a non-wrapping semantic confidence badge directly to the right of its label: success/green for High, warning/orange for Medium, and destructive/red for Low. Past and future selected months omit the confidence badge. Spending pace uses warning/orange above usual, success/green below usual, accent on pace, and outline when unavailable; above-usual historical-baseline context appears as a Needs Attention item instead of metric-card helper text. Income realization uses success at 100% or more, accent while the current month is incomplete, warning for an incomplete past month, and outline for future or unavailable states; its amount badge appears directly to the right of the Income realization label and shows actual received versus planned income.
- On narrow screens, a metric label and its intact non-wrapping badge may wrap onto separate lines to keep the card within the viewport. From `sm` upward, the label and badge remain together on one line.
- Use one Planning & Forecast card with an internal section title, six inset metric panels, and a full-width inset Needs Attention panel.
- Use one Transactions & Plans card with an internal section title and inset panels for Recent Transactions and Planned Items. The Planned Items card has one `/planned` View all action and keeps Planned Bills on the left and Planned Income on the right from `868px`; through `867px`, the sections stack with bills first. The two inner section headers have no bottom border. From `1024px` up to `1480px`, planned-item action forms give the date field the wider of two columns and move the submit action below them so native date controls remain readable; from `1480px`, all three controls share one row.
- The Needs Attention card uses a title-only header without supporting copy or a numeric count badge, and uses compact `p-3` content padding. Its signals use one column on small screens and two columns from `md`, allowing the six-item limit to form three rows; the empty state spans the full card width.
- The current-month above-usual Spending pace signal explains month-to-date actual variable spending versus the approximate amount at the existing historical daily pace for elapsed days including today. Its description includes the day, currency-formatted amounts, percentage above usual, usable historical-month count, and active planned-bill category exclusion. Keep the metric card compact and preserve the signal's warning styling, urgency order, and the six-item limit; no additional card or disclosure is added.
- Support the main number with income, expense, and ratio-based context derived from existing data.
- Vertically center summary-card icons against their paired label and value block.
- A line chart is acceptable in the lead dashboard card when it is directly grounded in real monthly data, such as day-by-day cumulative income and expense progress for the selected month.
- Spending by category uses a full-width hierarchical horizontal bar chart immediately before Planning & Forecast. Category totals share one scale, subcategories form stacked segments, and the chart shows every category with actual expenses for the selected month.
- Below `sm`, Dashboard charts extend into most of the card's horizontal padding and reserve less width for compact currency axes. Spending by category moves each category label and total above its bar so the plotted bars can use the full mobile card width; the desktop axis-and-total layout remains unchanged.
- In light mode, chart grid lines should read slightly darker than default border treatments so quantitative guides remain legible against bright card surfaces.
- Keep recent transactions visible and legible.
- Recent transaction rows use semantic icon and amount color as the income/expense indicator, omit the redundant type badge, and show the subcategory as the optional secondary line. If no subcategory exists, render no secondary text.
- Dashboard item containers inside Needs Attention, Recent Transactions, and both Planned Items sections use compact `p-3` padding.
- In Recent Transactions and both Planned Items sections, primary/secondary text and date-or-day/amount stacks use no internal vertical gap.
- The Payment date and Amount row and the Received date and Amount row use `pt-4`, matching the Planned Bills Link existing transaction form. Align Skip this month and Link transaction to the start of their rows. Place Link transaction below its picker.
- Do not invent analytics or charts that are not backed by real data.

### Insights composition

- Insights is a historical comparison workspace, not a second dashboard and
  not a category-management surface.
- Do not repeat a page title below the contextual app bar. Organize the workspace
  into three groups using the same section labels, dividers, and spacing as Dashboard.
  **Cash flow** contains Monthly result. **Spending habits** contains Income and
  spending consistency, Spending composition, and Category Spending Trends.
  **Changes over time** contains Drivers of change, Unusual months, and
  Year-over-year patterns. Keep the card headings inside their cards and retain
  a visually hidden `Insights` level-one heading for document structure.
- Place the Shared history period control in the Monthly result card header, followed by one
  compact, full-width line chart comparing monthly income and expenses. Keep the
  chart near 200px tall, show the result in its tooltip, and use an open, muted
  point plus `In progress` treatment for the current account-local month.
- Integrate Typical monthly result, Break-even gap, and Month outcomes as a
  compact footer inside the same card instead of separate metric cards. Tint
  the typical result cell with the third chart color and use the existing
  sign colors on its amount.
- The 3, 6, or 12-month History Period applies to Monthly result, Spending
  composition, Income and spending consistency, Unusual months, and Category
  Spending Trends. Keep the shared period picker in Monthly result. Keep card legends and totals where applicable. Drivers and Year-over-year retain their independent comparison controls and ranges.
- Use a full-width Spending composition card that remains
  visible without a category selection. Show the completed period's total
  expenses and every category with activity as a ranked horizontal-bar list.
  Keep category totals and percentage shares visible, mark archived categories,
  and use one neutral accent treatment rather than semantic success or warning
  colors.
- Income and spending consistency uses two responsive nested panels for Income and Spending, each
  showing a neutral variation badge, typical monthly amount, observed range,
  and middle-50% range, followed by compact negative-result context counts.
  Accent the typical amounts with the first chart color for income and the
  second for spending. Tint the negative-result context panel with the third
  chart color. Keep variation levels neutral.
  Unusual-month findings remain grouped by completed month with neutral labels,
  actual and typical amounts, and restrained Transactions links. Use a light
  primary tint on month headers. Use the third chart color, mixed with
  foreground for contrast, for a monthly-result finding's actual amount.
  Use primary text for other actual amounts.
- Place the Expense category control in the Category Spending Trends card header
  above its inset chart, metrics, and monthly history panels. It affects only the category trend, Typical month, This month,
  Compared with typical, and Monthly history. Category selection remains
  optional and does not filter the preceding account-wide sections.
- Follow Category Spending Trends with Drivers of change. Keep its
  1, 3, or 6-month comparison-length selector within the card. When
  month-to-month is selected, show a second compact selector containing
  consecutive pairs such as `August 2026 vs July 2026`; hide it for longer
  windows. Keep the selector labels visually hidden while retaining accessible
  names. Present the previous and recent date ranges, their average monthly
  expenses, and the signed average monthly change as a compact summary. Use a
  light primary tint for the recent period and match the signed change to the
  corresponding chart color when expenses moved. Use a
  zero-centered horizontal visualization for category changes between the two
  monthly averages. Distinguish increases from decreases with restrained
  chart-series colors rather than semantic success or destructive treatments.
- End with a full-width Year-over-year patterns card. Show the
  two trailing-year ranges, then three responsive panels for annual Income,
  Spending, and Result totals and changes. Emphasize the recent totals with
  the first, second, and third chart colors respectively. Present every changed category with
  a neutral zero-centered change bar, previous-to-recent annual totals, and
  outline Archived or Partial history badges where applicable. Percentage
  unavailability is neutral context, not a warning state.
- Present monthly context as a compact desktop table that becomes stacked cards
  on mobile. Money values remain mono and each month provides a restrained link
  to its filtered Transactions view.

## Component styling principles

### Buttons

- Use `components/ui/button.tsx`.
- Primary buttons are solid teal with floating elevation.
- Outline buttons use border plus card background.
- Icon-only actions use rounded square buttons, not circular chrome.

### Cards

- Use `components/ui/card.tsx`.
- Cards are translucent, lightly blurred, bordered, and elevated.
- In light mode, card and icon-container borders should read a touch stronger than default shadcn neutrals so they do not wash out against the pale surface stack.
- In signed-in workspaces, use the shared workspace card header for section and list titles. Use `text-xl` (20px) below `sm` and `text-2xl` (24px) from `sm` upward. Keep each section's pickers and filters inside its card. Picker groups sit below their title below `xl` (1280px). From `xl` upward, they may sit alongside the title when space permits.
- Groups use an outer card and lower-contrast inset cards without their own shadow or blur. In Settings, Account time zone, Import, and Export group related panels this way, and Theme contains its controls directly.

### Inputs, selects, and textareas

- Use `components/ui/input.tsx`, `components/ui/select.tsx`, and `components/ui/textarea.tsx`.
- Inputs and selects use `h-10`; default buttons use `h-9`, with `h-10` for prominent actions. Buttons beside an input or select use `h-10` and align with the field.
- Inputs use subtle inset highlight, soft border, and a 3px ring on focus.
- Date inputs keep the native calendar indicator at the right edge and ensure it follows the readable foreground treatment in both light and dark themes.
- Avoid browser-default form styling in page code.

### Badges

- Use badges for status, filter chips, and compact metadata.
- Semantic badges:
  - success for income and positive states
  - destructive for expense-heavy or negative states
  - outline for neutral metadata
  - accent for highlighted secondary context

### Empty states

- Use `components/ui/empty-state.tsx`.
- Empty states should include:
  - a clear title
  - one sentence of context when the title does not fully communicate the state
  - an action when the next step is obvious
- The dashboard Planned Bills handled state uses only the `All planned bills handled` title without supporting description text.
- Planned Bills and Planned Income headers use Reserved and Pending amount badges without item counts. Both amounts align with the left edge of their headings. The dashboard Planned Income list omits received and skipped items. Its handled empty state uses only the `All planned income handled` title.

### Tables and lists

- Desktop tables should use compact but legible row padding, muted headers, and a subtle hover background.
- Mobile should prefer stacked cards over forcing wide tables.
- Use badges and mono values to improve scannability.

### Overlays

- Sheets and dialogs should reuse the same surface language:
  - muted overlay
  - bordered card or panel
  - rounded corners
  - soft elevation

### Feedback

- Transient create, update, delete, link, skip, undo, and import outcomes use the global Sonner toaster.
- Success and error toasts appear at the top right below the contextual bar, use semantic theme tokens, and dismiss automatically while remaining manually dismissible.
- Persistent validation, setup errors, import mapping guidance, and workflow blockers remain inline near the controls they explain.
- Redirect-carried `success` and `error` parameters are temporary transport values and should be removed after their toast is shown without clearing unrelated view state.

## shadcn/ui usage guidelines

This project uses shadcn-style primitives with Tailwind and CSS variables. Reuse the shared components instead of hand-rolling one-off variants.

Preferred primitives:

- `Button`
- `Card`
- `Badge`
- `Input`
- `Select`
- `Textarea`
- `Progress`
- `EmptyState`

Guidelines:

- Extend primitives through variants or wrapper components before adding page-only style chains.
- Keep semantic meaning in component usage. Example: use `Badge` for type/status, not as a generic container.
- New pages should compose from the shell plus primitives, not bypass them with raw HTML styling.

## Color usage rules

- Primary teal is the only strong general-purpose UI accent.
- Additional restrained hues are allowed only for chart series where differentiation is functional.
- Success and destructive are semantic, not decorative.
- Keep surfaces neutral and let money figures carry emphasis.
- Do not introduce bright gradient-heavy widgets unless they support a real information hierarchy and stay consistent with the app shell.

## Do and do not

Do:

- prioritize monthly context, clarity, and trust
- keep actions obvious but visually restrained
- use mono numerals for important amounts
- preserve a compact rhythm while keeping sections easy to scan

Do not:

- build generic admin-dashboard chrome
- add fake widgets or unsupported analytics
- mix unrelated visual styles across pages
- hardcode new hex colors directly in components
