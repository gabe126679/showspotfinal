import { useEffect } from "react";

const CONTACT = "gabe@albanyfirst.org";

export function Privacy() {
  useEffect(() => { document.title = "Privacy Policy | ShowSpot"; }, []);
  return (
    <div className="page narrow prose">
      <h1>Privacy Policy</h1>
      <p className="muted">Last updated November 29, 2026</p>
      <p>ShowSpot is run by Albany First, based in Troy, New York. This policy covers the ShowSpot iPhone app and the ShowSpot website (showspot.albanyfirst.org).</p>
      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your name, email address and password (stored securely by our authentication provider; we never see your password).</li>
        <li><strong>Tickets:</strong> the shows you reserve or buy tickets for, your ticket codes, and when a ticket is checked in at the door.</li>
        <li><strong>Profile content:</strong> if you're an artist or venue, the photos, songs and details you choose to upload.</li>
        <li><strong>Activity in the app:</strong> follows, ratings, tips, messages and show votes.</li>
        <li><strong>Location:</strong> the app may use your location, with your permission, to show venues and shows near you. It isn't stored on our servers.</li>
        <li><strong>Payments:</strong> when paid features are live, card payments are handled by Stripe. We never see or store your full card number.</li>
      </ul>
      <h2>How we use it</h2>
      <p>To run ShowSpot: issuing and checking tickets, emailing you your tickets, showing your profile, connecting fans with artists and venues, and keeping the service secure. We don't sell your personal information or use it for third-party advertising.</p>
      <h2>Who we share it with</h2>
      <p>Service providers that host and operate ShowSpot (such as Supabase for our database and sign-in, our email provider for ticket emails, and Stripe for payments). The venue and organizers of a show can see the names on tickets for that show so they can check people in.</p>
      <h2>Guest tickets</h2>
      <p>If you reserve a ticket without signing up, we create a basic ShowSpot account linked to your email so your ticket is saved. You can sign in later with that email to see it, or ask us to delete it.</p>
      <h2>Your choices</h2>
      <p>You can update your profile in the app, and you can ask us to access or delete your account and data at any time by emailing <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      <h2>Children</h2>
      <p>ShowSpot isn't directed at children under 13, and we don't knowingly collect their information.</p>
      <h2>Changes</h2>
      <p>If we change this policy, we'll update the date above and, for significant changes, let you know in the app or by email.</p>
      <h2>Contact</h2>
      <p>Questions? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </div>
  );
}

export function Support() {
  useEffect(() => { document.title = "Support | ShowSpot"; }, []);
  return (
    <div className="page narrow prose">
      <h1>Support</h1>
      <p>Need help with a ticket, your account, or the app? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and we'll get back to you, usually within a day.</p>
      <h2>Common questions</h2>
      <h3>Where's my ticket?</h3>
      <p>It's in the email we sent when you reserved it, and in your account: log in with the same email on this site or in the app. Check your spam folder if you don't see the email.</p>
      <h3>I reserved as a guest. How do I log in?</h3>
      <p>Go to <a href="/account">Your ShowSpot</a>, choose “Email me a link,” and enter the email you used.</p>
      <h3>Can I give a ticket to a friend?</h3>
      <p>Yes. Each ticket has its own QR code and link. Send your friend their ticket's link.</p>
      <h3>How do I delete my account?</h3>
      <p>Email us from the address on your account and we'll delete it and your data.</p>
    </div>
  );
}

export function Terms() {
  useEffect(() => { document.title = "Terms of Service | ShowSpot"; }, []);
  return (
    <div className="page narrow prose">
      <h1>Terms of Service</h1>
      <p className="muted">Last updated November 29, 2026</p>
      <p>These terms cover your use of ShowSpot (the iPhone app and showspot.albanyfirst.org), run by Albany First in Troy, New York. By using ShowSpot you agree to them.</p>
      <h2>What ShowSpot is</h2>
      <p>ShowSpot is a platform that lets venues and artists list live shows and sell or give away tickets, and lets fans find shows, get tickets, and support artists. ShowSpot is not the organizer of the shows listed on it.</p>
      <h2>Tickets</h2>
      <ul>
        <li>The venue or organizer selling a ticket is the seller. They set the price and are responsible for the show, refunds, cancellations and entry rules (like age limits).</li>
        <li>Payments are processed by Stripe on the seller's behalf. Charges appear under the seller's name.</li>
        <li>Each ticket has a unique QR code that can be checked in once. Keep it private; anyone holding it can use it.</li>
        <li>For refunds or questions about a show, contact the venue. If you can't reach them, email us and we'll help where we can.</li>
      </ul>
      <h2>Venues and artists</h2>
      <ul>
        <li>You're responsible for the accuracy of the shows, prices and content you post, and for delivering the shows you sell tickets to.</li>
        <li>Only post content you have the rights to.</li>
        <li>To get paid you'll connect a Stripe account and agree to Stripe's terms.</li>
      </ul>
      <h2>Your account</h2>
      <p>Keep your login secure. Don't use ShowSpot to break the law, harass people, or post content that isn't yours. We may remove content or accounts that do.</p>
      <h2>Disclaimers</h2>
      <p>ShowSpot is provided as is. To the extent the law allows, Albany First isn't liable for shows that are changed, cancelled or not as described, or for indirect losses from using ShowSpot.</p>
      <h2>Changes</h2>
      <p>We may update these terms; we'll change the date above and tell you about significant changes.</p>
      <h2>Contact</h2>
      <p><a href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
    </div>
  );
}
