import Image from "next/image";
import Link from "next/link";

// Header and footer for the public pages (home, Terms, Privacy). Every "Sign in" goes to /start, which picks
// sign-up, sign-in or the dashboard. A plain link, so nothing is prefetched.

const Brand = ({ small = false }: { small?: boolean }) => (
  <Link className="teaser-brand" href="/" aria-label="Doc2Postdoc home">
    <Image src="/doc2postdoc.png" alt="" width={55} height={46} priority={!small} style={{ height: 46, width: "auto", flexShrink: 0 }} />
    <span className="teaser-brand-text">
      <span className="teaser-brand-name">Doc<span className="teaser-brand-num">2</span>Postdoc<span className="teaser-brand-sm">℠</span></span>
      <span className="teaser-brand-motto">Where the next step has already been taken</span>
    </span>
  </Link>
);

export const SignInButton = ({ className = "" }: { className?: string }) => <a className={`lp-signin ${className}`.trim()} href="/start">Sign in</a>;

export function SiteHeader() {
  return (
    <header className="teaser-nav lp-nav">
      <Brand />
      <nav className="lp-links" aria-label="Main navigation">
        <Link className="lp-wide" href="/#how">How it helps</Link>
        <Link className="lp-wide" href="/#services">Services</Link>
        <Link href="/#eyewee">eyewee</Link>
        <SignInButton />
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="teaser-footer">
      <Brand small />
      <span className="teaser-footer-powered">Powered by i4iSciences™</span>
      <nav className="teaser-footer-legal" aria-label="Legal">
        <Link href="/terms">Terms of Use</Link>
        <Link href="/privacy">Privacy Policy</Link>
      </nav>
      <span className="teaser-footer-contact">
        <span>Privacy: <a href="mailto:privacy@doc2postdoc.org">privacy@doc2postdoc.org</a></span>
        <span>General: <a href="mailto:hello@doc2postdoc.com">hello@doc2postdoc.com</a></span>
      </span>
    </footer>
  );
}
