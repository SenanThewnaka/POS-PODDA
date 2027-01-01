// POS Podda Trilingual i18n (English / සිංහල / தமிழ்)
import { translatePhrase } from './i18n_phrases.js?v=20270101o';

export const LANGS = [
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'si', label: 'සිං', name: 'සිංහල' },
  { code: 'ta', label: 'தமி', name: 'தமிழ்' }
];

const LANG_KEY = 'pospodda_lang';

export function getLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'si' || v === 'ta' ? v : 'en';
  } catch {
    return 'en';
  }
}

export function setLang(code) {
  const next = code === 'si' || code === 'ta' ? code : 'en';
  try { localStorage.setItem(LANG_KEY, next); } catch {}
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = next;
  }
  return next;
}

const DICT = {
  'nav.daily': { en: 'Daily Counter', si: 'දෛනික කවුන්ටරය', ta: 'தினசரி கவுண்டர்' },
  'nav.stock': { en: 'Stock & Supply', si: 'තොග සහ සැපයුම්', ta: 'சரக்கு & விநியோகம்' },
  'nav.business': { en: 'Business & Account', si: 'ව්‍යාපාරය සහ ගිණුම', ta: 'வணிகம் & கணக்கு' },
  'nav.overview': { en: 'Overview', si: 'සාරාංශය', ta: 'மேலோட்டம்' },
  'nav.pos': { en: 'POS Counter', si: 'POS කවුන්ටරය', ta: 'POS கவுண்டர்' },
  'nav.posShort': { en: 'POS', si: 'POS', ta: 'POS' },
  'nav.credit': { en: 'Naya Potha', si: 'ණය පොත', ta: 'கடன் புத்தகம்' },
  'nav.creditShort': { en: 'Credit', si: 'ණය', ta: 'கடன்' },
  'nav.shifts': { en: 'Shifts & Z-Report', si: 'ෂිෆ්ට් සහ Z-වාර්තා', ta: 'ஷிப்ட் & Z-அறிக்கை' },
  'nav.inventory': { en: 'Inventory & Stock', si: 'තොග කළමනාකරණය', ta: 'சரக்கு இருப்பு' },
  'nav.stockShort': { en: 'Stock', si: 'තොග', ta: 'சரக்கு' },
  'nav.services': { en: 'Services', si: 'සේවා', ta: 'சேவைகள்' },
  'nav.grn': { en: 'Suppliers & GRN', si: 'සැපයුම්කරුවන් / GRN', ta: 'சப்ளையர்கள் & GRN' },
  'nav.reports': { en: 'Reports & P&L', si: 'වාර්තා සහ ලාභ/අලාභ', ta: 'அறிக்கைகள் & P&L' },
  'nav.insights': { en: 'Smart AI', si: 'Smart AI සහායක', ta: 'Smart AI உதவியாளர்' },
  'nav.staff': { en: 'Staff & Roles', si: 'සේවකයින් සහ භූමිකා', ta: 'ஊழியர்கள் & பொறுப்புகள்' },
  'nav.settings': { en: 'Shop Settings', si: 'සාප්පු සැකසුම්', ta: 'கடை அமைப்புகள்' },
  'nav.plans': { en: 'Plans & Billing', si: 'පැකේජ සහ ගෙවීම්', ta: 'திட்டங்கள் & கட்டணம்' },
  'nav.profile': { en: 'My Profile', si: 'මගේ පැතිකඩ', ta: 'என் சுயவிவரம்' },
  'nav.more': { en: 'More', si: 'තවත්', ta: 'மேலும்' },
  'nav.allFeatures': { en: 'All Features', si: 'සියලු විශේෂාංග', ta: 'அனைத்து அம்சங்கள்' },
  'nav.close': { en: 'Close', si: 'වසන්න', ta: 'மூடு' },
  'nav.signOut': { en: 'Sign Out', si: 'පිටවන්න', ta: 'வெளியேறு' },
  'nav.offline': { en: 'Offline Mode · Syncs on reconnect', si: 'නොබැඳි ප්‍රකාරය · නැවත සම්බන්ධ වූ විට සමමුහුර්ත වේ', ta: 'ஆஃப்லைன் நிலை · இணையம் வந்ததும் ஒத்திசைக்கப்படும்' },
  'nav.install': { en: 'Install POS Podda App', si: 'POS Podda ඇප් එක ස්ථාපනය කරන්න', ta: 'POS Podda செயலியை நிறுவுக' },
  'nav.switch': { en: 'Switch', si: 'මාරු කරන්න', ta: 'மாற்று' },

  'ai.kicker': { en: 'POS PODDA PRO · SMART INTELLIGENCE', si: 'POS PODDA PRO · ස්මාර්ට් බුද්ධිය', ta: 'POS PODDA PRO · ஸ்மார்ட் நுண்ணறிவு' },
  'ai.title': { en: 'Smart AI Insights', si: 'Smart AI විශ්ලේෂණය', ta: 'Smart AI நுண்ணறிவு' },
  'ai.refresh': { en: 'Refresh Analysis', si: 'යාවත්කාලීන කරන්න', ta: 'புதுப்பிக்கவும்' },
  'ai.analyzing': {
    en: 'Analyzing your shop sales, stock velocity, expenses & Naya Potha...',
    si: 'ඔබගේ විකුණුම්, තොග වේගය, වියදම් සහ ණය පොත විශ්ලේෂණය කරමින් පවතී...',
    ta: 'உங்கள் விற்பனை, சரக்கு வேகம், செலவுகள் மற்றும் கடன் புத்தகம் பகுப்பாய்வு செய்யப்படுகிறது...'
  },
  'ai.healthScore': { en: 'SHOP HEALTH SCORE', si: 'ව්‍යාපාර සෞඛ්‍ය ලකුණු', ta: 'கடை ஆரோக்கிய மதிப்பெண்' },
  'ai.briefTitle': { en: 'SMART BUSINESS BRIEF', si: 'ස්මාර්ට් ව්‍යාපාර සාරාංශය', ta: 'ஸ்மார்ட் வணிக சுருக்கம்' },
  'ai.copilotKicker': { en: 'ASK MY SHOP · PRO COPILOT', si: 'මගේ සාප්පුවෙන් අසන්න · PRO සහායක', ta: 'என் கடையிடம் கேள் · PRO உதவியாளர்' },
  'ai.copilotTitle': { en: 'Instant Shop Assistant', si: 'ක්ෂණික සාප්පු සහායක', ta: 'உடனடி கடை உதவியாளர்' },
  'ai.askPlaceholder': {
    en: 'Ask about profit, restock, dead stock, credit...',
    si: 'ලාභය, තොග, ණය පොත ගැන අසන්න...',
    ta: 'லாபம், சரக்கு, கடன் பற்றி கேளுங்கள்...'
  },
  'ai.askBtn': { en: 'Ask', si: 'අසන්න', ta: 'கேள்' },
  'ai.copyBtn': { en: 'Copy Message', si: 'පණිවිඩය පිටපත් කරන්න', ta: 'செய்தியை நகலெடு' },
  'ai.copied': { en: 'Copied to clipboard!', si: 'පිටපත් කරන ලදී!', ta: 'நகலெடுக்கப்பட்டது!' },
  'ai.tabRestock': { en: 'Restock Forecast', si: 'තොග අනාවැකිය', ta: 'மறு-இருப்பு முன்னறிவிப்பு' },
  'ai.tabDead': { en: 'Dead Stock & Margins', si: 'අලෙවි නොවන තොග සහ ලාභ', ta: 'விற்காத சரக்கு & லாபம்' },
  'ai.tabProfit': { en: 'Top Profit & Peak Hours', si: 'වැඩිම ලාභ සහ කාර්යබහුල වේලාවන්', ta: 'அதிக லாபம் & உச்ச நேரம்' },
  'ai.openGrn': { en: 'Open Suppliers & GRN', si: 'සැපයුම්කරුවන් / GRN විවෘත කරන්න', ta: 'சப்ளையர்கள் / GRN திறக்கவும்' },
  'ai.colProduct': { en: 'Product', si: 'භාණ්ඩය', ta: 'பொருள்' },
  'ai.colStock': { en: 'In Stock', si: 'තොගය', ta: 'இருப்பு' },
  'ai.colSpeed': { en: 'Speed (30d)', si: 'වේගය (දින 30)', ta: 'வேகம் (30 நாள்)' },
  'ai.colDays': { en: 'Days Left', si: 'ඉතිරි දින', ta: 'மீதமுள்ள நாட்கள்' },
  'ai.colReorder': { en: 'Suggested Reorder', si: 'ඇණවුම් කළ යුතු ප්‍රමාණය', ta: 'பரிந்துரைக்கப்படும் அளவு' },
  'ai.colCost': { en: 'Est. Cost', si: 'ඇස්තමේන්තුගත පිරිවැය', ta: 'மதிப்பிடப்பட்ட செலவு' },
  'ai.costNotSet': { en: 'Cost not set', si: 'පිරිවැය නොමැත', ta: 'அடக்க விலை இல்லை' },
  'ai.upgradeTitle': { en: 'Smart AI Insights & Ask My Shop', si: 'Smart AI විශ්ලේෂණය සහ සාප්පු සහායක', ta: 'Smart AI நுண்ணறிவு & கடை உதவியாளர்' },
  'ai.upgradeDesc': {
    en: 'Unlock your 0–100 Shop Health Score, 14-day Stockout & Restock Forecaster, Dead-Stock Detector, and interactive "Ask My Shop" Copilot in English, සිංහල, and தமிழ்.',
    si: '0–100 ව්‍යාපාර සෞඛ්‍ය ලකුණු, දින 14 තොග අනාවැකිය, අලෙවි නොවන තොග හඳුනාගැනීම සහ "මගේ සාප්පුවෙන් අසන්න" සහායකය ලබාගන්න.',
    ta: '0–100 கடை ஆரோக்கிய மதிப்பெண், 14-நாள் சரக்கு முன்னறிவிப்பு, விற்காத சரக்கு கண்டறிதல் மற்றும் "என் கடையிடம் கேள்" உதவியாளரைப் பெறுங்கள்.'
  },
  'ai.upgradeBtn': { en: 'Upgrade to POS Podda Pro', si: 'POS Podda Pro වෙත උසස් කරන්න', ta: 'POS Podda Pro-க்கு மேம்படுத்தவும்' },
  'ai.deadTitle': { en: 'Dead / Slow Stock (0 sales in 30d)', si: 'අලෙවි නොවන තොග (දින 30 තුළ 0)', ta: 'விற்காத சரக்கு (30 நாளில் 0 விற்பனை)' },
  'ai.deadSub': { en: 'Capital tied up', si: 'සිරවී ඇති ප්‍රාග්ධනය', ta: 'முடங்கியுள்ள முதலீடு' },
  'ai.marginTitle': { en: 'Low / Negative Margin Alerts (<10%)', si: 'අඩු ලාභ ආන්තික අනතුරු ඇඟවීම් (<10%)', ta: 'குறைந்த / நஷ்ட லாப எச்சரிக்கை (<10%)' },
  'ai.marginSub': {
    en: 'Products where selling price is close to or below cost price.',
    si: 'විකුණුම් මිල පිරිවැයට ආසන්න හෝ ඊට අඩු භාණ්ඩ.',
    ta: 'விற்பனை விலை அடக்க விலைக்கு அருகில் அல்லது குறைவாக உள்ள பொருட்கள்.'
  },
  'ai.topProfitTitle': { en: 'Top 5 Profit Drivers (30 Days)', si: 'වැඩිම ලාභ ලබාදුන් භාණ්ඩ 5 (දින 30)', ta: 'அதிக லாபம் ஈட்டிய முதல் 5 பொருட்கள் (30 நாள்)' },
  'ai.peakTitle': { en: 'Peak Sales Timing (30 Days)', si: 'වැඩිම විකුණුම් කාලසීමා (දින 30)', ta: 'அதிக விற்பனை நேரம் (30 நாள்)' },
  'ai.peakDay': { en: 'Busiest Day of Week', si: 'කාර්යබහුලම දිනය', ta: 'மிகவும் பரபரப்பான நாள்' },
  'ai.peakHour': { en: 'Peak Hour Window', si: 'කාර්යබහුලම වේලාව', ta: 'உச்ச விற்பனை நேரம்' },
  'ai.avgBasket': { en: '30-Day Bills & Avg Basket', si: 'දින 30 බිල්පත් සහ සාමාන්‍ය අගය', ta: '30-நாள் பில்கள் & சராசரி மதிப்பு' },
  'ai.noRestock': { en: 'All active products have healthy stock levels for the next 10+ days.', si: 'ඉදිරි දින 10+ සඳහා සියලුම භාණ්ඩවල ප්‍රමාණවත් තොග පවතී.', ta: 'அடுத்த 10+ நாட்களுக்கு அனைத்து பொருட்களும் போதுமான அளவில் உள்ளன.' },
  'ai.noDead': { en: 'No unsold stocked items in the last 30 days.', si: 'පසුගිය දින 30 තුළ අලෙවි නොවූ තොග නොමැත.', ta: 'கடந்த 30 நாட்களில் விற்காத சரக்கு இல்லை.' },
  'ai.noMargin': { en: 'No margin leaks detected — all priced items have >=10% margin.', si: 'අඩු ලාභ භාණ්ඩ නොමැත — සියල්ල >=10% ලාභයක් ඇත.', ta: 'குறைந்த லாபப் பொருட்கள் இல்லை — அனைத்தும் >=10% லாபம் கொண்டுள்ளன.' },
  'ai.mom7d': { en: '7d Momentum', si: 'දින 7 වෙනස', ta: '7-நாள் வளர்ச்சி' },
  'ai.net30d': { en: '30d Net Profit', si: 'දින 30 ශුද්ධ ලාභය', ta: '30-நாள் நிகர லாபம்' },
  'ai.restockAlerts': { en: 'Restock Alerts', si: 'තොග අනතුරු ඇඟවීම්', ta: 'சரக்கு எச்சரிக்கைகள்' },
  'ai.nayaPotha': { en: 'Naya Potha', si: 'ණය පොත', ta: 'கடன் புத்தகம்' }
};

export function t(key, lang = getLang()) {
  const row = DICT[key];
  if (!row) return key;
  return row[lang] || row.en || key;
}

const SUGGESTIONS_MAP = {
  en: [
    'What will run out soon?',
    'Top 5 profitable items',
    'Compare this week vs last week',
    'Who owes me the most?',
    'Show dead stock',
    'Draft Naya Potha reminder'
  ],
  si: [
    'ළඟදීම ඉවර වෙන බඩු මොනවාද?',
    'වැඩිම ලාභ භාණ්ඩ 5',
    'මේ සතිය සහ ගිය සතිය සසඳන්න',
    'වැඩිපුරම ණය කවුද?',
    'අලෙවි නොවන තොග පෙන්වන්න',
    'ණය පොත මතක් කිරීමක් හදන්න'
  ],
  ta: [
    'விரைவில் தீரும் பொருட்கள் எவை?',
    'அதிக லாபம் தரும் 5 பொருட்கள்',
    'இந்த வாரம் vs கடந்த வாரம் ஒப்பிடு',
    'அதிக கடன் யாரிடம் உள்ளது?',
    'விற்காத சரக்குகளைக் காட்டு',
    'கடன் நினைவூட்டல் செய்தி உருவாக்கு'
  ]
};

export function getAiSuggestions(lang = getLang()) {
  return SUGGESTIONS_MAP[lang] || SUGGESTIONS_MAP.en;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA']);

export function applyDomTranslations(rootEl, lang = getLang()) {
  if (!rootEl || (lang !== 'si' && lang !== 'ta')) return;

  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      return node.nodeValue && node.nodeValue.trim().length >= 2
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    }
  });

  const nodes = [];
  let cur;
  while ((cur = walker.nextNode())) nodes.push(cur);

  for (const n of nodes) {
    const raw = n.nodeValue;
    const trimmed = raw.trim();
    const tr = translatePhrase(trimmed, lang);
    if (tr && tr !== trimmed) {
      const lead = raw.slice(0, raw.indexOf(trimmed));
      const trail = raw.slice(raw.indexOf(trimmed) + trimmed.length);
      n.nodeValue = lead + tr + trail;
    }
  }

  rootEl.querySelectorAll('input[placeholder], textarea[placeholder], [title]').forEach((el) => {
    const ph = el.getAttribute('placeholder');
    if (ph) {
      const trPh = translatePhrase(ph, lang);
      if (trPh && trPh !== ph) el.setAttribute('placeholder', trPh);
    }
    const ti = el.getAttribute('title');
    if (ti) {
      const trTi = translatePhrase(ti, lang);
      if (trTi && trTi !== ti) el.setAttribute('title', trTi);
    }
  });
}
