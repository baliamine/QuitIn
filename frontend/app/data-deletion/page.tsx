import Link from 'next/link';

export const metadata = { title: 'Delete your data · QUITIN' };

export default function DataDeletionPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-10 text-sm leading-6 text-foreground">
      <p>
        <Link href="/" className="font-medium text-accent hover:underline">
          Back to QUITIN
        </Link>
      </p>
      <h1 className="text-2xl font-semibold">Delete your QUITIN data</h1>
      <p>You can remove your account and the data stored with it.</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Log in to QUITIN.</li>
        <li>Open Settings.</li>
        <li>Open the danger section and choose Delete account.</li>
        <li>Enter your password and confirm.</li>
      </ol>
      <p>
        If you signed in with Google or Facebook and cannot open Settings, email balimohamedamine3@gmail.com from the
        address on your account and ask us to delete it.
      </p>
    </main>
  );
}
