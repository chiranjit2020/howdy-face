import Link from "next/link";
import { TopBar } from "./Brand";

export function StatusScreen({ title, message, action }: { title: string; message: string; action?: React.ReactNode }) {
  return (
    <main className="app-shell flex flex-col bg-page">
      <TopBar />
      <section className="appear mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-6 pb-16">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">{title}</h1>
        <p className="text-text-2">{message}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          {action}
          <Link href="/" className="btn btn-secondary">
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
