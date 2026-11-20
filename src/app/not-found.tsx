import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="bsl-container flex flex-col items-start gap-5 py-24">
      <p className="tabular-nums-mono text-4xl font-bold text-primary">404</p>
      <h1 className="font-display text-3xl font-bold text-foreground sm:text-5xl">
        Страница не найдена
      </h1>
      <p className="max-w-[50ch] text-base text-muted-foreground">
        Запрашиваемый банк, турнир или матч не найден или ещё не опубликован.
      </p>
      <Link href="/" className={buttonVariants({ variant: "primary" })}>
        Вернуться на главную
      </Link>
    </div>
  );
}
