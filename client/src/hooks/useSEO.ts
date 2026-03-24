import { useEffect } from "react";
import { APP_NAME } from "../config/app-config";

export interface SEOConfig {
  title: string;
  description: string;
  keywords?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogType?: string;
  twitterCard?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  twitterImage?: string;
  canonical?: string;
  noindex?: boolean;
  nofollow?: boolean;
}

export function useSEO(config: SEOConfig) {
  useEffect(() => {
    // Set page title
    document.title = `${config.title} · ${APP_NAME}`;

    // Remove existing meta tags that we'll manage
    const existingMetas = document.querySelectorAll('meta[data-seo="true"]');
    existingMetas.forEach(meta => meta.remove());

    // Helper function to create meta tag
    const createMeta = (name: string, content: string, property?: boolean) => {
      const meta = document.createElement('meta');
      meta.setAttribute(property ? 'property' : 'name', name);
      meta.setAttribute('content', content);
      meta.setAttribute('data-seo', 'true');
      return meta;
    };

    // Helper function to create link tag
    const createLink = (rel: string, href: string) => {
      const link = document.createElement('link');
      link.setAttribute('rel', rel);
      link.setAttribute('href', href);
      link.setAttribute('data-seo', 'true');
      return link;
    };

    const head = document.head;

    // Basic meta tags
    head.appendChild(createMeta('description', config.description));
    
    if (config.keywords) {
      head.appendChild(createMeta('keywords', config.keywords));
    }

    // Robots meta
    const robotsContent = [];
    if (config.noindex) robotsContent.push('noindex');
    if (config.nofollow) robotsContent.push('nofollow');
    if (robotsContent.length === 0) robotsContent.push('index', 'follow');
    head.appendChild(createMeta('robots', robotsContent.join(', ')));

    // Open Graph tags
    head.appendChild(createMeta('og:title', config.ogTitle || config.title, true));
    head.appendChild(createMeta('og:description', config.ogDescription || config.description, true));
    head.appendChild(createMeta('og:type', config.ogType || 'website', true));
    head.appendChild(createMeta('og:site_name', APP_NAME, true));
    
    if (config.ogImage) {
      head.appendChild(createMeta('og:image', config.ogImage, true));
      head.appendChild(createMeta('og:image:alt', config.ogTitle || config.title, true));
    }

    // Twitter Card tags
    head.appendChild(createMeta('twitter:card', config.twitterCard || 'summary_large_image'));
    head.appendChild(createMeta('twitter:title', config.twitterTitle || config.ogTitle || config.title));
    head.appendChild(createMeta('twitter:description', config.twitterDescription || config.ogDescription || config.description));
    
    if (config.twitterImage || config.ogImage) {
      head.appendChild(createMeta('twitter:image', config.twitterImage || config.ogImage || ''));
    }

    // Canonical URL
    const existingCanonical = document.querySelector('link[rel="canonical"]');
    if (existingCanonical) {
      existingCanonical.remove();
    }
    
    if (config.canonical) {
      head.appendChild(createLink('canonical', config.canonical));
    } else {
      // Default canonical to current URL
      head.appendChild(createLink('canonical', window.location.href.split('?')[0]));
    }

    // Cleanup function
    return () => {
      const seoMetas = document.querySelectorAll('[data-seo="true"]');
      seoMetas.forEach(meta => meta.remove());
    };
  }, [config]);
}

// Predefined SEO configurations for common pages
export const seoConfigs = {
  home: {
    title: "Medicaid Work Requirements Compliance Platform",
    description: "Secure, user-friendly platform to track activities, manage exemptions, and deliver real-time compliance reporting for 2027 federal Medicaid work requirements.",
    keywords: "medicaid, work requirements, compliance, 2027, OBBBA, state systems, federal reporting, activity tracking",
    ogType: "website",
    ogImage: "/assets/og-image.png"
  },
  
  login: {
    title: "Login",
    description: `Access your ${APP_NAME} account to track activities, manage exemptions, and monitor compliance status.`,
    keywords: "medicaid login, account access, compliance tracking",
    noindex: true
  },
  
  resources: {
    title: "Resources & Documentation",
    description: "OBBBA Medicaid work requirements white papers, implementation guides, and federal compliance documentation for 2027 mandates.",
    keywords: "OBBBA, medicaid work requirements, federal documentation, compliance guides, 2027 mandates",
    ogType: "article"
  },
  
  faq: {
    title: "Frequently Asked Questions",
    description: `Comprehensive FAQ covering ${APP_NAME} pricing ($1/beneficiary/year), state integrations, SNAP support, multi-channel access (web, SMS, email), document validation, technology stack (React 18, Node.js, PostgreSQL), and HIPAA compliance.`,
    keywords: "medicaid faq, pricing, state integration, document validation, technology stack, HIPAA compliance, SNAP support, SMS reporting",
    ogType: "article"
  },
  
  register: {
    title: "Create Account",
    description: `Create your ${APP_NAME} account to start tracking work activities and managing exemptions for federal compliance.`,
    keywords: "medicaid registration, create account, compliance tracking",
    noindex: true
  },
  
  dashboard: {
    title: "Dashboard",
    description: "Your personal Medicaid compliance dashboard showing activity status, exemptions, and monthly requirements.",
    keywords: "medicaid dashboard, compliance status, activity tracking",
    noindex: true
  },
  
  notFound: {
    title: "Page Not Found",
    description: `The page you're looking for doesn't exist. Return to ${APP_NAME} to continue tracking your compliance activities.`,
    noindex: true,
    nofollow: true
  }
};