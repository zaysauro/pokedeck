<div align="center">

# 🃏 PokéDeck

### A collectible Pokédex and team builder that feels like holding the cards.

Browse every species in the National Pokédex as collectible cards, dive into full entries with official art and evolution chains, and build six-Pokémon decks fanned out like a real hand, with type-balance analysis.

[![Live demo](https://img.shields.io/badge/▶_Live_demo-pokedeck.sistemakumo.com.br-EF4444?style=for-the-badge)](https://pokedeck.sistemakumo.com.br)

[![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![PokéAPI](https://img.shields.io/badge/data-PokéAPI-FFCB05?style=flat-square)](https://pokeapi.co)

</div>

---

## ✨ What you can do

- 🔍 **The complete Pokédex.** Every species from PokéAPI (not just the first 151). Accent-insensitive search by name or number, combined type filters, generation/region, legendary/mythical and regional forms (Alola, Galar, Hisui, Paldea). Virtualized grid and shareable URLs.
- 📖 **Rich Pokémon pages** (`/pokemon/[id]`). Official artwork, abilities (including hidden), base stats with bars and radar, catch rate, egg groups, weaknesses and resistances, a navigable evolution chain (branches like Eevee included), alternate forms, sprites by game, Shiny versions, cries and moves.
- 🎴 **Team Builder.** Multiple decks with name, description and cover, up to **6** Pokémon each. Drag to reorder, and a fanned card layout with overlap, rotation, perspective and hover expansion. Duplicate, export/import JSON and share by link.
- 🧮 **Deck analysis.** Defensive matrix, shared weaknesses, resistances and immunities, offensive coverage by STAB, type distribution, average stats and type suggestions.
- 🃏 **Real TCG cards** (`/cards`). Physical Pokémon TCG cards released in Brazil (via TCGdex), with combinable filters (series, set, rarity, type, illustrator, HP, stage), high-res scans, attacks and energy costs, and per-set completion percentage.
- ❤️ **Collection.** Favorite cards, mark "have" (with duplicates) and "want" (wishlist).
- ⚖️ **Compare** up to 4 Pokémon with overlaid radar charts.
- ⌘ **Global search** palette (⌘K or `/`) on every page.
- ✨ **Extras.** Global Shiny mode, animated Showdown sprites, `prefers-reduced-motion` support and dedicated mobile navigation.

## 🚀 Run locally

```bash
npm install
npm run dev                 # http://localhost:3000
npm run build && npm start  # production build
```

No environment variables are needed to browse the Pokédex, decks and cards.

## 🧱 Tech stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Motion (Framer Motion) · Lucide Icons · TanStack Virtual · idb-keyval (IndexedDB)

```
src/
  app/        routes (/, /pokedex, /pokemon/[id], /teams, /teams/[id], /teams/share, /favorites, /compare, /search, /cards)
  app/api/    National Pokédex index (static, revalidated daily)
  components/ cards, deck (fan), pokedex, detail, team, compare, home, nav, ui, charts
  hooks/      usePokedex (index + cache), useCollection (favorites, decks, prefs), useTilt, useMembers
  services/   pokeapi.ts (GraphQL + REST), tcgdex.ts, server-side only
  lib/        types, constants and pt-BR translations, type chart, palettes, filters, sprites, storage
```

## 🧠 Engineering notes

**One GraphQL query for the whole Pokédex.** The index of every species (name, generation, types, stats, rarity, regional forms) comes from a **single GraphQL query** to PokéAPI, served by `/api/pokedex` as static content with daily revalidation. New species appear without a redeploy. In the browser the index lives in memory and IndexedDB, so the Pokédex opens instantly on return visits. Detail pages use REST on the server with 24 h ISR, and there's a reduced REST mode if GraphQL fails.

**TCG cards.** Source: [TCGdex](https://tcgdex.dev) in `pt`, which holds the physical cards released in Brazil. Filters TCGdex supports are passed straight to the API; series, release order, alphabetical sort, "with image only" and pagination are applied server-side because the API lacks per-card dates and reliable OR filters. Responses are cached (6–24 h), identical concurrent requests are deduplicated, and images are WebP from the TCGdex CDN (low-res in grids, high-res in detail).

**Images.** URLs from [PokeAPI/sprites](https://github.com/PokeAPI/sprites) with automatic fallback: preferred → Official Artwork → Pokémon HOME → classic sprite → placeholder. Lazy-loaded `<img>` straight from the CDN instead of reprocessing thousands of files.

**Persistence.** Favorites, decks and preferences live in IndexedDB (localStorage fallback) behind a storage layer (`lib/storage.ts` + `hooks/useCollection.ts`) that can be swapped for an authenticated backend.

**Language.** The UI is in Brazilian Portuguese. PokéAPI has almost no pt-BR content, so types, stats, egg groups, habitats and generations are translated locally.

## 🙏 Credits

- Data: [PokéAPI](https://pokeapi.co/) (REST and GraphQL) and [TCGdex](https://tcgdex.dev)
- Images: [PokeAPI/sprites](https://github.com/PokeAPI/sprites)
- Typography: Instrument Serif, Geist and Geist Mono

## ⚖️ Legal

Non-profit fan project, not affiliated with Nintendo, Game Freak, Creatures Inc. or The Pokémon Company. Pokémon, character names and official artwork are trademarks of their respective owners and are used here for informational and educational purposes only. The source code in this repository may be freely used for study.

<div align="center">

**Gotta star 'em all ⭐ If you enjoyed building a deck, a star helps a lot.**

</div>
