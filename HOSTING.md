# Hosting the Gandhara prototype

Researched 9 December 2026. Prices and limits are from each host's own pages on that date.

## In short

| Who | How | Why |
|---|---|---|
| **The DG demo** | The offline copy on the presenting laptop, with the online link as a backup | Needs no internet. Undersea cable repairs this month have slowed Pakistan's connections. |
| **Colleagues and friends** | **Cloudflare Pages behind one password** (free) | It's free and fast in Pakistan, where Cloudflare has servers in Karachi, Lahore and Islamabad. Search engines can't see it, and you can take it down at any time. |
| **A quick look today** | The existing claude.ai link, shared from its Share menu | Needs no setup, but it has no password and shows inside Claude's page frame. |

Before the link goes beyond the team, get the Directorate's OK to show the 2024 scans and photographs. Their rights are still unconfirmed, and a link can always be forwarded.

## Recommended: Cloudflare Pages with a password

**What you get:**
- An address like `https://gandhara-preview.pages.dev`.
- A browser password box in front of every file, including the videos.
- `noindex` on every response, so search engines stay away.

**Already prepared in this folder, and tested locally:**
- `hosting/functions/_middleware.js`, the password gate. It:
  - stays closed until you set a password;
  - serves videos in byte ranges, which iPhones need;
  - tells shared caches not to keep the pages.
- `tools/host.mjs`, which assembles `hosting/public` from the build. It:
  - adds `robots.txt`, `_headers` and a real 404 page;
  - leaves out the claude.ai-only page.
- Wrangler, Cloudflare's command-line tool, is installed in the project.

**Cost:** free.
- The site is 104 files and 30.5 MB. The limits are 20,000 files and 25 MiB per file.
- Every file request goes through the password check. That counts against the free 100,000 requests a day.
- One full visit is about 110 requests, so the free allowance covers roughly 900 visits a day.

### Once: set it up (about 15 minutes, done by you)

1. Make a free Cloudflare account at dash.cloudflare.com/sign-up. Pages needs no card.
2. Open PowerShell in this folder (`D:\All copied data\peshawar-museum-site`) and sign Wrangler in. A browser window opens; approve it there.

   ```powershell
   npx wrangler login
   ```

3. Create the project. Pick a neutral name: it becomes the address.

   ```powershell
   npx wrangler pages project create gandhara-preview --production-branch main
   ```

4. Set the password. You type it when asked, and it is stored by Cloudflare, not in this folder.

   ```powershell
   npx wrangler pages secret put SITE_PASSWORD --project-name gandhara-preview
   ```

### Each time you publish

```powershell
node tools/build.mjs; node tools/host.mjs; cd hosting; npx wrangler pages deploy public --project-name gandhara-preview --branch main; cd ..
```

### Sharing it

- Send the address and the password separately, for example the link in a message and the password by phone. Visitors can type any user name.
- **To change the password:** run step 4 again, then publish again. The new password only takes effect after a new deploy.
- **To take it down:** in the Cloudflare dashboard, open Workers & Pages, then the project, then Settings, then Delete project.

### Check after the first publish

- Open the link in a private window. The password box should appear, and the site should play through all seven chapters.
- On an iPhone, check that the site films in chapter V play.
- Ask one colleague on another network (office, mobile data) to open it too.

## Other options considered

- **Claude link (exists now):** https://claude.ai/artifact/3ehXTAVgCe4vFx98n3TGhU.
  - The page's Share menu can make it "anyone with the link": no Claude account needed, but no password either.
  - Or it can invite people by email, but then each person needs a Claude account.
  - Viewers see it inside Claude's frame with a "user-generated" label. Fine for friends, not for the DG.
- **Sign-in for named people (Cloudflare Access):** this replaces the shared password with a code sent to each person's email. It's free for up to 50 people. Two catches:
  - Cloudflare asks for a card or PayPal during setup, even on the free plan. You aren't charged, but a Pakistani card may or may not be accepted.
  - Government mail systems can delay or block the codes.

  Worth adding later if the password starts being passed around.
- **Not recommended:**

  | Host | Why not |
  |---|---|
  | Netlify | A password costs $20 a month; a free private site is visible only to the account owner. |
  | Vercel | A password costs $20 a month on top of $20 per seat. The free plan is for personal, non-commercial use, which makes a government pitch a grey area. |
  | GitHub Pages | Free sites are always public, and the files must be in a public repository. |
  | Firebase | The free plan allows about 360 MB a day, which is roughly a dozen visits. |
  | Surge | A password costs $30 a month. |

## For the DG demo

- Present from the offline copy: unzip `Gandhara-Peshawar-Museum.zip` and double-click **Open Gandhara.bat**. It runs fully offline.
- Use Chrome full screen (F11), with the laptop plugged in and sound on. Click **Enter with sound**: the sound needs that click.
- Rehearse on the actual screen or projector. Scroll with the mouse wheel or trackpad. The bar at the foot of the screen shows progress through each chapter, and the numerals on the right jump between chapters.
- Keep the online link and password ready as a backup, and for the DG to revisit afterwards.
