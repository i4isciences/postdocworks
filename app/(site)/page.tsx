import type { Metadata } from "next";
import Image from "next/image";
import { SiteFooter, SiteHeader, SignInButton } from "@/components/site/SiteChrome";
import "./landing.css";

export const metadata: Metadata = {
  title: "Doc2Postdoc | Where the next step has already been taken",
  description: "Doc2Postdoc connects PhD researchers, postdocs and faculty: find people in your field and build your profile. eyewee, an AI helper for research, is in early access for PhD researchers and postdocs.",
};

// Only say what works today. Anything switched off in the dashboard is marked "Opening soon" here.
const HELPS = [
  ["PhD students", "Facing the move to a postdoc", ["Find postdocs in your field who have already made a move like yours", "Send a connection request and choose who you talk to", "Ask a faculty member to endorse you"]],
  ["Postdocs", "In a new lab, city or country", ["Find peers and people in your field", "Build a profile that shows your publication record and professional profile", "Help the PhD students coming after you"]],
  ["Faculty", "Free during the free phase", ["Endorse your students and postdocs", "Answer an endorsement request from your dashboard", "Connect with people in your field"]],
] as const;

const SERVICES = [
  ["Your profile and badges", "", "Add a publication record and a professional profile to become a Verified member. Verified means you linked both. It does not confirm your identity, role or institution."],
  ["Peerhello: peer matching", "", "Find people by field, career stage, place and language. Send a connection request, and keep your network in one place."],
  ["Faculty endorsements", "", "Name a faculty member. We email them a request, with one reminder, and record their answer."],
  ["Your member page", "", "A link with your member ID. The public page is off until you turn it on, and you choose which badges it shows."],
  ["Say hello", "Opening soon", "Ask for a short conversation with a peer who is free. Saying “Not now” has no penalty."],
  ["Landra: travel help", "Opening soon", "Help around the move and travel, such as a trusted companion for an airport pickup and the first days in a new city."],
] as const;

const EYEWEE = [
  ["Ask eyewee", "Chat in your own language, search PubMed, read your files, and draft letters or decks."],
  ["Gap check and Deck Studio", "Check a finding against PubMed, sequence archives and public datasets, then build decks."],
  ["Document Search", "Find and read papers."],
  ["Lab Reminders", "Be reminded to step away and run your real experiment."],
] as const;

const STEPS = [
  ["Sign up", "Choose PhD student, postdoc or faculty, then confirm your email."],
  ["Finish your profile", "Add your career stage and field. Everything personal beyond that is optional."],
  ["Use your dashboard", "Find people, build your badges and manage your network."],
  ["Connect eyewee", "Only if you choose to. You can disconnect at any time."],
] as const;

export default function Home() {
  return (
    <main className="teaser-site lp">
      <SiteHeader />

      <section className="story story-dark" aria-labelledby="lp-title">
        <div className="story-inner">
          <div className="story-copy">
            <p className="lp-eyebrow gold">For PhD students, postdocs and faculty</p>
            <h1 id="lp-title">Where the next step has already been taken.</h1>
            <p className="story-sub">Meet people one step ahead of you, and get help with what comes with the move.</p>
            <p className="lp-actions"><SignInButton className="big" /><a className="lp-ghost" href="#how">See how it helps</a></p>
          </div>
        </div>
        <div className="story-frame">
          <iframe src="/animations/d2p-1-your-next-step.html?noend&nocap" title="Animation: a postdoc up late at night with a rejection on the screen, and a friendly ring who sits beside them." tabIndex={-1} />
        </div>
      </section>

      <section className="lp-section lp-intro" aria-labelledby="lp-what">
        <p className="lp-eyebrow">What is Doc2Postdoc?</p>
        <h2 id="lp-what">Nobody around you may have done this exact thing before. Someone, somewhere, has.</h2>
        <p>A postdoc in virology and a postdoc in theoretical physics do not face the same job market, visa process or lab. Doc2Postdoc helps you find people in your own field, with an AI helper, eyewee, beside you. It is free to join.</p>
        <ul className="lp-moments">
          <li>“I need a lab or a facility, and I do not know who to ask.”</li>
          <li>“I want a peer who made the same move from PhD to postdoc.”</li>
          <li>“I am new to the city and the lab and need local answers.”</li>
          <li>“I am travelling and could use a trusted hand at the other end.”</li>
        </ul>
      </section>

      <section className="lp-section" id="how" aria-labelledby="lp-how">
        <p className="lp-eyebrow">How it helps</p>
        <h2 id="lp-how">Wherever you are on the path</h2>
        <div className="lp-grid three">
          {HELPS.map(([who, line, points]) => (
            <article className="lp-card" key={who}>
              <h3>{who}</h3>
              <p className="lp-card-line">{line}</p>
              <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section" id="services" aria-labelledby="lp-services">
        <p className="lp-eyebrow">Services</p>
        <h2 id="lp-services">Everything in one dashboard</h2>
        <div className="lp-grid three">
          {SERVICES.map(([title, soon, copy]) => (
            <article className="lp-card" key={title}>
              {soon && <span className="lp-soon">{soon}</span>}
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
        <p className="lp-center"><SignInButton className="big" /></p>
      </section>

      <section className="lp-eyewee" id="eyewee" aria-labelledby="lp-eyewee">
        <div className="lp-section">
          <span className="lp-wordmark"><Image src="/eyewee-wordmark.svg" alt="eyewee" width={190} height={35} /></span>
          <h2 id="lp-eyewee">You say it. eyewee helps you carry it.</h2>
          <p>Your AI helper for the hard moments in research. It speeds up your work; it never replaces you.</p>
          <p><strong>eyewee for faculty accounts: Coming soon.</strong></p>
          <div className="lp-grid two">
            {EYEWEE.map(([title, copy]) => (
              <article className="lp-card" key={title}><h3>{title}</h3><p>{copy}</p></article>
            ))}
          </div>
          <p className="lp-note">eyewee is in early access, with its own sign-in, access code and daily message limit. eyewee can be wrong, so check its answers before you rely on them. Linking it to your Doc2Postdoc account is your choice, and you can disconnect at any time.</p>
          <p className="lp-center"><SignInButton className="big" /></p>
        </div>
      </section>

      <section className="lp-section lp-last" aria-labelledby="lp-steps">
        <p className="lp-eyebrow">Getting started</p>
        <h2 id="lp-steps">Four steps</h2>
        <ol className="lp-grid four lp-steps">
          {STEPS.map(([title, copy], index) => (
            <li className="lp-card" key={title}><span className="lp-num">{index + 1}</span><h3>{title}</h3><p>{copy}</p></li>
          ))}
        </ol>
      </section>

      <section className="story story-light" aria-labelledby="lp-end">
        <div className="story-inner">
          <div className="story-copy">
            <h2 id="lp-end">Shared, the weight gets lighter.</h2>
            <p className="story-sub">Grants. Visas. Rejections. Rent. Nobody should carry it alone.</p>
            <p className="lp-actions"><SignInButton className="big dark" /></p>
          </div>
        </div>
        <div className="story-frame">
          <iframe src="/animations/d2p-2-the-weight-shared.html?noend&nocap" title="Animation: a postdoc carries grants, visas, rejections and rent. Two friends arrive and the weight becomes light." loading="lazy" tabIndex={-1} />
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
