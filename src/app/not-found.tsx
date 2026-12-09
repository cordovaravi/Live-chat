import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-2xl font-extrabold">Not found</h1>
      <p className="mt-2 text-muted">That page or channel doesn’t exist.</p>
      <Link href="/" className="btn-primary mt-6">See who’s live</Link>
    </div>
  );
}
