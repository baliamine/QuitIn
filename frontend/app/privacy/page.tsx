import Link from 'next/link';

export const metadata = { title: 'Privacy policy · QUITIN' };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-10 text-sm leading-6 text-foreground">
      <p>
        <Link href="/" className="font-medium text-accent hover:underline">
          Back to QUITIN
        </Link>
      </p>
      <h1 className="text-2xl font-semibold">Privacy policy</h1>
      <p className="text-muted">QUITIN stores the information you give us so the site can work.</p>
      <p>
        When you create an account we keep your name, email, username and password hash. If you sign in with Google or
        Facebook, we keep the email and name those services share, plus a link to that login.
      </p>
      <p>
        Your profile, posts, messages, applications and uploaded files (such as a profile photo or CV) are stored so you
        and the people you interact with can see them according to your settings.
      </p>
      <p>
        We do not sell your information. You can delete your account from Settings. To ask a question, email
        balimohamedamine3@gmail.com.
      </p>
    </main>
  );
}
