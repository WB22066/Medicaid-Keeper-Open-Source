import { Router } from "express";

const router = Router();

// Get base URL from environment or request
function getBaseUrl(req: any): string {
  // Check for REPLIT_DOMAINS environment variable first
  const replitDomains = process.env.REPLIT_DOMAINS;
  if (replitDomains) {
    const domains = replitDomains.split(',').map(d => d.trim());
    return `https://${domains[0]}`;
  }
  
  // Fallback to request host
  const protocol = req.get('x-forwarded-proto') || req.protocol || 'https';
  const host = req.get('host');
  return `${protocol}://${host}`;
}

// Static routes that should be included in sitemap
const staticRoutes = [
  {
    path: '/',
    changefreq: 'weekly',
    priority: '1.0',
    lastmod: new Date().toISOString()
  },
  {
    path: '/resources',
    changefreq: 'monthly',
    priority: '0.8',
    lastmod: new Date().toISOString()
  },
  {
    path: '/login',
    changefreq: 'yearly',
    priority: '0.3',
    lastmod: new Date().toISOString()
  },
  {
    path: '/register',
    changefreq: 'yearly',
    priority: '0.3',
    lastmod: new Date().toISOString()
  }
];

router.get('/sitemap.xml', (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    
    let sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`;

    // Add static routes
    staticRoutes.forEach(route => {
      sitemap += `
  <url>
    <loc>${baseUrl}${route.path}</loc>
    <lastmod>${route.lastmod}</lastmod>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>
  </url>`;
    });

    sitemap += `
</urlset>`;

    res.set('Content-Type', 'application/xml');
    res.send(sitemap);
  } catch (error) {
    console.error('Error generating sitemap:', error);
    res.status(500).send('Error generating sitemap');
  }
});

// Robots.txt endpoint
router.get('/robots.txt', (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    
    const robots = `User-agent: *
Allow: /
Allow: /resources
Allow: /login
Allow: /register
Allow: /forgot-password
Allow: /assets/

Disallow: /dashboard
Disallow: /admin
Disallow: /profile
Disallow: /activities
Disallow: /api/
Disallow: /state-portal
Disallow: /verify-email
Disallow: /reset-password

Sitemap: ${baseUrl}/sitemap.xml`;

    res.set('Content-Type', 'text/plain');
    res.send(robots);
  } catch (error) {
    console.error('Error generating robots.txt:', error);
    res.status(500).send('Error generating robots.txt');
  }
});

export { router as sitemapRouter };