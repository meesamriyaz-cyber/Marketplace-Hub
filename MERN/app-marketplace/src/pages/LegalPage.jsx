import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import Footer from '@/components/layout/Footer';

const POLICIES = {
  privacy: {
    eyebrow: 'Legal',
    title: 'Privacy Policy',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'Information We Collect',
        body: 'When you create an account, request a trial, place an order, or submit a contact inquiry, we collect your name, email address, order history, and licensing identifiers (such as a hashed device ID and machine fingerprint) needed to deliver and protect your software license.',
      },
      {
        heading: 'Payments',
        body: 'Payments are processed securely by Razorpay. We do not store full card numbers, UPI PINs, or bank credentials on our servers. We retain payment reference IDs and order statuses to confirm purchases, issue licenses, and handle support or refund requests.',
      },
      {
        heading: 'How We Use Information',
        body: 'We use your information strictly to operate your account, manage trials and licenses, fulfill purchases, respond to support requests, prevent unauthorized license sharing, and comply with applicable tax or legal obligations.',
      },
      {
        heading: 'Cookies & Security',
        body: 'We use secure, HTTP-only session cookies to keep you signed in. All passwords, activation codes, and device secrets are stored using cryptographic hashing.',
      },
      {
        heading: 'Contact & Data Requests',
        body: 'To request access to, correction of, or deletion of your account data, please contact Cutting Edge Enterprises via our contact form before going live—replace this notice with your registered support email and business address.',
      },
    ],
  },
  terms: {
    eyebrow: 'Legal',
    title: 'Terms of Service',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'License Grant',
        body: 'Upon successful purchase of an application, Cutting Edge Enterprises grants you a non-exclusive, non-transferable license to install and use the application on one authorized device per license unless stated otherwise on the product page.',
      },
      {
        heading: 'Trials & Device Binding',
        body: 'Free trials run for the duration shown on the product listing and are tracked server-side. Licenses and trial activations are bound to a single device and may be transferred subject to a 24-hour cooldown.',
      },
      {
        heading: 'Accounts & Acceptable Use',
        body: 'You are responsible for keeping your account credentials secure. Attempting to bypass trial limits, share activation codes, reverse-engineer licensing checks, or abuse payment endpoints may result in license revocation.',
      },
      {
        heading: 'Pricing & Availability',
        body: 'Prices are listed in INR (₹) unless specified otherwise. We reserve the right to update product pricing, features, or availability for future orders without affecting already-activated licenses.',
      },
      {
        heading: 'Liability & Governing Law',
        body: 'Software is provided as described on its product page. Before launch, confirm your registered business entity details, liability terms, and governing jurisdiction with your legal advisor.',
      },
    ],
  },
  refunds: {
    eyebrow: 'Legal',
    title: 'Refund & Cancellation Policy',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'Try Before You Buy',
        body: 'We offer free trial periods on eligible applications so you can evaluate compatibility and features before purchasing a full license.',
      },
      {
        heading: 'Order Cancellations',
        body: 'Pending, unpaid orders may be cancelled prior to payment completion. Once a payment is captured and a digital license is activated, orders cannot be cancelled automatically from the storefront.',
      },
      {
        heading: 'Refund Eligibility',
        body: 'If you experience a duplicate charge, failed activation that our support team cannot resolve, or a technical defect preventing the app from functioning as described, contact us within 7 days of purchase with your Order ID and Razorpay Payment ID.',
      },
      {
        heading: 'Processing Timeline',
        body: 'Approved refunds are returned to the original payment method via Razorpay, typically within 5–7 business days depending on your bank or card issuer. Associated software licenses are revoked upon refund.',
      },
    ],
  },
  delivery: {
    eyebrow: 'Legal',
    title: 'Digital Delivery Policy',
    updated: 'December 28, 2026',
    sections: [
      {
        heading: 'No Physical Shipping',
        body: 'All products sold on Cutting Edge Apps are digital software applications and licenses. No physical items are shipped.',
      },
      {
        heading: 'Delivery Timeline',
        body: 'Upon successful payment confirmation from Razorpay (instant in most cases), your order is marked paid in your Orders page and your application license is activated automatically.',
      },
      {
        heading: 'Accessing Your App',
        body: 'Sign in to your account to view your order history, download eligible installers, and generate single-use activation codes for your authorized device.',
      },
      {
        heading: 'Delivery Issues',
        body: 'If your payment succeeded but your license does not appear as active within a few minutes, please reach out through our contact form with your Order ID and payment reference.',
      },
    ],
  },
};

export default function LegalPage({ type = 'privacy' }) {
  const policy = POLICIES[type] || POLICIES.privacy;

  return (
    <>
      <section className="section-container py-12 sm:py-16">
        <Link to="/" className="inline-flex items-center gap-2 text-xs uppercase tracking-[.12em] text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          Back to marketplace
        </Link>

        <div className="mt-8 max-w-3xl">
          <div className="eyebrow text-[#a9d0b8]">{policy.eyebrow}</div>
          <h1 className="display mt-3 text-4xl leading-none text-foreground sm:text-5xl">{policy.title}</h1>
          <p className="mt-3 text-xs text-muted-foreground">Last updated: {policy.updated}</p>

          <div className="mt-8 rounded-2xl border border-[#e9c878]/30 bg-[#e9c878]/10 px-4 py-3 text-xs leading-5 text-[#e9c878]">
            Review note: confirm your registered business name, support email, phone number, address, and refund window before live payment approval.
          </div>

          <div className="mt-8 space-y-6">
            {policy.sections.map((section) => (
              <div key={section.heading} className="card-surface p-6">
                <h2 className="text-base font-semibold text-foreground">{section.heading}</h2>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{section.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}
