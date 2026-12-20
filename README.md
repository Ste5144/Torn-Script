# Torn-Script

Tampermonkey userscripts for Torn City (torn.com). All scripts are display-only: they never click, submit or change anything in the game. The one exception is the Recruitment Console, which can open, fill in and send a chat message, one tap per step (see its section). Where a script uses the Torn API it reads only data your own key allows, and the key is stored in Tampermonkey on your browser, never in this repository.

## Scripts

| Script | Runs on | API key | Install |
|---|---|---|---|
| Archer Mining Co Advisor | Company page (`companies.php`) | Limited | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-mining-advisor.user.js) |
| Flip Tracker | Item Market and Stock Market | Public | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-flip-tracker.user.js) |
| Stock Payout Calculator | Stock Market | Limited (reads your holdings; Public works with a fixed list) | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-stock-payout-calc.user.js) |
| Archer Console | Any Torn page; badges on the Auction House | Public | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-console.user.js) |
| Mission Mod Checker | Missions page (`page.php?sid=missions`) | None | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-mission-mod-checker.user.js) |
| High-Low Helper | Casino High-Low (`page.php?sid=highlow`) | None | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-highlow-helper.user.js) |
| Quick Mail | Any Torn page with player names | None | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-quick-mail.user.js) |
| Quick Mail Lite (PDA) | Any Torn page with player names | None | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-quick-mail-pda.user.js) |
| Recruitment Console | Company and job pages (`companies.php`, `jobs.php`, `joblist.php`) | Public (data server) + optional custom key (staff benchmark) | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-recruitment-console.user.js) |
| Recruitment Console (PDA) | Same pages, phone layout | Same as above | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-recruitment-console-pda.user.js) |
| War Board | Faction pages (`factions.php`) | Public (+ FFScouter key) | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-war-board.user.js) |
| Bazaar Scalper | Any player's bazaar (`bazaar.php`); Deals tab also on the Item Market | Public | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-bazaar-scalper.user.js) |
| Sell Advisor | Your bazaar's Add items page; panel on Items and Bazaar | Limited | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-sell-advisor.user.js) |
| CT Navigator | Christmas Town (`christmas_town.php`) | None | [Install](https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-ct-navigator.user.js) |

## Installing

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Click the script's **Install** link above. Tampermonkey opens an install page; press **Install**.
3. Updates arrive automatically. Tampermonkey checks once a day; to check now, open the Tampermonkey dashboard and choose **Check for userscript updates**.

If you installed a script before it was on GitHub, remove the old copy first so you do not run two versions.

## Archer Mining Co Advisor

A panel on the company page (green advisor button, bottom right, named after your company) with four tabs:

- **Allocation**: total effectiveness (EE) of every employee in every Mining Corporation role, the same figures TornStats shows. Fills Sales Executive and Secretary first, as these are the roles that earn; support roles need 90+ working-stats EE; Mill Operator takes the rest. Site Manager and Safety Inspector are locked by default. Suggested moves are grouped into changes that can be made on their own.
- **Staff health**: EE breakdown (working stats, settled-in, merits, education, management, addiction, inactivity), flags, and a 30-day trend built from your daily refreshes.
- **Setup**: Torn's income and stock figures, a best-guess demand model for ads, Mill Operator count and price, a daily log, and the role structure of the top mines.
- **Settings**: Limited API key, role weights and locks, minimum gain, and model values.

Make role changes in small steps and check the next day's income before making more.

### Versions

| Version | Date | Change |
|---|---|---|
| 2.8.0 | 19 Dec 2026 | Easier to read: **This week** tile with weekly income against your company's target (Settings) and a countdown to the Sunday star check; passing rule checks fold into one green line (failures stay in view); Next move and Last change merged into one coloured box (green do this, amber hold, red act now) with long text under **more**; 14-day trend lines on Stock, Sold and Profit tiles; tabs on one scrolling row; bigger buttons; phone layout. Storage cap and weekly target set per company in Settings. |
| 2.7.0 | 19 Dec 2026 | Speaks to whoever uses it, for their own company: greets you by name (read from your key), names your company, button shows the company name. Weekly owner summary only shows when the Owner setting is someone other than you (so it shows for the director of Archer Mining Co reporting to SterlingArcher, and hides on SterlingArcher's own company). Daily update time shown in your local time. Weekly summary signed with your name. |
| 2.6.0 | 19 Dec 2026 | History kept per company: a new company starts clean, and days before **Director here since** (Settings; Blood Salts defaults to 9 Dec 2026, other companies to none) are archived, so Blood Salts and Archer Mining Co figures never mix. Storage cap per company (Blood Salts 30,000 t). Archer's seed log only used for Archer Mining Co. Stock trend uses the new setup's own day after a change (was falling back to older setups, showing stock rising when it fell). Profit worked out from today's wages is marked ≈ until Torn's records are pasted. Panel title shows the company's name. Owner summary hidden when Owner is blank. |
| 2.5.6 | 8 Dec 2026 | Flags a Production Foreman, Mine Engineer or Electrician who is inactive (3+ days or inactivity -20 or worse) or under 100 EE, and names the best active Mill Operator to swap in. When stock is running out, that swap is now suggested before cutting a Sales Executive. |
| 2.5.5 | 27 Nov 2026 | New setting **Add a Sales Executive above (days of stock)**, default **60** (was a fixed 25), so a balanced setup is left alone instead of cycling to sell down spare stock. **Act when stock runs out within (days)** (default 14) is now in Settings too. Guide and hold messages show the current values. |
| 2.5.4 | 26 Nov 2026 | Fixes a wrong "add a Sales Executive" right after a role change. A change made since the last daily run now gives a Hold (3 days) naming the old and new setup. Each day keeps the setup that actually ran at 18:10 TCT, so a later change that day isn't credited with its results. The advisor never adds a seller on the model's estimate alone: with too little logged history it says Hold and suggests importing records. |
| 2.5.3 | 26 Nov 2026 | A "hold" now still names the planned move (e.g. who goes to Mine Engineer next). The first logged day on a new device or browser is no longer mistaken for a setup change, which had caused a false hold with no name. |
| 2.5.2 | 26 Nov 2026 | When stock is running out and the Mine Engineer is empty with 5+ Sales Executives, the advice is now to move the **weakest Sales Executive** to Mine Engineer (same stats, keeps every Mill Operator, brings sales and production close to balance in one move) instead of taking a Mill Operator. |
| 2.5.1 | 25 Nov 2026 | Owner report is now **weekly**: the Today tab shows it as a due step on Sundays (TCT) or 7 days after the last copy, otherwise a one-line "next due" with a Copy now button. The summary adds the week's averages (sold, made, income, profit), stock at the start of the week vs now, and every setup used that week. |
| 2.5.0 | 25 Nov 2026 | **Simple mode** (default): tabs are Today, Trains, Guide and Settings. Today shows one instruction (what to do today), only the house rules that need fixing, the Copy summary button for the owner, a trains reminder at 15+ trains, and history import tucked away for day one. Settings → Show advanced tools brings back the full Briefing, Allocation, Role mix, Staff health and Setup. An empty Mine Engineer is only flagged as a problem when stock will run out within 14 days (otherwise it's the normal selling phase of the cycle). |
| 2.4.1 | 25 Nov 2026 | Production warnings wait 2 days after a setup change (unless stock is under 5 days), so the advisor doesn't stack a second fix before the first shows. Guide explains the Sales Executive / Mine Engineer cycle step by step. |
| 2.4.0 | 25 Nov 2026 | Handover edition. New **Guide** tab (opens first until a key is saved): setup, daily routine, house rules, hiring, what each tab does, glossary. **House rule checks** in the Briefing: price, ad budget, Mine Engineer, empty staff slots, company bank vs the 7-day floor (and how much can be withdrawn), agreed fixed wages (default `scorp=0`), and whether the director holds full **TCP** and **TGP** blocks (reads the director's stocks with the same Limited key). **Copy summary** button: a plain-text daily report for the owner to paste into Torn mail. **Owner watch mode**: set a company ID in Settings; when the key isn't the director's, the panel shows the company's public figures (income, customers, staff, roles, inactive staff, director changes), logs them daily and raises alerts. Friendlier API error messages. Stock runway now uses the days since the last setup change. Also runs on joblist.php. |
| 2.3.0 | 22 Nov 2026 | Built for opening every other day: stock runway uses the stock change between logged days when yesterday is missing; the 3-day hold after a setup change counts calendar days, not opened days; production warning now fires at 14 days of stock (was 10); a "hire a stronger Mill Operator" suggestion states the most extra wage worth paying (the income lost per day once stock runs out). |
| 2.2.1 | 19 Nov 2026 | Tonnes made now worked out from the API (stock today − stock yesterday + sold), because Torn reports 0 for it. Runway, Role mix and Results by setup no longer need pasted records to show production. |
| 2.2.0 | 19 Nov 2026 | New **Briefing** tab (opens first): recommended next move from stock runway and the role-mix model (add a Sales Executive at 25+ days of stock, cut one under 10, otherwise hold), verdict on the last setup change after 3 logged days, results grouped by setup, daily cost jumps and staff paid above the wage formula (default 20x highest working stat, set in Settings). Paste Torn's Stock records and Company records to fill in history. |
| 2.1.0 | 19 Nov 2026 | New **Role mix** tab: re-runs the allocation for 3 to 6 Sales Executives and shows tonnes made vs demand, income while stock lasts and steady income. Production now uses Mill Operator EE and the Mine Engineer instead of a flat 920 t per MO; demand rises with Sales Executive EE. Stock runway banner (days to empty or to the 40,000 t cap). New **Trains** tab: who gains most EE per company train. |
| 2.0.3 | 11 Nov 2026 | Only suggests a change if it adds at least 5 EE to Sales Executive + Secretary (minimum gain 50 weighted); smaller gains are within estimate error. |
| 2.0.2 | 8 Nov 2026 | Total EE no longer counts the Site Manager's management boost, which only applies to underperformers and was inflating some people's scores in other roles. |
| 2.0.1 | 7 Nov 2026 | Moved to GitHub with automatic updates. |
| 2.0.0 | 7 Nov 2026 | Allocation scores total EE and fills Sales Executive and Secretary first. |
| 1.x | 6 Nov 2026 | First versions (working-stats allocation; superseded). |

## Flip Tracker

A panel on the Item Market and Stock Market pages (green **Flip tracker** button, bottom left) for holding items to sell later:

- **Funding sources**: each stock block you could sell, its live value and yield, and how much an item must rise over your hold period to beat keeping the block (after the 5% market tax and 0.1% stock fee).
- **Watchlist**: lowest item market price and market value, 7-day and 30-day change, 12-month low and high (chart readings plus your own snapshots), a Cheap/Fair/Dear signal, net upside to the pre-crash price and to the 12-month high, and your positions with profit after tax.
- Takes one snapshot a day automatically when a page loads; **Copy CSV** exports the history. Edit `WATCHLIST` and `HISTORY` at the top of the script to change items.

| Version | Date | Change |
|---|---|---|
| 1.2.3 | 19 Nov 2026 | Backup block list matches holdings at 19 Nov (TMI, PTS, MCS, CBD, THS, TCT added). |
| 1.2.2 | 8 Nov 2026 | Version number shown in the panel title and button tooltip. |
| 1.2.1 | 8 Nov 2026 | Amounts show b for billions and m for millions. |
| 1.2.0 | 8 Nov 2026 | Funding table uses the holdings the Stock Payout Calculator detected. |
| 1.1.4 | 8 Nov 2026 | PTS removed (sold). |
| 1.1.3 | 8 Nov 2026 | Funding table matches holdings at 8 Nov (HRG added, sold blocks removed). |
| 1.1.2 | 7 Nov 2026 | Moved to GitHub with automatic updates. |
| 1.1.1 | 6 Nov 2026 | Rockstar Rudolph and Erotic DVD baselines. |
| 1.1.0 | 6 Nov 2026 | 12-month baselines, signal and upside columns. |
| 1.0.x | 6 Nov 2026 | First version; panel moved left; text contrast fixed. |

## Stock Payout Calculator

A panel on the Stock Market page (blue **Stock payouts** button, bottom left, above the Flip tracker button) that values every benefit block:

- Choose a period from 7 days to 12 months; every figure recalculates.
- Item payouts are valued at the live lowest listing or market value, optionally less the 5% tax. Points use the points market; energy uses the cheapest Red Cow ÷ 25; nerve and happiness use values you set.
- Shows block value, value per payout, payouts in the period, income, yield per year, what the sale money would earn at your chosen alternative return, and a Keep or Sell candidate verdict.
- Click a column heading to sort. Untick a row to hide it and leave it out of the totals; **Show hidden** brings unticked rows back so you can tick them again; **Tick all** and **Untick all** reset the selection. With a Limited key it reads your holdings and builds the block list itself; with a Public key it uses the fixed `BLOCKS` list at the top of the script. The Flip Tracker's funding table uses the same detected holdings.

| Version | Date | Change |
|---|---|---|
| 1.4.0 | 19 Nov 2026 | Limited key stored in Tampermonkey instead of the page's storage, where other scripts on torn.com could read it (moved automatically; Torn PDA without Tampermonkey storage keeps the old behaviour). Backup block list matches holdings at 19 Nov. |
| 1.3.2 | 8 Nov 2026 | Version number shown in the panel title and button tooltip. |
| 1.3.1 | 8 Nov 2026 | Amounts show b for billions, m for millions, k for thousands. |
| 1.3.0 | 8 Nov 2026 | Detects your holdings from the API with a Limited key (falls back to the fixed list). Hidden rows keyed by block, not row number. |
| 1.2.1 | 8 Nov 2026 | PTS removed (sold). |
| 1.2.0 | 8 Nov 2026 | Blocks match holdings at 8 Nov (HRG added, sold blocks removed); $/property input for HRG. Hidden-row ticks reset. |
| 1.1.0 | 7 Nov 2026 | Unticked rows hide; Show hidden, Tick all and Untick all. |
| 1.0.1 | 7 Nov 2026 | First version, on GitHub with automatic updates. |

## Archer Console

A weapon and auction dashboard (purple **Archer Console** button, bottom left, or Alt+A) on any Torn page. Uses only the official Torn API with a Public key; nothing is sent anywhere else. Works in Torn PDA.

- **Auction history**: completed auction sales (`market/{id}/auctionhouse`), cached in your browser, with Swervelord-style filters and summary prices.
- **Ceiling bid**: enter an item's stats; the 15 closest past sales (same item and main bonus, weighted by bonus %, damage, accuracy, rarity and age) give Great (lower quarter), Fair (median) and Ceiling (upper quarter).
- **Import live**: paste rows from the Swervelord live floor; they are saved and merged with earlier pastes until each auction ends, ranked by index with fair and ceiling prices. Bids seen on Torn's Auction House page fill in the Bid column and a deal grade.
- **Item market**: live listings by weapon and bonus, value per dollar, a star for listings nothing else beats, and a Deal grade against auction history (Deals only filter).
- **Ranking**: Index = 100 × damage factor × bonus multiplier (100 = a 70-damage weapon with no damage bonus). Damage compounds about 2.3% per point (mug's guide: 10 points ≈ 25%). Armour assumed to absorb 50% (guide: about 1% per armour point). Bonus tags show mug's damage tier and whether the roll is low or high for its colour.
- **Mods**: weapon mod credit ranges with a price checker.
- **Bunker floor**: what a ranked-war item is worth traded in at Big Al's Bunker. Bunker Bucks (rifle/shotgun 10, pistol/SMG 4, melee 6, MG/HA 14, armour 12; ×3 orange, ×4.5 orange with two bonuses, ×9 red, ×13.5 red with two) × the best cache price per Bunker Buck on the item market, after the market fee. Listings and bids below it are flagged.
- **Auction House badges** (`amarket.php`): each listing shows its current bid against comparable sales. A grade needs at least 5 comparable sales and is only given in the auction's last hour; earlier, the badge shows how high to bid. Great and Good listings get a green outline. Badge colours: solid = graded in the last hour; dashed teal/blue/amber/red = not ending yet, coloured by where the current bid sits (great-buy range, below fair, above fair, over ceiling); purple = too few comparable sales; grey = no history. Live auction stats are read from the page because the API does not serve live auctions. A profit line shows what the item is worth to resell (comparable sales less a resale fee, default 5%) and to trade in for Bunker Bucks, the profit at the current bid, and the max bid for your wanted margin (default 10%); a gold outline marks auctions currently under either max bid.

| Version | Date | Change |
|---|---|---|
| 1.11.1 | 22 Nov 2026 | Auction history tab showed only old sales when more than 2,000 matched (the cache loads oldest first and the table was cut before sorting). It now keeps the newest 2,000 and says so. Prices and badges were not affected. |
| 1.11.0 | 22 Nov 2026 | Comparables: same rarity and main bonus within 5 points first, loosened only when fewer than 5 match (labelled "loose match"); fewer than 5 sales of the same rarity is not graded. Wide price range (ceiling more than double the Great price) shows purple with a warning, and resale is not used. Box layout: top line is the max bid (best of resale and Bunker at your profit wanted), current bid, headroom and time left; verdict second; figures and profit detail under a Details toggle. Auctions under 30 s are greyed out. Bunker unlocked is now the default. |
| 1.10.2 | 22 Nov 2026 | Removed the "Capture auction page" troubleshooting button from the Auction House. |
| 1.10.1 | 22 Nov 2026 | Swervelord requests are sent without cookies, so your Swervelord login is never attached (the archive needs no login). |
| 1.10.0 | 22 Nov 2026 | Swervelord's sale archive added as a second history source (read-only, no key): 6 pages (300 sales) per item on first sight, then 1 page per hourly top-up, filtered to the exact item and de-duplicated against Torn API sales. Gentle rate (1 call per 1.5 s, only items on screen). Settings tick box "Also use Swervelord sale history". Tampermonkey asks once to allow swervelord.dev. |
| 1.9.0 | 22 Nov 2026 | Auction page loads history by itself: on first sight of an item it pulls 5 pages of sales, then tops up at most once an hour per item, and the boxes update without clicking. Boxes say "Loading auction history…" while it runs, ask for the Public key if none is set, and show the API error if a fetch fails. |
| 1.8.1 | 22 Nov 2026 | Armour auctions read from the page now use the armour value (not damage), drop the weapon index and get the armour Bunker value (12 BB). Previously this only worked when the API supplied the listing. |
| 1.8.0 | 22 Nov 2026 | Green (Great/Good) badges now also need the price to meet your profit wanted (default 10%) on resale or Bunker trade-in. Below fair but short of the margin shows amber, labelled "Great/Good vs fair, but under your 10% profit". Settings tick box "Green only when price meets profit wanted" (on by default) switches back to the old grading. |
| 1.7.0 | 14 Nov 2026 | Auction badges add a profit check: resale value (median or lower-quarter comparable sale, less resale fee) and Bunker Buck trade-in value, profit at the current bid, and the max bid for your wanted margin (default 10%). Auctions currently under either max bid get a gold outline. Settings: resale fee, profit wanted, resale price basis. |
| 1.6.0 | 8 Nov 2026 | Big Al's Bunker trade-in floor: Bunker Bucks per item (type, colour, one or two bonuses) × best cache value per BB from live item market prices after fee. Shown on Auction House badges, Item market, Import live and Ceiling bid; bids or listings under the floor are flagged. Settings: Bunker unlocked, market fee, cache prices. |
| 1.5.0 | 8 Nov 2026 | Import live keeps a saved list: pastes merge (duplicates replaced), end times become countdowns, ended auctions drop off; current bids seen on the Auction House fill the Bid column so saved rows get a deal grade. |
| 1.4.3 | 8 Nov 2026 | Auction badges coloured again: dashed colours for auctions not ending yet (by where the current bid sits), purple for too little history; solid colours and green outline still only in the last hour. |
| 1.4.2 | 8 Nov 2026 | Bonus tier tags judge each bonus by its own roll, not the weapon's colour (a second bonus on an orange weapon can be a yellow roll). |
| 1.4.1 | 8 Nov 2026 | Moved to GitHub with automatic updates. |
| 1.4.0 | 8 Nov 2026 | Auction badges need 5 comparable sales and only grade in the last hour; badge text no longer misread as listing data. |
| 1.3.x | 8 Nov 2026 | mug's guide damage rule and bonus tier tags; price bands from all comparables equally; bonus % read correctly from the page. |
| 1.3.0 | 8 Nov 2026 | Detects your holdings from the API with a Limited key (falls back to the fixed list). Hidden rows keyed by block, not row number. |
| 1.2.1 | 8 Nov 2026 | PTS removed (sold). |
| 1.2.0 | 8 Nov 2026 | Auction House badges. |
| 1.1.x | 8 Nov 2026 | Item market deal grades; text contrast fixed. |
| 1.0.0 | 8 Nov 2026 | First version. |

## Mission Mod Checker

Badges each weapon mod reward on the missions page with a grade against known credit ranges (special-offer and normal price), whether it fits your weapon types, its bonus, and the cash value of the credits at the page's median credit value. A panel (top right) has a manual checker and settings.

| Version | Date | Change |
|---|---|---|
| 1.0.4 | 14 Nov 2026 | Recognises Torn's names "Extra Magazine" (sheet: Extra Clip), "Extended/High Capacity Magazine"; no longer reads its own badge text, which caused wrong names (e.g. Extra Magazine shown as Adjustable Trigger). |
| 1.0.3 | 8 Nov 2026 | Moved to GitHub with automatic updates. |
| 1.0.2 | 7 Nov 2026 | Runs on `page.php?sid=missions`; panel moved to the top right. |
| 1.0.0 | 7 Nov 2026 | First version. |

## High-Low Helper

A panel on the casino's High-Low page that reads the dealer card and your card as they are dealt and tracks every card out of the deck. It never presses Higher, Lower or Cash In.

- **Guess**: the best pick against the dealer card and its win chance, worked out from the cards still in the deck.
- **Collect or continue**: after a win, the value of carrying on (averaged over every card the next dealer card could be) against banking the pot. At a 25% modifier this is about ×0.90, so it nearly always says collect.
- **Chance modifier**: read from the page's "Current modifier" figure.
- **Outcome log**: every round and game, exported as CSV. A loss or a Cash In is logged automatically, checked against Torn's "wins in a row" count (a draw carries on). The Collected and Took 50% buttons are there as a backup. Enter your bet so each game shows a profit.
- A game in progress survives a page reload or script update (for 30 minutes). **New game** picks up a dealer card already showing.

| Version | Date | Change |
|---|---|---|
| 6.3.0 | 8 Nov 2026 | Wins and losses checked against Torn's own "wins in a row" count, so a missed button press no longer turns a loss into a win. Cash In is logged automatically, with the payout taken from the pot. |
| 6.2.1 | 8 Nov 2026 | A draw no longer ends the game: it is treated as a push and the deck carries on. Ties setting removed. |
| 6.2.0 | 8 Nov 2026 | Moved to GitHub with automatic updates. Game in progress kept across reloads; New game reads the card on the table; chance modifier read from the page. |
| 6.1.0 | 8 Nov 2026 | Reads cards correctly now Torn flips them between two faces (the hidden face can hold the previous card). |
| 6.0.x | 11 Oct 2026 | Automatic card reading; records which button you pressed. |
| 5.x | 11 Oct 2026 | Outcome log and CSV export. |
| 1.0 to 4.0 | 11 Oct 2026 | First versions: odds, deck tracking, collect advice. |

## Quick Mail

Adds a small mail icon (✉) after player names across Torn. Clicking it opens Torn's compose page for that player in a new tab and fills in the subject and message set at the top of the script (`SUBJECT`, `IMAGE_URL`, `FOOTER`). You check it and press **Send** yourself; the script never sends or clicks anything. Composing a mail any other way is left untouched.

- **Grey** icon: not mailed from this browser. **Green**: mailed before; hover for the date.
- **Shift+click** an icon to clear that player's mailed mark.
- The mailed log is stored in your browser only, so it doesn't carry across devices.
- Icons are skipped in chat and on avatar pictures; names shown as honor bars get an icon.

| Version | Date | Change |
|---|---|---|
| 1.1.1 | 17 Nov 2026 | Recruitment image now hosted in this repo (`images/`) instead of Imgur, which is blocked in some countries. |
| 1.1.0 | 16 Nov 2026 | Pre-fills the subject and message (recruitment image) when you open compose from the icon. Falls back to copy buttons if the fields can't be found. |
| 1.0.1 | 16 Nov 2026 | Icons also show on names drawn as honor bar images; avatars still skipped. |
| 1.0.0 | 16 Nov 2026 | First version. |

## Quick Mail Lite (PDA)

A cut-down Quick Mail (about 9 KB) for pasting into Torn PDA, with a candidate finder. Same ✉ icon after player names and the same pre-filled subject and recruitment image (`SUBJECT`, `IMAGE`, `FOOTER` at the top). Opens compose in the same tab, which suits PDA. Icon turns green once you have mailed that player from this device. If the fields can't be found, a box shows the image link to copy. Never sends or clicks anything.

**Find candidates** (on the gold badge, top left): checks every player linked on the page you're viewing through the Torn API (public profile: job, level, last action) and lists those not in a company, level 10+ and active in the last 24 hours (`MIN_LEVEL`, `MAX_IDLE_H`). Each row has a ✉ button. Up to 90 players per tap, one request every 0.7 s, results cached for 6 hours. Best used on a user search, an online list or a faction member list. Key: Torn PDA supplies its own key automatically; in a browser, the panel asks for a Public key (stored on that device only). Working stats are private, so ask candidates for theirs.

Torn PDA does not auto-update: paste the new code from the Install link after each change. Don't run it alongside full Quick Mail, or you'll get two icons.

| Version | Date | Change |
|---|---|---|
| 1.1.1 | 15 Dec 2026 | Bigger, spaced-out badge buttons for phones (a tap on Find candidates was hitting close); no pop-up boxes, which PDA can block: key entry and messages now show in the panel. |
| 1.1.0 | 15 Dec 2026 | Find candidates panel: lists players on the page who are not in a company, level 10+, active in the last 24 h, each with a ✉ button. |
| 1.0.2 | 15 Dec 2026 | Status badge moved to the top left so PDA's toolbars don't cover it. |
| 1.0.1 | 15 Dec 2026 | Waits for the page if PDA injects early; narrower chat filter; small status badge (bottom left) showing how many icons were added. |
| 1.0.0 | 15 Dec 2026 | First version. |

## Recruitment Console

A modified version of BBSmalls' [Employee Recruitment Console](https://greasyfork.org/scripts/599365), hosted here with his agreement. It lists players with 5,000+ total working stats who are unemployed or in a city job, from a candidate database BBSmalls runs at bluefoxenterprises.net, and helps you message them. Teal **⛏ Recruit** button, bottom left.

- **Candidates**: search, Unemployed and City job filters, badges, last active, last messaged. **✕** hides a player for good.
- **Staff benchmark** (optional): a custom Torn API key with company employees access loads your staff's working stats and shows each candidate against your weakest employee (**vs weakest**, and a **Beats weakest** filter). That key stays in your browser and only goes to api.torn.com.
- **Chat**: one tap per action. **Chat** opens Torn's chat, **Paste** fills in your template, **Send** presses Enter once, **Close** closes it. Players who don't talk to strangers are detected and hidden.
- **Templates**: placeholders `{name}` and `{stats}`, with a live preview.

Not display-only. Each tap does a single action on the page you are viewing, which is within Torn's "one click = one action" rule; don't change it so one tap does more.

**Data server key**: the candidate list needs a **Public** key connected to bluefoxenterprises.net, a third-party server. That server does not support HTTPS, so you must tick **Allow HTTP fallback**, and the key is then sent unencrypted. Use a dedicated Public key, never a Limited or Full one. **Opt in** (off by default) lets the server store your key and use it to help build the shared list.

Use the desktop version in Tampermonkey or the PDA version on your phone, not both on one device. Torn PDA does not auto-update: paste the new code from the Install link after each change.

| Version | Date | Change |
|---|---|---|
| PDA 3.3.3 | 15 Dec 2026 | Console moved to the browser's top layer, so Torn's chat window can no longer cover it. While the console drives a chat, the chat box is set to show no keyboard even if Torn puts the cursor in it; tap the chat box yourself to type. Normal keyboard restored on Close. |
| PDA 3.3.2 | 15 Dec 2026 | Closes the phone keyboard after Chat, Paste and Send if Torn puts the cursor in the chat box. Version number shown on the chat bar and at the bottom of Settings. |
| PDA 3.3.1 | 15 Dec 2026 | Phone keyboard no longer pushes Torn's chat over the console: Paste and Send don't put the cursor in the chat box, the console sits on the top layer, and it follows the visible area when a keyboard is open. |
| 3.2.1 / PDA 3.3.0 | 15 Dec 2026 | First version on GitHub. PDA edition: full-screen panel sized for 390px, candidate cards with large buttons, sort menu, and a bar at the top or bottom of the screen during a chat so Torn's chat window stays visible. |
| 3.2.0 | 11 Dec 2026 | Compact layout under 470px; opt-in to key storage saved in Settings. |
| 3.1.2 | 11 Dec 2026 | Detects and closes chats with players who don't talk to strangers. |
| 3.1.1 | 11 Dec 2026 | Send button restored (one Enter press per tap, checks the message went). |
| 3.1.0 | 11 Dec 2026 | New layout matching Archer Mining Co Advisor: tabs, summary tiles, live search, template preview. |
| 3.0.0 | 11 Dec 2026 | HTTPS first, key storage off by default, server text escaped, staff benchmark, Hide button, `{name}` and `{stats}` placeholders. Based on BBSmalls' v2.43.32. |

## War Board

A floating panel on faction pages listing the enemy faction's members, with live hospital countdowns. Enemies already out are shown first, then everyone in hospital in order of who comes out soonest. Each row has a red **Attack** button that opens that player's attack page (opens in a new tab; same tab is an option in ⚙).

- **📢 Next 3 to chat** builds one message with the next targets, their release time (countdown and TCT clock time) and attack links. Click into faction chat first and the message is placed in the chat box; you press **Enter** yourself. If the chat box can't be found, the message is copied so you can paste it.
- **⚙ settings:** Public API key, enemy faction ID (leave blank and it uses your faction's current ranked war opponent from the API; type an ID to override), targets per message, an "only out within N minutes" filter, and whether to list enemies already out.
- Countdowns also replace the **Hospital** text in the page's own member list (faction profile and war pages) for the enemy faction. Turn this off in ⚙ if another script already does it.
- Countdowns turn orange in the last two minutes.
- **FFScouter estimates:** each target shows a fair-fight badge (green up to 2.5, amber up to 3.5, red above) and an estimated battle-stat total, from [FFScouter](https://ffscouter.com)'s free API. Needs a Torn key you have registered at ffscouter.com (the one you use for FF Scouter V2): put it in ⚙ under **FFScouter key**, or leave that blank if your War Board API key is the registered one. One bulk request every 5 minutes, or when new enemies appear. Fair fight is relative to you, so the chat message shares the stat estimate, not your FF.
- **⇅** re-orders the page's own enemy list by hospital time: enemies already out first, then soonest out, then travelling/jailed. Click again to go back to Torn's order. The button turns green while sorting is on.
- **Online dot** before each name: green online, yellow idle, grey offline (hover for last action). Also added to the chat message.
- **★ Watch list:** click the star next to a target. You get a beep, a browser notification and an on-screen notice when they are about to come out (10 s before by default) or are released early.
- **Chain bar:** shows your faction's chain count and timer. Below 60 s (adjustable) it flashes, beeps and offers the best target that is out right now.
- **Hide hard targets:** option in ⚙ to hide anyone above fair fight 3.5.
- **Travelling / abroad** list under the targets, with destination and, if the script saw them leave, the time they left.
- **Called targets:** targets you have posted to chat are dimmed with 📢 and skipped by the next post for 3 minutes (adjustable), or until they are hit again.
- **▲ fewer / more ▼** under the list changes how many targets show before scrolling (3 at a time); set an exact number in ⚙.
- **Drag** the title bar to move the panel; it remembers its position. Double-click the title bar to reset it to the bottom right.
- Refreshes from the API every 15 seconds while the panel is open, and early (at most every 4 seconds) when the page's live status changes or a timer runs out. If the page shows an enemy back in hospital before the API has the new time, they show as **Hosp…** rather than OUT.

- **Stat estimate in chat** is on by default and can be turned off in ⚙. FFScouter states that estimates from its free API may be used and shared by anyone, free of charge.
- **One caller per war works best.** The "called" list is kept on your own screen only, so if several people post, they may post the same targets. Agree in the faction who posts.
- Built for desktop browsers with Tampermonkey; Torn PDA on mobile may not support everything it uses.

### Data and API key

| | |
|---|---|
| Key access level | **Public** is all War Board needs from Torn. For FFScouter, use the key you registered there (FFScouter recommends a Custom key). |
| Key storage | Saved in Tampermonkey in your own browser, never in this repository. The Torn API key is sent only to `api.torn.com`; the FFScouter key only to `ffscouter.com`. |
| Data read | Your faction's current ranked war and chain; the enemy faction's member list (names, levels, status, hospital times, last action). |
| Data stored | Your settings, starred players and panel position, in Tampermonkey on your browser. Nothing is stored on any server. |
| Data shared | With FFScouter estimates on (default): your FFScouter key and the enemy player IDs are sent to ffscouter.com to get estimates; turn **FFScouter estimates** off in ⚙ to stop this. Nothing else is sent anywhere. The chat message is only what you choose to post. |
| Purpose | Showing hospital timers and helping you pick and call targets during wars. |

| Version | Date | Change |
|---|---|---|
| 2.0 | 21 Nov 2026 | Switched from BSP to **FFScouter**: fair-fight badge and stat estimate from FFScouter's API; hide-above-FF-3.5 option; stat estimate in chat. BSP reading and the "your battle stats" setting removed. |
| 1.11 | 20 Nov 2026 | Ready to share: BSP figures left out of the chat message unless you turn them on; BSP cache lookup limited to BSP's own entries; README lists what data and API access the script uses. |
| 1.10 | 20 Nov 2026 | Choose how many targets show before scrolling: ▲ fewer / more ▼ buttons under the list, or a number in ⚙ (0 = fit the screen). Default 12. |
| 1.9 | 20 Nov 2026 | Compact one-line rows (about three times as many targets visible), green edge on targets that are out, gold tint on ★ targets, travellers list collapsed behind a click. |
| 1.8 | 20 Nov 2026 | Online dots, ★ watch list alerts, chain timer warning, BSP colours against your stats, travellers list, and skipping of already-called targets. |
| 1.7 | 20 Nov 2026 | No more false OUT: watches the page's live status column, marks re-hospitalised enemies straight away and refreshes early; refresh every 15 s; refresh when a timer runs out. |
| 1.6.2 | 20 Nov 2026 | Attack button opens in a new tab by default, keeping the war page open. |
| 1.6.1 | 20 Nov 2026 | Attack links use Torn's new address (`page.php?sid=attack`); the old `loader.php` one now returns an error. |
| 1.6 | 20 Nov 2026 | Shows each target's BSP figure (from your BSP script) in the panel and the chat message. ⇅ button sorts the page's enemy list by hospital time. |
| 1.5 | 20 Nov 2026 | Neater chat message: numbered, one target per line with the attack link underneath, TCT release time first. Single-line layout available in ⚙. |
| 1.4 | 20 Nov 2026 | Attack button now works reliably: the list no longer redraws every second (only the timers update), so clicks aren't lost. Bigger red Attack button; opens in the same tab unless set otherwise. |
| 1.3 | 20 Nov 2026 | Countdowns now appear in the ranked war member list. Enemy faction taken from your current ranked war via the API (page guessing removed; it could pick a territory-war faction). Clears any previously saved enemy ID once. |
| 1.2 | 20 Nov 2026 | Countdowns shown in the page's own Hospital status cells, not just the panel. |
| 1.1 | 20 Nov 2026 | Panel can be dragged and remembers its position; notices follow the panel. |
| 1.0 | 20 Nov 2026 | First version. |

## Bazaar Scalper

Display only. On any bazaar, each item gets a badge with its resale value and the profit at the bazaar price.

- **Resale value:** lowest item market listing less $1, less the 5% item market tax (or no tax if you choose "My bazaar"). If no listing has been checked, Torn's market value is used. The NPC shop sell price is only used if you tick it in Settings (off by default: the API figure looked wrong for Xanax).
- **Badge:** one line under the stock count (hover for detail). **Green:** profit at least your minimum $ and % (default $100k and 5%). Amber: some profit, under your margin. Grey: no profit.
- **Scalper button** (bottom right): API key, margin settings, sell route, and a list of the most profitable items on the page.
- **Deals tab:** for your watchlist (Settings), the cheapest bazaar listings across Torn from Weav3r's crowd-sourced feed (weav3r.dev, no key), with profit per item and for the whole stack, how long ago the listing was seen, and a link to the seller's bazaar. You open and buy yourself; the badge on the bazaar is the live check. One call per item every 1.5 s, only when you press Scan.
- **Stack filter:** hide anything whose whole-stack profit is under a set amount (default $50k).
- **API use:** one call per hour for all item values; listings are checked only for items priced under market value, 1 call per 0.8 s, cached 10 minutes. Torn caches item market listings for up to an hour, so check the live item market before a big buy.

### Versions

| Version | Date | Changes |
|---|---|---|
| 1.2.0 | 22 Nov 2026 | Shows each item's city sell price (shop / Pawn Shop, from the Torn API) on the badge, in the hover detail and in Deals; "🏙 above price" when the city pays more than the bazaar price. Counting it as a resale route stays a Settings tick box. |
| 1.1.2 | 22 Nov 2026 | Panel text readable (was dark grey on dark), green rows for deals that beat your margin, profit in green. NPC shop route now off by default and only used below market value: it showed Xanax selling to the NPC at $825k, which looks wrong. |
| 1.1.1 | 22 Nov 2026 | Sort toggle on both lists: Profit $ (whole stack, default) or Margin %. |
| 1.1.0 | 22 Nov 2026 | Deals tab: cheapest bazaar listings across Torn for a watchlist (Weav3r feed), with stack profit and seller links. Stack-profit filter. Tabs for This bazaar / Deals / Settings. Runs on the Item Market too (Deals only). |
| 1.0.1 | 22 Nov 2026 | Badge is now one short line under the stock count (was a narrow column overlapping the next item); full detail on hover. Stock count read from "(N in stock)". |
| 1.0.0 | 22 Nov 2026 | First version. |

## Sell Advisor

Shows where each item you own nets the most (bazaar, item market, city shop, a shop abroad, or a trade) and the price to set. It never lists, sells or submits anything.

- **Add items page (`bazaar.php#/add`):** a line under each item name, for example `Bazaar @ $820,999 | Item market @ $829,999 (net $788,499) | City shop @ $2,500 | ★ Abroad (Japan) @ $900,000`. The ★ marks the best net. Click the Bazaar price, or the green **↻** next to the Price box, to put the bazaar price in that box (↻ fetches fresh prices first). You still set the quantity and press Add to bazaar.
- **Sell Advisor button** (bottom right, Items and Bazaar pages): a table of every inventory item with the action, price, net per unit and total, "+ vs IM", filters, sorting and CSV export. Price cells copy on click.
- **Maths per unit:** item market = (lowest listing − $1) × 0.95; bazaar = lower of the lowest item market and bazaar listings − $1, never below the city price, no tax; city shop = a price you have confirmed in game and entered in Settings (default Passport=580000), because the API's sell price is not what shops pay; abroad = best foreign shop that stocks the item × 75% (drugs at the Black Market × 100%); trade = market value × your trader % (off by default).
- **Choice:** city shop if within 2% of the best player price; bazaar over item market only if it nets 1% more; abroad only if it beats home by 5% (it needs a flight). Keep list (Red Cow, Six-Pack of Energy Drink, Feathery Hotel Coupon, Business Class Ticket) shows KEEP; drugs and medical items say "Check Monarch needs first". Faction-owned and equipped items are skipped. All of these are in Settings.
- **Data:** Torn API v2 with a Limited key (item list, inventory by category, item market listings), Weav3r for bazaar listings (item ID only, no key) and YATA for foreign shop prices (no key). Live prices load at about one item every 0.7 s (Torn API calls 0.7 s apart, under Torn's 100 a minute; Weav3r in parallel). Prices are saved in Tampermonkey for 24 hours and the item list for 6 hours, so rows draw instantly on the next visit and then refresh in the background. Abroad prices cached 10 minutes.
- **Weapons and armour** (Primary, Secondary, Melee, Defensive) show **Price yourself**: ranked war (yellow, orange, red) and bonus items are each worth a different amount, so one price per item type would be wrong. The lowest plain listing is shown for reference only, nothing is filled in, and they are left out of the totals. Temporary weapons are priced as normal. Settings can turn this off.
- **Checks:** a city price close to market value is flagged (the API figure for Xanax has looked wrong before). Abroad ignores travel time and carry space; weapons and armour sell at most 100 per item per trip.

### Versions

| Version | Date | Changes |
|---|---|---|
| 1.6.0 | 30 Nov 2026 | Faster and remembered: every row draws at once (saved prices, or a market-value estimate) and live prices fill in at about 0.7 s per item; item market and bazaar look-ups run side by side. Prices are saved between visits (24 h). Background refresh re-checks each visible row every 60 s (Settings, min 15 s, 0 = off), oldest first, and pauses when the tab is hidden. A refresh only changes the Price box if it still holds the price the script put there, never a price you typed. Weapons/armour and keep-list items no longer use API calls. |
| 1.5.0 | 30 Nov 2026 | City shop prices no longer come from the API, which gave wrong figures (AK-47 $10,000, Xanax $825k) and pushed bazaar prices up to them. Enter confirmed shop prices in Settings (Name=price); the API figure can be switched back on but is flagged. |
| 1.4.0 | 30 Nov 2026 | Weapons and armour are no longer priced by item type (RW and bonus items vary): they show Price yourself, with the lowest plain listing for reference, no fill, and no totals. |
| 1.3.0 | 30 Nov 2026 | Green ↻ beside each Price box: fresh prices, then the bazaar price goes in the box. Optional auto-fill setting (off). Line shows when it was updated. Flag when the city price is close to market value. |
| 1.2.0 | 30 Nov 2026 | Selling abroad (Travel 2.0): best country from YATA prices, 75% of shop price (Black Market drugs 100%); Abroad column and filter. |
| 1.1.0 | 30 Nov 2026 | Price line under each item on the bazaar Add items page; click the bazaar price to fill the box. Inventory read per category (the API rejects "All"), falling back to the items on the page. |
| 1.0.0 | 30 Nov 2026 | First version: panel ranking every item by sell route. |

## CT Navigator

A compass panel for Christmas Town, built to run alongside CT Helper+ (Greasy Fork). It shows an arrow, compass point and step count to the next place to go. It never moves you or clicks anything, and it uses no API key and no outside sites: it reads the map data Torn already sends your browser.

- **Route (Snowglobe quest):** the 2026 Snowglobe guide as 23 steps from the forums, with coordinates where the guide gives them. Prev and Next move between steps.
- **Pickups on the way:** in Route and Custom modes, a gift, key or chest is added as a detour if it costs no more than your limit in extra steps (default 6). Extra = (you to item) + (item to goal) − (you to goal). Chests and keys win ties over gifts. An orange arrow marks a detour; green is the goal.
- **Collect:** free roam, best value per step (gold chest > silver and combination chests > bronze chests and keys > gifts).
- **Nearest:** the closest enabled item.
- **Keys:** a bronze, silver or gold chest is only targeted when you hold a key of the same metal. Chests you cannot open yet are listed as **Locked** and remembered for 30 minutes. Keys that match a locked chest get top priority, and once you hold one the arrow takes you back to the chest. Combination chests need no key. Key counts come from the inventory in Torn's map data when it is there ("from game"); otherwise the script counts them ("counted": +1 when you step onto a key, −1 when a chest next to you opens), with +/− buttons to correct.
- **Saved chests:** press **📌 Save** on a locked chest, or tick **Auto-save locked chests** in Settings, to keep it until you open it or press ✖, even after a reload. The saved list shows distance and whether you now hold the key (green ✅). Saved chests belong to the map you saw them on, and are dropped if you come back within view and Torn no longer shows them.
- **Remember items:** Torn only sends items near you. Items that scroll out of view are kept for 10 minutes and dropped when you come back and they are gone. Memory clears when you change map.
- **Two arrows side by side:** **You're walking** (the direction of your last step) and **Target** (the pickup, quest point or custom coordinates, with distance). Below them, ✅ on course, ↻ slightly off or ✖ wrong way compares your walking direction with the target, or with the guide's direction on legs that have no coordinates. On those legs the Target arrow points at the next quest point that has coordinates. Cave legs with no coordinates (SE, NE, N, N, W) show the guide's direction instead of a straight line to the goblins.
- **Map memory and mini-map:** every square you stand on is recorded with the walls Torn reports around it (`currentBlocking`), plus the scenery within about 8 squares (cave floor, cliffs, gates) and the live positions of named NPCs. The mini-map (31 × 31 squares, north up) shows walked squares, red wall marks, likely obstacles, items, NPCs, the target (green) and you (white). Stored per map in Tampermonkey.
- **Map route:** a path to the target over the recorded map that never crosses a recorded wall (walked squares preferred, unknown ground guessed). Shows the next step's direction and how much of the route is on walked squares. It improves each time you walk an area.
- **Goblins by live position:** goblin steps point at the goblin's real position from Torn's data (they move; Ti was at 131, −134, not the guide's 131, −132), falling back to the guide's coordinates.
- **Export / Import:** copy the recorded map to share with faction mates or move to another device; Import merges it into yours.
- **Moving the panel:** drag the title bar to put it anywhere; it stays there after a reload. Double-click the title bar to send it back to the bottom-right corner.
- **Settings:** item types to collect, maximum extra steps, Flip N/S and Flip E/W (if the arrow points the wrong way), and Debug (logs the map response to the console).
- **Limits:** direction is a straight line, so it does not know about walls, rivers or ice cracks. If the panel keeps saying "Position unknown" after a move, turn on Debug, move one step and check the "[CT Nav] response" console entry for where Torn puts your position.

### Versions

| Version | Date | Changes |
|---|---|---|
| 1.6.0 | 20 Dec 2026 | Map memory: walls from currentBlocking, scenery and NPC positions recorded per map. Mini-map, map route (A* around recorded walls), goblin steps use live NPC positions, Export/Import. |
| 1.5.1 | 20 Dec 2026 | Two arrows side by side: You're walking and Target (always shown; on legs without coordinates, the next quest point). Guide direction and on-course check underneath. |
| 1.5.0 | 20 Dec 2026 | Heading arrow with on-course check. Cave walk split into the guide's legs (SE, NE, N, N, W), each pointing the guide's way rather than straight at the goblins. |
| 1.4.0 | 20 Dec 2026 | Quest moves on by itself: into the cave (y below 0), out of the cave, and on reaching the crashed car (setting, on by default). Cave walking steps point roughly at the goblin area. |
| 1.3.4 | 20 Dec 2026 | Shows the current map name; quest steps note that the coordinates are for the official Christmas Town map. |
| 1.3.3 | 20 Dec 2026 | Key counts read from the CT inventory (category "keys"); a metal not listed counts as 0. Checked against real map data: position and map name already read correctly. |
| 1.3.2 | 20 Dec 2026 | Panel can be dragged by its title bar (mouse or touch); position saved; double-click the title to reset to the bottom-right corner. |
| 1.3.1 | 20 Dec 2026 | 📋 Copy data button (copies the latest map data to send for fixes); reads position from userData. |
| 1.3.0 | 20 Dec 2026 | Saved chests: 📌 Save button and auto-save option, kept across reloads per map until opened or removed, with key status and distance. |
| 1.2.0 | 20 Dec 2026 | Key-aware: chests only targeted with a matching key, Locked list, priority for keys that open a seen chest, key counts from inventory or counted, +/− correction. |
| 1.1.0 | 20 Dec 2026 | Route mode with pickups on the way (max extra steps setting), Collect mode by value, item memory for items out of view, type filters. |
| 1.0.0 | 20 Dec 2026 | First version: arrow and step count to the nearest item, Snowglobe quest steps, custom coordinates. |
