import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

const escapeHtmlAttr = (value: string): string =>
  value
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const DEFAULT_OG_IMAGE_URL =
  'https://jgmusicstudio.netlify.app/assets/aistudio/________________3b24f72b.png';

const isCrawlerSafeImageUrl = (raw: string): boolean => {
  if (!raw || /^data:/i.test(raw)) return false;
  if (raw.startsWith('/')) return true;
  if (!/^https?:\/\//i.test(raw)) return false;
  return !/(search\.pstatic\.net|map\.naver\.com|place\.naver\.com|blog\.naver\.com|instagram\.com\/p\/|youtube\.com\/watch)/i.test(raw);
};

function injectFirestoreSeoPlugin(): Plugin {
  return {
    name: 'inject-firestore-seo',
    apply: 'build',
    async transformIndexHtml(html) {
      try {
        const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
        if (!fs.existsSync(cfgPath)) return html;
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        if (!cfg.projectId || !cfg.firestoreDatabaseId) return html;

        const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          cfg.projectId
        )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/site_settings/seo`;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        let json: { fields?: Record<string, { stringValue?: string }> } | null = null;
        try {
          const res = await fetch(endpoint, { signal: controller.signal });
          if (!res.ok) return html;
          json = (await res.json()) as { fields?: Record<string, { stringValue?: string }> };
        } finally {
          clearTimeout(timer);
        }

        const f = json?.fields;
        if (!f) return html;
        const getStr = (key: string) => f[key]?.stringValue?.trim() || '';

        const title = getStr('metaTitle');
        const desc = getStr('metaDescription');
        const keywords = getStr('keywords');
        const siteName = getStr('siteName');
        const canonicalUrl = getStr('canonicalUrl');
        const rawImg = getStr('ogImageUrl');
        const imgAlt = getStr('ogImageAlt');

        const safeUrl =
          canonicalUrl && /^https?:\/\//i.test(canonicalUrl)
            ? canonicalUrl
            : 'https://jgmusicstudio.netlify.app/';
        const origin = safeUrl.replace(/\/+$/, '');
        const safeImg = isCrawlerSafeImageUrl(rawImg)
          ? rawImg.startsWith('/')
            ? `${origin}${rawImg}`
            : rawImg
          : '';

        let out = html;
        const replaceMeta = (pattern: RegExp, replacement: string) => {
          if (pattern.test(out)) {
            out = out.replace(pattern, replacement);
          }
        };

        if (title && !/JZ\s*Music|홍대/i.test(title)) {
          const t = escapeHtmlAttr(title);
          out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
          replaceMeta(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${t}" />`);
          replaceMeta(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${t}" />`);
        }
        if (desc && !/JZ\s*Music|홍대/i.test(desc)) {
          const d = escapeHtmlAttr(desc);
          replaceMeta(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${d}" />`);
          replaceMeta(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${d}" />`);
          replaceMeta(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${d}" />`);
        }
        if (keywords && !/JZ\s*Music|홍대/i.test(keywords)) {
          replaceMeta(/<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/i, `<meta name="keywords" content="${escapeHtmlAttr(keywords)}" />`);
        }
        if (siteName && !/JZ\s*Music|홍대/i.test(siteName)) {
          replaceMeta(/<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:site_name" content="${escapeHtmlAttr(siteName)}" />`);
        }
        if (canonicalUrl && /^https?:\/\//i.test(canonicalUrl)) {
          const u = escapeHtmlAttr(canonicalUrl);
          replaceMeta(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${u}" />`);
          replaceMeta(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${u}" />`);
        }
        if (safeImg) {
          const img = escapeHtmlAttr(safeImg);
          replaceMeta(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${img}" />`);
          replaceMeta(/<meta\s+property="og:image:secure_url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image:secure_url" content="${img}" />`);
          replaceMeta(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${img}" />`);
          replaceMeta(/("image"\s*:\s*)"[^"]*"/i, `$1"${img}"`);
          if (safeImg !== DEFAULT_OG_IMAGE_URL) {
            out = out
              .replace(/\s*<meta\s+property="og:image:type"\s+content="[^"]*"\s*\/?>/i, '')
              .replace(/\s*<meta\s+property="og:image:width"\s+content="[^"]*"\s*\/?>/i, '')
              .replace(/\s*<meta\s+property="og:image:height"\s+content="[^"]*"\s*\/?>/i, '');
          }
        }
        if (imgAlt) {
          replaceMeta(/<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image:alt" content="${escapeHtmlAttr(imgAlt)}" />`);
        }

        return out;
      } catch {
        return html;
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), injectFirestoreSeoPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('/src/data/releasesData') || id.includes('/src/data/imageVariants')) {
              return 'portfolio-data';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
