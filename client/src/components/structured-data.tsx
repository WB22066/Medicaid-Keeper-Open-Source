import { useEffect } from "react";
import { APP_NAME, APP_URL } from "../config/app-config";

interface OrganizationData {
  name: string;
  url: string;
  logo?: string;
  description?: string;
  contactPoint?: {
    telephone: string;
    email: string;
    contactType: string;
  };
}

interface WebsiteData {
  name: string;
  url: string;
  description: string;
  publisher: OrganizationData;
}

interface FAQData {
  question: string;
  answer: string;
}

interface BreadcrumbItem {
  name: string;
  url: string;
}

interface StructuredDataProps {
  organization?: OrganizationData;
  website?: WebsiteData;
  faqs?: FAQData[];
  breadcrumbs?: BreadcrumbItem[];
}

export function StructuredData({ organization, website, faqs, breadcrumbs }: StructuredDataProps) {
  useEffect(() => {
    // Remove existing structured data
    const existingScripts = document.querySelectorAll('script[data-structured-data="true"]');
    existingScripts.forEach(script => script.remove());

    const scripts: string[] = [];

    // Organization schema
    if (organization) {
      const orgSchema = {
        "@context": "https://schema.org",
        "@type": "Organization",
        "name": organization.name,
        "url": organization.url,
        "description": organization.description,
        "logo": organization.logo,
        "contactPoint": organization.contactPoint ? {
          "@type": "ContactPoint",
          "telephone": organization.contactPoint.telephone,
          "email": organization.contactPoint.email,
          "contactType": organization.contactPoint.contactType
        } : undefined
      };
      scripts.push(JSON.stringify(orgSchema));
    }

    // Website schema
    if (website) {
      const websiteSchema = {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": website.name,
        "url": website.url,
        "description": website.description,
        "publisher": {
          "@type": "Organization",
          "name": website.publisher.name,
          "url": website.publisher.url
        }
      };
      scripts.push(JSON.stringify(websiteSchema));
    }

    // FAQ schema
    if (faqs && faqs.length > 0) {
      const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": faqs.map(faq => ({
          "@type": "Question",
          "name": faq.question,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": faq.answer
          }
        }))
      };
      scripts.push(JSON.stringify(faqSchema));
    }

    // Breadcrumb schema
    if (breadcrumbs && breadcrumbs.length > 0) {
      const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": breadcrumbs.map((item, index) => ({
          "@type": "ListItem",
          "position": index + 1,
          "name": item.name,
          "item": item.url
        }))
      };
      scripts.push(JSON.stringify(breadcrumbSchema));
    }

    // Add all scripts to the head
    scripts.forEach(scriptContent => {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-structured-data', 'true');
      script.textContent = scriptContent;
      document.head.appendChild(script);
    });

    // Cleanup function
    return () => {
      const scripts = document.querySelectorAll('script[data-structured-data="true"]');
      scripts.forEach(script => script.remove());
    };
  }, [organization, website, faqs, breadcrumbs]);

  return null; // This component doesn't render anything
}

// Predefined structured data configurations
function getBaseUrl(): string {
  if (APP_URL) return APP_URL;
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

export function getStructuredDataConfigs() {
  const baseUrl = getBaseUrl();
  return {
    organization: {
      name: APP_NAME,
      url: baseUrl,
      description: "Secure platform for Medicaid work requirements compliance tracking and reporting for 2027 federal mandates.",
      logo: `${baseUrl}/assets/images/favicon.svg`,
    },

    website: {
      name: APP_NAME,
      url: baseUrl,
      description: "Secure, user-friendly platform to track activities, manage exemptions, and deliver real-time compliance reporting for 2027 federal Medicaid work requirements.",
      publisher: {
        name: APP_NAME,
        url: baseUrl
      }
    },
  };
}

export const structuredDataConfigs = {
  ...getStructuredDataConfigs(),
  
  homeFAQs: [
    {
      question: "What are the core modules?",
      answer: "Enrollee Compliance, State Compliance Platform, and Front-End + Integration layer for existing Medicaid systems."
    },
    {
      question: "Who is this for?",
      answer: "State Medicaid agencies, their systems integrators and contractors, and community partners supporting enrollees."
    },
    {
      question: "Is it accessible?",
      answer: "Yes. Designed mobile-first with WCAG/Section 508 in mind, multilingual UI, and assistive-technology friendly patterns."
    }
  ],

  faqPageFAQs: [
    {
      question: "What is your pricing model?",
      answer: `${APP_NAME} is offered under a fixed-price licensing and implementation model designed for predictable state budgeting. Pricing Components: Phase 1 – Planning: Fixed-price engagement covering requirements discovery, state authentication and authorization design, and data-exchange planning. Phase 2 – Implementation: Fixed-price development (if needed) and configuration based on the approved plan in phase 1. Annual License: $1 per beneficiary per year for ${APP_NAME} usage. Third-Party Services: Hosting, telecommunications (SMS/email), and other external tools are billed at cost based on actual usage. This approach ensures transparency and scalability without per-transaction fees or variable license tiers. ${APP_NAME}'s fixed-price approach is grounded in over three decades of experience delivering complex technology projects on time and within budget. The same disciplined planning, cost transparency, and delivery processes are being carried forward into ${APP_NAME} implementations.`
    },
    {
      question: "Will the tool support Medicaid AND SNAP community engagement?",
      answer: "Future. While the current release focuses on Medicaid work and exemption management, the architecture is designed to extend seamlessly to SNAP through the BenefitKeeper expansion. Pricing for SNAP will follow a similar fixed-price, per-beneficiary model once implemented."
    },
    {
      question: "Will you be providing data sources in addition to the ones provided by the state?",
      answer: `No. ${APP_NAME} does not introduce external data sources into eligibility or compliance processes. However, it can ingest optional data feeds (Enrollment, Activities, Exemptions) via batch uploads or APIs as needed by the state. Batch load capabilities are already in place and currently support enrollee, activity, and exemption uploads for onboarding and reporting. The system's goal is to centralize and validate information already available to the state to prevent duplicate data entry by enrollees.`
    },
    {
      question: "Will the tool integrate with state data sources?",
      answer: `Yes. Integration with state eligibility and enrollment systems is a core design element. During the Planning Phase, the specific state systems will be reviewed to determine the best approach for real-time integration. Batch csv file operations for bi-directional data synchronization are already in place, supporting automated exchange of enrollee, activity, and exemption data between ${APP_NAME} and state systems. ${APP_NAME}'s open architecture can support secure API and batch interfaces to: State eligibility and enrollment systems; Contractor or partner systems managing activities and exemptions; Secure document storage (Currently using Amazon S3). All data exchanges comply with state security and BAA requirements.`
    },
    {
      question: "How can the client interact with your tool?",
      answer: `${APP_NAME} provides multi-channel access: Web App: Full enrollee and caseworker portals (ADA/508 compliant). Mobile Web: Optimized responsive interface (no app installation required). Future IOS/Android app may be offered. Text and Email Messages: Enrollees can report work or activity hours. Smart parsing has been developed so a photo of a paystub or work certificate can be texted or emailed to ${APP_NAME} for automatic activity record creation. Notifications from ${APP_NAME} will include no PHI, ensuring full HIPAA compliance.`
    },
    {
      question: "Will your tool track progress to meeting the 80 hours?",
      answer: "Yes. The database tracks all changes to activity records through internal database triggers, so cumulative hours for the current month are always up to date, with a flag indicating whether the user is compliant. This ensures data remains accurate as information arrives via web, SMS, email, or batch operations. Caseworkers and enrollees both have access to real-time dashboards."
    },
    {
      question: "Does your tool automatically error check on documents submitted by clients?",
      answer: "Yes. Documents submitted by enrollees, such as paystubs, have text extraction to identify key data (name, employer, dates, hours). Since this process is not foolproof, the user has the ability to override the parsed data when needed. Future plans include comparing identifying information on documents—such as name, email, or phone number—to ensure they match the enrollee's record."
    },
    {
      question: "How will this fit into the state's existing flow?",
      answer: `${APP_NAME} acts as a front-end engagement and compliance layer, complementing — not replacing — existing eligibility systems: Collects and validates enrollee activity and exemption data. Routes documents and approvals to authorized caseworkers. Transmits validated data to state systems for eligibility determination or recordkeeping. This structure aligns with current state blueprint frameworks for Medicaid work-requirement compliance.`
    },
    {
      question: "What data is available to caseworkers? Is it structured or unstructured?",
      answer: "Caseworkers access structured, queryable data through configurable dashboards. They can view and export: Enrollee profiles; Activity and exemption records; Uploaded documents; System-generated alerts and compliance summaries. Unstructured attachments (e.g., PDFs, images) are linked to structured records for context and reporting."
    },
    {
      question: "Will the tool support outreach to clients? (emails, texts, robocalls, etc.)",
      answer: `Yes. ${APP_NAME} includes configurable multi-channel outreach tools for state and contractor use: Automated SMS reminders for missing documentation or deadlines; Email notifications for approvals or system messages; Optional robocall integration through approved vendors. All outreach messaging excludes PHI, following HIPAA-compliant communication standards. ${APP_NAME} will work with each state to customize message content and timing based on state policies and requirements.`
    },
    {
      question: "Technology Stack and Deployment Environment",
      answer: `${APP_NAME} is built on a modern, cloud-ready architecture using widely adopted open technologies that support rapid customization and secure scaling. Front-end: React 18 with Tailwind CSS and shadcn/ui for ADA/508-compliant accessibility. Back-end: Node.js + Express with PostgreSQL using Drizzle ORM for structured, auditable data management. Integration Layer: REST APIs for secure state data exchange. Messaging and File Handling: SMS and secure document upload to encrypted storage. The platform can be deployed in any HIPAA-compliant environment, including AWS, Microsoft Azure, or Google Cloud, and supports encryption in transit and at rest, multi-tenant isolation, and signed Business Associate Agreements (BAAs). No third-party software licenses are required to deploy or operate the product, keeping implementation and ongoing costs reasonable for states.`
    }
  ]
};