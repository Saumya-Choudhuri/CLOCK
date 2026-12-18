import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | Zoneds",
  description:
    "Learn how Zoneds handles account, task, Google Calendar, and payment information.",
};

const sections = [
  {
    title: "Information we handle",
    paragraphs: [
      <>
        <strong>Account information.</strong> When you sign in with Google,
        Firebase Authentication processes your sign-in. Zoneds may receive your
        account identifier, name, email address, and profile image from Google.
        If you use another sign-in method, we may receive the account details
        that method provides. Zoneds does not receive your Google password.
      </>,
      <>
        <strong>Tasks and preferences.</strong> Task names, schedules, focus
        sessions, notes, reminders, and display preferences are stored in your
        browser&apos;s local storage. The app also stores a small local profile
        record, such as your account identifier, email address, and membership
        status. Task and focus records are not currently synced to a Zoneds
        server.
      </>,
      <>
        <strong>Google Calendar data.</strong> If you choose to connect Google
        Calendar, Zoneds requests the{" "}
        <code>https://www.googleapis.com/auth/calendar.events.owned</code>{" "}
        permission. This permission allows access to events on calendars you
        own. The current app uses it to create scheduled focus events in your
        primary calendar and to attempt to delete an event linked to a task when
        you remove or unsync that task. Zoneds does not currently list or read
        your existing calendar events. Event details you choose to sync, such as
        a task name, date, time, duration, and reminder setting, are sent
        directly from your browser to Google Calendar.
      </>,
      <>
        <strong>Payment information.</strong> If you purchase a paid plan,
        Razorpay processes the checkout and payment information. Zoneds sends
        the account and order details needed to create and verify a payment.
        Payment credentials, such as card or UPI details, are entered with
        Razorpay and are not handled by Zoneds.
      </>,
      <>
        <strong>Support messages.</strong> If you contact us, we receive the
        information and contact details you include in your message.
      </>,
    ],
  },
  {
    title: "How we use and share information",
    paragraphs: [
      <>
        We use information to provide sign-in, focus-planning features, calendar
        syncing when you request it, paid-plan checkout, customer support, and
        service security.
      </>,
      <>
        We share information with Google when you use Google sign-in or ask
        Zoneds to create or remove a Calendar event, with Firebase for
        authentication, and with Razorpay when you use paid checkout. These
        providers process information under their own privacy terms. We do not
        sell Google user data or use it for advertising. We do not use Google
        Calendar data for purposes unrelated to the feature you request.
      </>,
      <>
        We may disclose information if required by law or when reasonably
        necessary to protect users, the service, or our legal rights.
      </>,
    ],
  },
  {
    title: "Storage, retention, and your choices",
    paragraphs: [
      <>
        Task, focus, and preference data is kept in local storage on the browser
        and device where you use Zoneds. You can remove it in the app where
        available or clear this site&apos;s browser data. Clearing browser data
        may also sign you out.
      </>,
      <>
        A Google Calendar access token is kept in session storage in your
        browser, not sent to a Zoneds server, and is treated as expired after
        approximately 55 minutes. Disconnecting Calendar in Zoneds clears the
        locally stored token and stops future syncing. To revoke Zoneds&apos;
        Google access, remove it from your{" "}
        <a
          href="https://myaccount.google.com/connections"
          className="underline underline-offset-4"
        >
          Google Account connections
        </a>
        . Disconnecting or revoking access does not delete events already
        created in Google Calendar. Remove those events in Google Calendar;
        deletion initiated in Zoneds may fail if authorization is no longer
        available.
      </>,
      <>
        We retain information for as long as needed to provide the service and
        meet legal obligations. For help with account-related data or a deletion
        request, contact us using the address below. Data held by Google,
        Firebase, or Razorpay is also subject to that provider&apos;s retention
        practices.
      </>,
    ],
  },
  {
    title: "Security",
    paragraphs: [
      <>
        We use the service providers and browser-based controls described above
        to provide Zoneds. Information stored in your browser is subject to the
        security of your device and browser. No method of transmission or
        storage is completely secure.
      </>,
    ],
  },
  {
    title: "Changes and contact",
    paragraphs: [
      <>
        We may update this policy as Zoneds changes. The date at the top shows
        when it was most recently revised. Questions or privacy requests can be
        sent to{" "}
        <a
          href="mailto:contact@zoneds.works"
          className="underline underline-offset-4"
        >
          contact@zoneds.works
        </a>
        .
      </>,
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen px-5 py-12 sm:px-8 sm:py-16">
      <article className="mx-auto max-w-3xl rounded-3xl border border-black/10 bg-white/90 p-6 shadow-sm sm:p-10">
        <Link
          href="/"
          className="text-sm font-semibold text-zon-primary hover:underline"
        >
          Zoneds
        </Link>
        <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-3 text-sm text-zon-on-variant/70">
          Last updated: December 18, 2026
        </p>
        <p className="mt-6 leading-7 text-zon-on-variant">
          This policy explains how Zoneds handles information when you use our
          focus-planning app and website. It applies to information processed
          through Zoneds and the features described here.
        </p>

        <div className="mt-10 space-y-9">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-xl font-semibold">{section.title}</h2>
              <div className="mt-3 space-y-4 leading-7 text-zon-on-variant">
                {section.paragraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </article>
    </main>
  );
}
