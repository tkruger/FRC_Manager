import Image from "next/image";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { TWO_FACTOR_DAYS, TWO_FACTOR_EXTRA_DAYS } from "@/lib/security/two-factor-rules";

export const metadata = { title: "Set up two-factor — FRC Manager" };

// Public: linked from emails, and from /two-factor/setup, where the rest of the app is closed.
// The app's screenshots (public/help/two-factor) are of a made-up account, with its QR code and key covered.
// Google Authenticator's screens are drawn here.

export default function TwoFactorGuidePage() {
  return (
    <LegalPage title="Set up two-factor with Google Authenticator" updatedLabel="Takes" updated="about 3 minutes">
      <p>
        With two-factor on, signing in takes your password <b>and</b> a 6-digit code from your phone. Someone who steals or guesses your
        password still can&apos;t see your students&apos; information. It works the same if you sign in with Google or Discord.
      </p>

      <div className="card space-y-2">
        <p className="font-semibold">Who needs it?</p>
        <ul>
          <li><b>FRC Manager super admins:</b> right away.</li>
          <li><b>Mentors and Head Mentors:</b> within {TWO_FACTOR_DAYS} days. After that, setting it up is the only thing you can do in the app.</li>
          <li><b>Team Leadership, Volunteer Coordinators and Integration Admins:</b> strongly recommended, because you can see everyone on the team.</li>
          <li><b>Everyone else:</b> optional, and a good idea.</li>
        </ul>
      </div>

      <p>
        <b>You&apos;ll need</b> your phone and, if you can, a computer. Only have your phone? Follow the notes marked <b>On one phone</b>.
        Other authenticator apps (Microsoft Authenticator, Apple Passwords, 1Password…) work too.
      </p>

      <Step n={1} title="Install Google Authenticator">
        <p>
          On your phone, get <b>Google Authenticator</b>, made by Google LLC, from
          the <a href="https://apps.apple.com/app/google-authenticator/id388497605" target="_blank" rel="noopener noreferrer">App Store</a> (iPhone)
          or <a href="https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2" target="_blank" rel="noopener noreferrer">Google Play</a> (Android).
          It&apos;s free. Similar-looking apps may charge you, so check the name.
        </p>
        <p>
          Open it. Sign in with your Google Account to keep your codes backed up if you change phones, or tap <b>Use without an account</b> to keep them only on this phone.
        </p>
      </Step>

      <Step n={2} title="Turn it on in FRC Manager">
        <p>
          On your computer, open <Link href="/settings/profile#two-factor">your Profile</Link>, go to <b>Two-factor authentication</b> and
          choose <b>Turn on</b>. Type your FRC Manager password if it asks. (If the app sent you to a setup page, the same box is there.)
        </p>
        <Shot src="1-turn-on" w={1248} h={318} alt="The Two-factor authentication box in Profile, marked Off, with a Turn on button" />
        <p>You&apos;ll see a square QR code.</p>
        <Shot src="2-scan" w={1248} h={1353} alt="The setup screen: a QR code, a key to type instead, and a box for the 6-digit code" caption="The QR code and key are covered here. Scan the one on your own screen." />
      </Step>

      <Step n={3} title="Scan the QR code with your phone">
        <p>In Google Authenticator, tap the <b>+</b> button, then <b>Scan a QR code</b>. Allow the camera if it asks, and point it at the QR code on your computer.</p>
        <div className="flex flex-wrap gap-6">
          <Drawing label="Tap +, then Scan a QR code">
            <div className="flex-1" />
            <Row>Scan a QR code</Row>
            <Row dim>Enter a setup key</Row>
            <div className="flex justify-end pt-2"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a73e8] text-2xl text-white">+</span></div>
          </Drawing>
          <Drawing label="Point the camera at the code">
            <div className="flex flex-1 items-center justify-center">
              <div className="flex h-28 w-28 items-center justify-center rounded-lg border-4 border-[#1a73e8] text-center text-[11px] text-[#5f6368]">QR code on your computer</div>
            </div>
            <p className="text-center text-[11px] text-[#5f6368]">Place the QR code inside the square</p>
          </Drawing>
          <Drawing label="FRC Manager and a 6-digit code appear">
            <div className="rounded-lg bg-[#f1f3f4] p-3">
              <p className="text-[11px] text-[#5f6368]">FRC Manager: you@example.com</p>
              <p className="pt-1 font-mono text-2xl text-[#1a73e8]">123 456</p>
            </div>
            <p className="pt-2 text-[11px] text-[#5f6368]">A new code every 30 seconds</p>
          </Drawing>
        </div>
        <p className="text-small text-(--color-text-secondary)">These three are drawings. The real app may look a little different.</p>
        <p>
          <b>On one phone:</b> you can&apos;t scan your own screen. Tap <b>Open it in your authenticator app</b> under the QR code. If nothing opens, tap <b>Copy key</b>, and in
          Google Authenticator tap <b>+</b> → <b>Enter a setup key</b>. Name it FRC Manager, paste the key, and leave the type on <b>Time based</b>.
        </p>
      </Step>

      <Step n={4} title="Type the code">
        <p>
          Back in FRC Manager, type the 6 digits your phone shows, without the space, and choose <b>Turn on</b>. If only a few seconds are left on the code, wait for the next one.
        </p>
      </Step>

      <Step n={5} title="Save your backup codes">
        <p>
          You get 10 backup codes. Each one signs you in once if you don&apos;t have your phone. <b>They&apos;re shown only now</b>, so choose <b>Copy</b> and put them in a
          password manager, or print them. Don&apos;t keep them only on your phone. Then choose <b>I&apos;ve saved them</b>.
        </p>
        <Shot src="3-backup-codes" w={1248} h={726} alt="Ten backup codes with Copy and I've saved them buttons" caption="Example codes." />
        <p>That&apos;s it. Two-factor is on.</p>
      </Step>

      <Step n={6} title="Next time you sign in">
        <p>After your password, Google or Discord, open Google Authenticator and type the code for FRC Manager.</p>
        <Shot src="4-sign-in" w={896} h={873} alt="The Enter your code screen, with a box to not ask again on this device for 30 days" />
        <p>
          On your own phone or computer, tick <b>Don&apos;t ask on this device for 30 days</b>. Never tick it on a shared or school computer.
          Any other device where you&apos;re signed in asks for a code too, once.
        </p>
      </Step>

      <h2 className="font-semibold">If something goes wrong</h2>
      <ul>
        <li><b>&quot;That code isn&apos;t right&quot;:</b> each code works once, so wait for a new one. If it keeps happening, turn on automatic date and time in your phone&apos;s settings: codes depend on the clock. After 10 wrong codes you have to wait 15 minutes.</li>
        <li><b>Lost your phone:</b> choose <b>Use a backup code</b> when you sign in.</li>
        <li>
          <b>Lost your phone and your backup codes:</b> ask a Head Mentor on your team to use <b>Reset two-factor</b> in Team members. If you&apos;re the only Head Mentor, ask an FRC Manager admin.
          Mentors then have {TWO_FACTOR_EXTRA_DAYS} days to set it up again, or longer if their first deadline is later.
        </li>
        <li><b>New phone:</b> while you still have the old one, turn two-factor off in your Profile, then on again with the new phone.</li>
        <li>
          <b>Out of time and don&apos;t have your phone with you:</b> another Head Mentor on your team can give you {TWO_FACTOR_EXTRA_DAYS} more days in Team members. If you&apos;re the only
          Head Mentor, an FRC Manager admin can.
        </li>
        <li><b>Never share a code.</b> Nobody from your team or FRC Manager will ask you for one.</li>
      </ul>
    </LegalPage>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-semibold text-(--color-text-primary)">{n}. {title}</h2>
      {children}
    </section>
  );
}

function Shot({ src, w, h, alt, caption }: { src: string; w: number; h: number; alt: string; caption?: string }) {
  return (
    <figure className="max-w-lg space-y-1.5">
      <Image src={`/help/two-factor/${src}.png`} alt={alt} width={w} height={h} sizes="(min-width: 640px) 512px, 92vw" className="h-auto w-full rounded-lg border border-(--color-border)" />
      {caption && <figcaption className="text-small text-(--color-text-secondary)">{caption}</figcaption>}
    </figure>
  );
}

/** A sketch of Google Authenticator on a phone */
function Drawing({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="w-48 space-y-2">
      <div className="flex h-64 flex-col rounded-3xl border-4 border-[#3c4043] bg-white p-3 text-[#202124]" aria-hidden>
        <p className="pb-3 text-center text-xs font-medium">Google Authenticator</p>
        {children}
      </div>
      <figcaption className="text-center text-small text-(--color-text-primary)">{label}</figcaption>
    </figure>
  );
}

function Row({ dim = false, children }: { dim?: boolean; children: React.ReactNode }) {
  return <p className={`mt-1.5 rounded-full px-3 py-1.5 text-right text-xs ${dim ? "bg-[#f1f3f4] text-[#5f6368]" : "bg-[#d2e3fc] font-semibold text-[#174ea6]"}`}>{children}</p>;
}
