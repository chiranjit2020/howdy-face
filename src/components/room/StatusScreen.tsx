import Link from "next/link";
import { Brand } from "./Brand";

export function StatusScreen({ title, message, action }: { title: string; message: string; action?: React.ReactNode }) {
  return (
    <main className="app-shell flex flex-col">
      <header className="px-6 py-5">
        <Brand />
      </header>
      <section className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 pb-16">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-muted">{message}</p>
        <div className="mt-4 flex gap-3">
          {action}
          <Link href="/" className="btn btn-secondary">
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
