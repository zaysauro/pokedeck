import { kanit } from "@/lib/mesa/font";

export default function MesaLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${kanit.variable} game`}>{children}</div>;
}
