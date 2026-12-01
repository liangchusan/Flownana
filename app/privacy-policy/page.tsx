import { LegalHeader } from "@/components/layout/legal-header";
import { PrivacySettingsTrigger } from "@/components/analytics/privacy-settings-trigger";

export const metadata = {
  title: "Privacy Policy | Flownana",
};

export default function PrivacyPolicyPage() {
  const lastUpdated = "December 1, 2026";

  return (
    <div className="min-h-screen bg-background">
      <LegalHeader />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="mb-10">
          <div className="inline-flex items-center rounded-xl border border-stone-200/50 px-3 py-1 text-xs text-stone-600">
            Legal
          </div>
          <h1 className="mb-3 mt-4 text-4xl font-bold text-stone-900 md:text-5xl">Privacy Policy</h1>
          <p className="text-sm text-stone-500">Last updated: {lastUpdated}</p>
        </div>

        <div className="rounded-2xl border border-stone-200/50 bg-white p-6 sm:p-8">
          <div className="prose prose-stone max-w-none prose-headings:scroll-mt-24 prose-h2:text-2xl prose-h2:font-bold prose-h3:text-lg prose-h3:font-semibold prose-p:leading-relaxed">
          <p>
            This Privacy Policy explains how Flownana (“Flownana”, “we”, “us”, “our”) collects, uses, shares, and
            protects information when you use our website and services (the “Services”).
          </p>

          <h2 id="information-we-collect">1. Information We Collect</h2>
          <h3>1.1 Information you provide</h3>
          <ul>
            <li>
              <strong>Account information</strong>: when you sign in (e.g., via Google), we may receive your name, email
              address, and profile image.
            </li>
            <li>
              <strong>Content</strong>: prompts you enter, images you upload, and outputs you generate (videos, images,
              music/audio).
            </li>
            <li>
              <strong>Support communications</strong>: information you send us when contacting support.
            </li>
          </ul>

          <h3>1.2 Information collected automatically</h3>
          <ul>
            <li>
              <strong>Usage data</strong>: pages visited, actions taken, and feature usage.
            </li>
            <li>
              <strong>Device and log data</strong>: IP address, browser type, device identifiers, and timestamps.
            </li>
            <li>
              <strong>Cookies and similar technologies</strong>: used to operate the Services and remember preferences.
            </li>
          </ul>

          <h3 id="signup-credits">New-account credit eligibility and abuse prevention</h3>
          <p>
            Eligible new accounts may receive 10 promotional credits, valid for 30 days. Eligibility
            requires an IP location in the United States, Japan, South Korea, Taiwan, Germany, France,
            or the United Kingdom. Only the first new account registered from the same IP address
            within a 72-hour window can qualify. Other accounts can still register and purchase credits.
          </p>
          <p>
            We use our hosting platform&apos;s IP address and country information at registration to
            apply these rules. We store a keyed hash of the IP, rather than the original address,
            in a separate abuse-prevention record. The restriction expires after 72 hours; expired
            records are removed by daily maintenance, including after account deletion. We retain
            the eligibility outcome and any credit grant with your account. These essential checks
            apply independently of analytics choices, and the IP and its hash are not sent to Google Analytics.
          </p>

          <h2 id="analytics">Google Analytics and your choices</h2>
          <p>
            We use Google Analytics to measure visits, account creation, pricing interest, checkout, verified
            purchases, and successful image or video creation. Google receives cookie identifiers, session
            identifiers, limited page information, and relevant transaction amounts and product names.
            We do not send your prompts, uploaded content, raw email address, payment card details, or account ID to Analytics.
            Google signals and ad personalization are disabled in this measurement setup.
          </p>
          <p>
            Analytics and ad measurement are enabled by default for visits identified as coming from
            the United States or Taiwan, unless you have rejected them or sent Global Privacy Control.
            We display a notice and you can choose Reject in Privacy settings at any time.
            Other or unidentified regions require Allow. Default operation is recorded as a regional
            policy, separately from an explicit Allow. After sign-in with a verified email,
            we use advertising cookies and send Google a SHA-256 hashed version of your verified email
            with verified purchases to match advertising interactions with purchases, including activity
            before and after sign-in. A hashed email is still user data used for matching. This choice
            is recorded for each purpose; it does not enable personalized advertising or remarketing.
            Before sign-in, regional defaults or your Allow choice cover browser measurement without an email.
            In eligible regions we bind measurement permission to your verified account automatically;
            in other regions can choose Allow before sign-in. That choice lasts up to 180 days and binds only to the first verified account, so no second Allow is needed. Switching accounts does not reuse it. Reject withdraws both permissions.
            We retain your account-bound permission and its version and time until withdrawal or account
            deletion; a regional account permission expires after 180 days and its eligibility is
            checked again before renewal. You can reject or withdraw without affecting sign-in, generation, or payment.
            Withdrawal stops subsequent sharing once confirmed by our server; an already-started send
            may finish first. If offline, we retry when online. Previously shared data is not automatically
            deleted; contact us to request deletion. Google processes and retains data under its policies
            and our configured retention period.
          </p>
          <p>
            Basic analytics is enabled by default for visits identified as coming from the United States
            or Taiwan, unless you have rejected it. For other or unidentified regions, we ask you to choose first.
            Global Privacy Control turns analytics off. Open Privacy settings from the account menu, navigation, or website footer to allow, reject, or withdraw analytics
            at any time. This does not disable essential sign-in or payment functionality. Withdrawal stops future
            collection; it does not automatically delete information already sent. If you are offline, we retry the
            server withdrawal when your connection returns. We also use an essential preference cookie, lasting up
            to 180 days, to prevent old analytics context from being used during sign-in when measurement is
            disabled or withdrawal is pending. It contains no advertising, session, or account identifier.
          </p>
          <p>
            When analytics and ad measurement are allowed, we remember the first recognized Google Ads
            campaign in this browser for up to 72 hours. If you create an account during that period,
            we keep the campaign identifier and the time and basis of collection with your account
            until you withdraw permission or delete the account. A first-party withdrawal cookie lets
            this browser request removal after sign-out. You can also withdraw while signed in.
          </p>
          <p><PrivacySettingsTrigger className="rounded-ui text-sm underline underline-offset-4 transition-all duration-300 hover:text-text-secondary active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Open privacy settings</PrivacySettingsTrigger></p>
          <p>
            Google processes analytics information under its own policies. Learn more about
            {" "}<a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses information from partner sites</a>.
          </p>

          <h2 id="how-we-use">2. How We Use Information</h2>
          <ul>
            <li>
              <strong>Provide and operate</strong> the Services, including generating content you request.
            </li>
            <li>
              <strong>Improve</strong> the Services, reliability, and user experience.
            </li>
            <li>
              <strong>Communicate</strong> with you about updates, security, and support requests.
            </li>
            <li>
              <strong>Prevent fraud and abuse</strong>, enforce our policies, and protect our users.
            </li>
            <li>
              <strong>Comply with legal obligations</strong>.
            </li>
          </ul>

          <h2 id="how-we-share">3. How We Share Information</h2>
          <p>We do not sell your personal information. We may share information in the following situations:</p>
          <ul>
            <li>
              <strong>Service providers</strong>: vendors that help us operate the Services (e.g., hosting, analytics,
              authentication, and payment processing).
            </li>
            <li>
              <strong>AI model and infrastructure providers</strong>: to generate content, we may send prompts and
              uploaded inputs to third-party AI providers and return outputs to you.
            </li>
            <li>
              <strong>Legal</strong>: if required by law or to protect rights, safety, and security.
            </li>
            <li>
              <strong>Business transfers</strong>: in connection with a merger, acquisition, or sale of assets.
            </li>
          </ul>

          <h2 id="content-and-outputs">4. Your Content and AI Outputs</h2>
          <ul>
            <li>
              <strong>Inputs</strong>: prompts and uploaded images are used to provide the requested generation.
            </li>
            <li>
              <strong>Outputs</strong>: generated videos/images/music are returned to you and may be stored to support
              features like history and downloads.
            </li>
            <li>
              <strong>Training</strong>: we may use aggregated and de-identified data to improve the Services. If we use
              your content to improve models or systems in a way that is not de-identified, we will do so only as
              permitted by law and our agreements.
            </li>
          </ul>

          <h2 id="data-retention">5. Data Retention</h2>
          <p>
            We retain information for as long as necessary to provide the Services, comply with legal obligations,
            resolve disputes, and enforce agreements. Retention periods can vary depending on the type of data.
          </p>

          <h2 id="security">6. Security</h2>
          <p>
            We use reasonable administrative, technical, and organizational measures to protect information. No method
            of transmission or storage is 100% secure, so we cannot guarantee absolute security.
          </p>

          <h2 id="your-choices">7. Your Choices</h2>
          <ul>
            <li>
              <strong>Access and update</strong>: you may update certain account details through your sign-in provider.
            </li>
            <li>
              <strong>Cookies</strong>: you can control cookies through your browser settings.
            </li>
            <li>
              <strong>Delete</strong>: you can delete creations stored in your account history where supported by the
              product; you can also contact us to request deletion.
            </li>
          </ul>

          <h2 id="children">8. Children’s Privacy</h2>
          <p>
            The Services are not intended for children under 13 (or the minimum age required by your jurisdiction). We
            do not knowingly collect personal information from children.
          </p>

          <h2 id="international">9. International Transfers</h2>
          <p>
            If you access the Services from outside the United States, your information may be processed in countries
            with different data protection laws. We take steps designed to ensure appropriate safeguards.
          </p>

          <h2 id="changes">10. Changes to This Policy</h2>
          <p>
            We may update this Privacy Policy from time to time. We will post the updated version on this page and
            update the “Last updated” date.
          </p>

          <h2 id="contact">11. Contact Us</h2>
          <p>
            If you have questions about this Privacy Policy, contact us at{" "}
            <a href="mailto:support@flownana.com">support@flownana.com</a>.
          </p>
          </div>
        </div>
      </main>

    </div>
  );
}
