<div align="center">

# 🃏 PokéDeck

### A collectible Pokédex, deck builder and playable card table, in the browser or in VR.

Browse every species in the National Pokédex as collectible cards, dive into full entries with official art and evolution chains, and build six-Pokémon decks fanned out like a real hand, with type-balance analysis. Then build a 60-card TCG deck and play it against a friend.

[![Live demo](https://img.shields.io/badge/▶_Live_demo-pokedeck.sistemakumo.com.br-EF4444?style=for-the-badge)](https://pokedeck.sistemakumo.com.br)

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![PokéAPI](https://img.shields.io/badge/data-PokéAPI-FFCB05?style=flat-square)](https://pokeapi.co)

<a href="https://pokedeck.sistemakumo.com.br/mesa">
  <img src="docs/screenshots/vr-attack.gif" alt="A match in VR: one hand holds a fan of cards, the other points at the attack Grito Flamejante. It deals 190 damage, the defending card breaks into particles and the attacker draws a prize card" width="760" />
</a>

*An attack in VR: point, pull the trigger, and the knocked-out card falls apart.*

</div>

---

## 🥽 In VR

Open the site in the headset browser and enter VR from the page. There is nothing to install.

| The match table (`/mesa`) | Cards in your hands (`/vr`) |
| --- | --- |
| ![The match table in VR, with a fan of cards in the left hand, both boards, life bars and the attack buttons](docs/screenshots/vr-table.webp) | ![A fan of illustrated cards in the left hand and a single Pikachu card held in the right hand](docs/screenshots/vr-hand.webp) |

<sub>VR images recorded from the running app with an emulated Meta Quest 3.</sub>

## 🖥️ In the browser

| | |
| --- | --- |
| ![The same match table on a regular screen, with the scoreboard and attack buttons](docs/screenshots/table.webp) | ![The 60-card deck editor with basic energies, card list and the save and play button](docs/screenshots/deck-editor.webp) |
| **Match table**, by mouse or touch | **60-card deck editor** |
| ![The home page with Charizard](docs/screenshots/home.webp) | ![The real TCG cards page with a fan of illustrated cards](docs/screenshots/cards.webp) |
| **Pokédex** | **Real TCG cards** |

## ✨ What you can do

- 🔍 **The complete Pokédex.** Every species from PokéAPI (not just the first 151). Accent-insensitive search by name or number, combined type filters, generation/region, legendary/mythical and regional forms (Alola, Galar, Hisui, Paldea). Virtualized grid and shareable URLs.
- 📖 **Rich Pokémon pages** (`/pokemon/[id]`). Official artwork, abilities (including hidden), base stats with bars and radar, catch rate, egg groups, weaknesses and resistances, a navigable evolution chain (branches like Eevee included), alternate forms, sprites by game, Shiny versions, cries and moves.
- 🎴 **Team Builder.** Multiple decks with name, description and cover, up to **6** Pokémon each. Drag to reorder, and a fanned card layout with overlap, rotation, perspective and hover expansion. Duplicate, export/import JSON and share by link.
- 🧮 **Deck analysis.** Defensive matrix, shared weaknesses, resistances and immunities, offensive coverage by STAB, type distribution, average stats and type suggestions.
- 🃏 **Real TCG cards** (`/cards`). Physical Pokémon TCG cards released in Brazil (via TCGdex), with combinable filters (series, set, rarity, type, illustrator, HP, stage), high-res scans, attacks and energy costs, and per-set completion percentage.
- ⚔️ **Match table** (`/mesa`). Two players share a 3D table through an invite link, or one player tests a deck alone. The table deals hands and prizes, keeps each hand private, works out attack damage and knockouts, and shows a scoreboard. A rules guide in Portuguese is one tap away.
- 🛠️ **60-card TCG decks** (`/decks-tcg`). Build lists from real cards, start from a ready-made one, and keep them private or publish them. Your own, saved and community decks can all sit at the table.
- 🥽 **Cards in 3D, VR and AR** (`/vr`). Pick up a deck and look at the cards in your hands through WebXR, or with the mouse or touch on a regular screen. Includes card sleeves.
- 🏆 **Wins and ranking.** Finished matches between two signed-in players count toward a win counter and a ranking.
- 👥 **Community and trading.** Public profiles, published decks with likes and comments, following, card collections, trade matches and messages.
- ❤️ **Collection.** Favorite cards, mark "have" (with duplicates) and "want" (wishlist).
- ⚖️ **Compare** up to 4 Pokémon with overlaid radar charts.
- ⌘ **Global search** palette (⌘K or `/`) on every page.
- ✨ **Extras.** Global Shiny mode, animated Showdown sprites, `prefers-reduced-motion` support and dedicated mobile navigation.

## 🚀 Run locally

```bash
npm install
npm run dev                 # http://localhost:3000
npm run build && npm start  # production build
npm test                    # match rules (needs Node 22.18 or newer)
```

No environment variables are needed to browse the Pokédex, teams and cards. Accounts, community, trading and matches need a [Neon](https://neon.tech) Postgres database with Neon Auth. Copy `.env.example` to `.env.local`, which Git ignores:

| Variable | Used for |
| --- | --- |
| `DATABASE_URL` | Postgres connection for the app |
| `DATABASE_URL_UNPOOLED` | Direct connection used by the migrations (optional, falls back to `DATABASE_URL`) |
| `NEON_AUTH_BASE_URL` | Neon Auth address |
| `NEON_AUTH_COOKIE_SECRET` | Secret that signs the session cookie |
| `NEXT_PUBLIC_SITE_URL` | Public address of the site (optional) |

```bash
DATABASE_URL=postgres://... npm run db:migrate   # applies db/migrations in order
```

## 🧱 Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Motion (Framer Motion) · Lucide Icons · TanStack Virtual · idb-keyval (IndexedDB) · Three.js + WebXR · Neon Postgres + Neon Auth

```
src/
  app/        routes (/, /pokedex, /pokemon/[id], /teams, /teams/[id], /teams/share, /favorites, /compare, /search, /cards,
              /decks-tcg, /d/[id], /mesa, /vr, /comunidade, /u/[username], /colecao, /trocas, /mensagens, /conta)
  app/api/    National Pokédex index (static, revalidated daily), TCG proxy, match table, social
  components/ cards, deck (fan), pokedex, detail, team, compare, home, nav, ui, charts, tcg, social, mesa, vr
  hooks/      usePokedex (index + cache), useCollection (favorites, decks, prefs), useTilt, useMembers
  services/   pokeapi.ts (GraphQL + REST), tcgdex.ts, server-side only
  server/     database access: auth, community, trading, matches, ranking
  lib/        types, constants and pt-BR translations, type chart, palettes, filters, sprites, storage, match rules (mesa)
db/           SQL migrations and database tests
tests/        match rules: turns, attacks, hidden cards, random matches
```

## 🧠 Engineering notes

**One GraphQL query for the whole Pokédex.** The index of every species (name, generation, types, stats, rarity, regional forms) comes from a **single GraphQL query** to PokéAPI, served by `/api/pokedex` as static content with daily revalidation. New species appear without a redeploy. In the browser the index lives in memory and IndexedDB, so the Pokédex opens instantly on return visits. Detail pages use REST on the server with 24 h ISR, and there's a reduced REST mode if GraphQL fails.

**TCG cards.** Source: [TCGdex](https://tcgdex.dev) in `pt`, which holds the physical cards released in Brazil. Filters TCGdex supports are passed straight to the API; series, release order, alphabetical sort, "with image only" and pagination are applied server-side because the API lacks per-card dates and reliable OR filters. Responses are cached (6–24 h), identical concurrent requests are deduplicated, and images are WebP from the TCGdex CDN (low-res in grids, high-res in detail).

**Match table.** The server holds the match state and applies every move, and each player receives only what they are allowed to see. The rules live in `lib/mesa`, separate from the 3D scene, and the same scene engine serves the screen, VR and AR.

**Accounts and privacy.** Row-level security in Postgres decides who can read each row, so a private deck stays private on every route.

**Images.** URLs from [PokeAPI/sprites](https://github.com/PokeAPI/sprites) with automatic fallback: preferred → Official Artwork → Pokémon HOME → classic sprite → placeholder. Lazy-loaded `<img>` straight from the CDN instead of reprocessing thousands of files.

**Persistence.** Favorites, six-Pokémon teams and preferences live in IndexedDB (localStorage fallback) behind a storage layer (`lib/storage.ts` + `hooks/useCollection.ts`). TCG decks, collections and matches live in Postgres.

**Language.** The UI is in Brazilian Portuguese. PokéAPI has almost no pt-BR content, so types, stats, egg groups, habitats and generations are translated locally.

**Checks.** Every push runs lint, rule tests, build, dependency audit, migrations and access-rule tests. `/api/health` reports whether the site reaches its database, and a scheduled job checks the live site every six hours.

## 🚦 Status and roadmap

Live and in use as a fan project. Next: try the match table on a real headset with two people, and keep a local copy of the card catalogue for when TCGdex is unavailable. There are no plans to monetize it.

## 🙏 Credits

- Data: [PokéAPI](https://pokeapi.co/) (REST and GraphQL) and [TCGdex](https://tcgdex.dev)
- Images: [PokeAPI/sprites](https://github.com/PokeAPI/sprites)
- Typography: Instrument Serif, Geist, Geist Mono and Kanit (match table)

## ⚖️ Legal

Non-profit fan project, not affiliated with Nintendo, Game Freak, Creatures Inc. or The Pokémon Company. Pokémon, character names and official artwork are trademarks of their respective owners and are used here for informational and educational purposes only. The source code in this repository may be freely used for study.

<div align="center">

**Gotta star 'em all ⭐ If you enjoyed building a deck, a star helps a lot.**

</div>
