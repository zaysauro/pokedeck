import Link from "next/link";
import { ArrowRight, BookOpen, MessageCircle, Repeat2, Users } from "lucide-react";

const FEATURES = [
  { icon: BookOpen, title: "Mostre seus decks", text: "Compartilhe suas estratégias e descubra novas ideias para montar o próximo time." },
  { icon: Users, title: "Conheça treinadores", text: "Encontre pessoas com os mesmos interesses, siga colecionadores e acompanhe novidades." },
  { icon: Repeat2, title: "Encontre cartas para trocar", text: "Mostre o que você procura e combine trocas com outros membros a partir de matches." },
  { icon: MessageCircle, title: "Faça parte da conversa", text: "Comente publicações, curta decks e construa sua presença na comunidade." },
];

export function CommunitySpotlight() {
  return (
    <section aria-labelledby="community-title" className="relative isolate overflow-hidden border-y border-white/10 bg-[#111013]">
      <div aria-hidden className="absolute inset-0 -z-10 opacity-80" style={{ background: "radial-gradient(55% 90% at 85% 15%, rgb(255 122 47 / .2), transparent 70%), radial-gradient(45% 80% at 5% 100%, rgb(217 181 106 / .12), transparent 70%)" }} />
      <div className="dot-grid absolute inset-0 -z-10 opacity-30" />
      <div className="mx-auto max-w-[1440px] px-4 py-20 md:px-6 md:py-28">
        <div className="grid gap-12 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div>
            <p className="eyebrow flex items-center gap-2"><Users size={13} /> O encontro dos treinadores</p>
            <h2 id="community-title" className="display mt-5 max-w-2xl text-[54px] leading-[.98] text-white md:text-[76px]">
              Pokémon é melhor <em className="italic text-[var(--accent)]">junto.</em>
            </h2>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-white/65 md:text-lg">
              O PokéDeck também é um espaço para a comunidade. Compartilhe seus decks e sua coleção, descubra outros treinadores, converse e encontre pessoas para trocar cartas.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/comunidade" className="group inline-flex h-12 items-center gap-3 rounded-full bg-[var(--accent)] px-6 text-sm font-semibold text-[var(--on-accent)] transition hover:gap-4">
                Entrar na comunidade <ArrowRight size={16} />
              </Link>
              <Link href="/entrar" className="inline-flex h-12 items-center rounded-full border border-white/20 px-6 text-sm text-white transition hover:border-white/50">
                Criar meu perfil
              </Link>
            </div>
            <p className="mt-4 text-xs text-white/35">Um ponto de encontro para quem joga, coleciona e vive Pokémon.</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {FEATURES.map(({ icon: Icon, title, text }, index) => (
              <Link
                key={title}
                href="/comunidade"
                className={`group rounded-3xl border border-white/10 bg-white/[.035] p-5 transition duration-300 hover:-translate-y-1 hover:border-[var(--accent)]/50 hover:bg-white/[.06] ${index === 0 ? "sm:translate-y-5" : ""} ${index === 3 ? "sm:translate-y-5" : ""}`}
              >
                <span className="mb-8 grid h-11 w-11 place-items-center rounded-2xl border border-[var(--accent)]/25 bg-[var(--accent)]/10 text-[var(--accent)]">
                  <Icon size={19} />
                </span>
                <h3 className="text-lg font-medium text-white">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/50">{text}</p>
                <span className="mt-5 inline-flex items-center gap-2 text-xs text-[var(--accent)]">Explorar <ArrowRight size={13} className="transition group-hover:translate-x-1" /></span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
