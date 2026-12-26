import type { Metadata } from "next";
import Link from "next/link";
import { Container, PageHeader } from "@/components/ui/PageHeader";
import { TeamsView } from "@/components/team/TeamsView";

export const metadata: Metadata = { title: "My Decks" };

export default function TeamsPage() {
  return (
    <Container>
      <PageHeader eyebrow="Team Builder · Seis cartas por deck" title="My" italic="Decks">
        Seus times, guardados neste navegador. Crie, edite, duplique, exporte em JSON e compartilhe por link. Para jogar na mesa, monte um
        {" "}<Link href="/decks-tcg" className="underline underline-offset-4">deck de 60 cartas</Link>.
      </PageHeader>
      <TeamsView />
    </Container>
  );
}
