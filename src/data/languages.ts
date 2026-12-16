import { LanguageCode, LanguageConfig } from './types';

export const LANGUAGES: LanguageConfig[] = [
  {
    code: 'auto',
    label: 'Auto',
    nativeLabel: 'Auto',
    speechLocale: 'en-IN',
    welcomeGreeting: 'Calm seas start with clear marine intelligence.',
    welcomeSubhead:
      'Ask ORCA about sea-state safety, Potential Fishing Zones, IMBL boundaries, safe A* routes, or ocean ecosystem shifts across India’s coastline.',
    composerPlaceholder:
      'Ask about Kochi PFZs, tomorrow morning safety, Palk Bay IMBL, or ocean science…',
    glossary: {
      pfz: 'Potential Fishing Zone (PFZ)',
      imbl: 'International Maritime Boundary Line (IMBL)',
      swell: 'Swell wave (long-period ocean wave)',
      squall: 'Squall (sudden localized high-wind gust)',
      chlorophyll: 'Chlorophyll-a (phytoplankton concentration)',
      safeHarbor: 'Safe Harbor Return',
    },
  },
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    speechLocale: 'en-IN',
    welcomeGreeting: 'Calm seas start with clear marine intelligence.',
    welcomeSubhead:
      'Collaborative oceanographic reasoning across live sea-state telemetry, ISRO/INCOIS PFZ fronts, IMBL geofencing, and safe offshore routing.',
    composerPlaceholder:
      'Ask about Visakhapatnam PFZs, tomorrow morning safety, tides, or fish decline…',
    glossary: {
      pfz: 'Potential Fishing Zone (PFZ)',
      imbl: 'International Maritime Boundary Line (IMBL)',
      swell: 'Swell (long-period wave energy)',
      squall: 'Squall (sudden wind gust front)',
      chlorophyll: 'Chlorophyll-a',
      safeHarbor: 'Safe Harbor',
    },
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिंदी (Hindi)',
    speechLocale: 'hi-IN',
    welcomeGreeting: 'सुरक्षित समुद्र यात्रा के लिए सटीक समुद्री जानकारी।',
    welcomeSubhead:
      'तटीय मौसम सुरक्षा, संभावित मत्स्य क्षेत्र (PFZ), समुद्री सीमा (IMBL) और सुरक्षित नौका मार्ग के बारे में पूछें।',
    composerPlaceholder:
      'कल सुबह की सुरक्षा, PFZ क्षेत्र, ज्वार-भाटा या सुरक्षित मार्ग के बारे में पूछें…',
    glossary: {
      pfz: 'संभावित मत्स्य क्षेत्र (PFZ)',
      imbl: 'अंतर्राष्ट्रीय समुद्री सीमा रेखा (IMBL)',
      swell: 'दीर्घ समुद्री लहर (Swell)',
      squall: 'अचानक तेज़ समुद्री झोंका (Squall)',
      chlorophyll: 'क्लोरोफिल-ए (पादप प्लवक)',
      safeHarbor: 'सुरक्षित बंदरगाह',
    },
  },
  {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ் (Tamil)',
    speechLocale: 'ta-IN',
    welcomeGreeting: 'பாதுகாப்பான கடல் பயணத்திற்கு துல்லியமான கடல் அறிவு.',
    welcomeSubhead:
      'கடல் அலை பாதுகாப்பு, மீன்வள மண்டலங்கள் (PFZ), பன்னாட்டு கடல் எல்லை (IMBL) மற்றும் பாதுகாப்பான வழித்தடம் பற்றி கேளுங்கள்.',
    composerPlaceholder:
      'ராமேஸ்வரம் IMBL எல்லை, நாளை காலை கடல் பாதுகாப்பு அல்லது PFZ பற்றி கேளுங்கள்…',
    glossary: {
      pfz: 'சாத்தியமான மீன்பிடி மண்டலம் (PFZ)',
      imbl: 'பன்னாட்டு கடல் எல்லைக்கோடு (IMBL)',
      swell: 'கள்ளக்கடல் / நீள அலை (Swell)',
      squall: 'திடீர் கடல் சூறைக்காற்று (Squall)',
      chlorophyll: 'பச்சையம்-ஏ (Chlorophyll-a)',
      safeHarbor: 'பாதுகாப்பான துறைமுகம்',
    },
  },
  {
    code: 'ml',
    label: 'Malayalam',
    nativeLabel: 'മലയാളം (Malayalam)',
    speechLocale: 'ml-IN',
    welcomeGreeting: 'സുരക്ഷിത കടൽയാത്രയ്ക്ക് കൃത്യമായ സമുദ്ര വിവരങ്ങൾ.',
    welcomeSubhead:
      'കൊച്ചി തീരത്തെ കടൽ സുരക്ഷ, മത്സ്യബന്ധന മേഖലകൾ (PFZ), വേലിയേറ്റം, സുരക്ഷിത പാതകൾ എന്നിവയെക്കുറിച്ച് ചോദിക്കൂ.',
    composerPlaceholder:
      'കൊച്ചിയിലെ PFZ, നാളെ രാവിലെ കടൽ സുരക്ഷ, തിരമാല വിവരങ്ങൾ ചോദിക്കൂ…',
    glossary: {
      pfz: 'സാധ്യതയുള്ള മത്സ്യബന്ധന മേഖല (PFZ)',
      imbl: 'അന്താരാഷ്ട്ര സമുദ്ര അതിർത്തി രേഖ (IMBL)',
      swell: 'കള്ളക്കടൽ / നീണ്ട തിരമാല (Swell)',
      squall: 'പെട്ടെന്നുള്ള കടൽക്കാറ്റ് (Squall)',
      chlorophyll: 'ക്ലോറോഫിൽ-എ (Chlorophyll-a)',
      safeHarbor: 'സുരക്ഷിത തുറമുഖം',
    },
  },
  {
    code: 'te',
    label: 'Telugu',
    nativeLabel: 'తెలుగు (Telugu)',
    speechLocale: 'te-IN',
    welcomeGreeting: 'సురక్షిత సముద్ర ప్రయాణానికి ఖచ్చితమైన సముద్ర సమాచారం.',
    welcomeSubhead:
      'విశాఖపట్నం, కాకినాడ తీరాల వాతావరణం, మత్స్య మండలాలు (PFZ), సురక్షిత మార్గాల గురించి అడగండి.',
    composerPlaceholder:
      'విశాఖపట్నం PFZ, రేపు ఉదయం అలల భద్రత లేదా తుఫాను హెచ్చరికలు అడగండి…',
    glossary: {
      pfz: 'సంభావ్య మత్స్య వేట ప్రాంతం (PFZ)',
      imbl: 'అంతర్జాతీయ సముద్ర సరిహద్దు రేఖ (IMBL)',
      swell: 'దీర్ఘ సముద్ర అలలు (Swell)',
      squall: 'ఆకస్మిక గాలివాన (Squall)',
      chlorophyll: 'క్లోరోఫిల్-ఎ (Chlorophyll-a)',
      safeHarbor: 'సురక్షిత ఓడరేవు',
    },
  },
  {
    code: 'mr',
    label: 'Marathi',
    nativeLabel: 'मराठी (Marathi)',
    speechLocale: 'mr-IN',
    welcomeGreeting: 'सुरक्षित समुद्र प्रवासासाठी अचूक सागरी माहिती.',
    welcomeSubhead:
      'मुंबई व कोकण किनारपट्टीवरील हवामान सुरक्षा, मत्स्य क्षेत्रे (PFZ), भरती-ओहोटी आणि सुरक्षित मार्गांबद्दल विचारा.',
    composerPlaceholder:
      'मुंबई किनाऱ्यावरील सुरक्षा, PFZ क्षेत्र किंवा भरती-ओहोटीबद्दल विचारा…',
    glossary: {
      pfz: 'संभाव्य मत्स्यव्यवसाय क्षेत्र (PFZ)',
      imbl: 'आंतरराष्ट्रीय सागरी सीमा रेषा (IMBL)',
      swell: 'लांब समुद्री लाट (Swell)',
      squall: 'अचानक वादळी झोत (Squall)',
      chlorophyll: 'हरितद्रव्य-ए (Chlorophyll-a)',
      safeHarbor: 'सुरक्षित बंदर',
    },
  },
  {
    code: 'gu',
    label: 'Gujarati',
    nativeLabel: 'ગુજરાતી (Gujarati)',
    speechLocale: 'gu-IN',
    welcomeGreeting: 'સુરક્ષિત દરિયાઈ મુસાફરી માટે સચોટ સામુદ્રિક માહિતી.',
    welcomeSubhead:
      'પોરબંદર, વેરાવળ દરિયાકાંઠાની સલામતી, PFZ વિસ્તાર, IMBL સરહદ અને ભરતી-ઓટ વિશે પૂછો.',
    composerPlaceholder:
      'પોરબંદર PFZ, આવતીકાલે સવારની સલામતી અથવા IMBL ચેતવણી વિશે પૂછો…',
    glossary: {
      pfz: 'સંભવિત મત્સ્યઉદ્યોગ વિસ્તાર (PFZ)',
      imbl: 'આંતરરાષ્ટ્રીય દરિયાઈ સરહદ રેખા (IMBL)',
      swell: 'લાંબા દરિયાઈ મોજાં (Swell)',
      squall: 'અચાનક તેજ દરિયાઈ પવન (Squall)',
      chlorophyll: 'ક્લોરોફિલ-એ (Chlorophyll-a)',
      safeHarbor: 'સુરક્ષિત બંદર',
    },
  },
  {
    code: 'bn',
    label: 'Bengali',
    nativeLabel: 'বাংলা (Bengali)',
    speechLocale: 'bn-IN',
    welcomeGreeting: 'নিরাপদ সমুদ্রযাত্রার জন্য নির্ভুল সামুদ্রিক বিশ্লেষণ।',
    welcomeSubhead:
      'দীঘা ও বঙ্গোপসাগরের আবহাওয়া নিরাপত্তা, সম্ভাব্য মৎস্য অঞ্চল (PFZ), IMBL সীমা এবং নিরাপদ রুট সম্পর্কে জিজ্ঞাসা করুন।',
    composerPlaceholder:
      'দীঘা উপকূলের নিরাপত্তা, ঘূর্ণিঝড় সতর্কতা বা PFZ সম্পর্কে জিজ্ঞাসা করুন…',
    glossary: {
      pfz: 'সম্ভাব্য মৎস্য শিকার অঞ্চল (PFZ)',
      imbl: 'আন্তর্জাতিক সামুদ্রিক সীমারেখা (IMBL)',
      swell: 'দীর্ঘ সামুদ্রিক ঢেউ (Swell)',
      squall: 'হঠাৎ দমকা ঝড়ো হাওয়া (Squall)',
      chlorophyll: 'ক্লোরোফিল-এ (Chlorophyll-a)',
      safeHarbor: 'নিরাপদ বন্দর',
    },
  },
  {
    code: 'or',
    label: 'Odia',
    nativeLabel: 'ଓଡ଼ିଆ (Odia)',
    speechLocale: 'or-IN',
    welcomeGreeting: 'ସୁରକ୍ଷିତ ସମୁଦ୍ର ଯାତ୍ରା ପାଇଁ ସଠିକ୍ ସାମୁଦ୍ରିକ ସୂଚନା।',
    welcomeSubhead:
      'ପାରାଦୀପ ଉପକୂଳର ସମୁଦ୍ର ସୁରକ୍ଷା, ମତ୍ସ୍ୟ କ୍ଷେତ୍ର (PFZ), ଗହିରମଥା ଅଭୟାରଣ୍ୟ ଓ ବାତ୍ୟା ସତର୍କତା ବିଷୟରେ ପଚାରନ୍ତୁ।',
    composerPlaceholder:
      'ପାରାଦୀପ ସୁରକ୍ଷା, ଗହିରମଥା ସୀମା କିମ୍ବା PFZ ବିଷୟରେ ପଚାରନ୍ତୁ…',
    glossary: {
      pfz: 'ସମ୍ଭାବ୍ୟ ମତ୍ସ୍ୟ କ୍ଷେତ୍ର (PFZ)',
      imbl: 'ଆନ୍ତର୍ଜାତୀୟ ସାମୁଦ୍ରିକ ସୀମାରେଖା (IMBL)',
      swell: 'ଲମ୍ବା ସମୁଦ୍ର ଲହରୀ (Swell)',
      squall: 'ହଠାତ୍ ପ୍ରବଳ ପବନ ଝଟକା (Squall)',
      chlorophyll: 'କ୍ଲୋରୋଫିଲ୍-ଏ (Chlorophyll-a)',
      safeHarbor: 'ସୁରକ୍ଷିତ ବନ୍ଦର',
    },
  },
  {
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ (Kannada)',
    speechLocale: 'kn-IN',
    welcomeGreeting: 'ಸುರಕ್ಷಿತ ಸಮುದ್ರ ಯಾನಕ್ಕಾಗಿ ನಿಖರ ಸಾಗರ ಮಾಹಿತಿ.',
    welcomeSubhead:
      'ಮಂಗಳೂರು ಕರಾವಳಿಯ ಸಮುದ್ರ ಸುರಕ್ಷತೆ, ಮೀನುಗಾರಿಕೆ ವಲಯಗಳು (PFZ), ಉಬ್ಬರವಿಳಿತ ಮತ್ತು ಸುರಕ್ಷಿತ ಮಾರ್ಗಗಳ ಬಗ್ಗೆ ಕೇಳಿ.',
    composerPlaceholder:
      'ಮಂಗಳೂರು PFZ, ನಾಳೆ ಬೆಳಗಿನ ಸಮುದ್ರ ಸುರಕ್ಷತೆ ಅಥವಾ ಅಲೆಗಳ ಬಗ್ಗೆ ಕೇಳಿ…',
    glossary: {
      pfz: 'ಸಂಭಾವ್ಯ ಮೀನುಗಾರಿಕೆ ವಲಯ (PFZ)',
      imbl: 'ಅಂತರರಾಷ್ಟ್ರೀಯ ಸಾಗರ ಗಡಿರೇಖೆ (IMBL)',
      swell: 'ದೀರ್ಘ ಸಮುದ್ರ ಅಲೆ (Swell)',
      squall: 'ಹಠಾತ್ ಚಂಡಮಾರುತ ಗಾಳಿ (Squall)',
      chlorophyll: 'ಕ್ಲೋರೋಫಿಲ್-ಎ (Chlorophyll-a)',
      safeHarbor: 'ಸುರಕ್ಷಿತ ಬಂದರು',
    },
  },
];

export function getLanguageConfig(code: LanguageCode): LanguageConfig {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

/** Detect regional Indian script from user query when language is set to Auto */
export function detectScriptLanguage(text: string): LanguageCode {
  if (/[\u0900-\u0963\u0966-\u097F]/.test(text)) {
    // Distinguish Hindi vs Marathi using distinct particles/verbs first
    if (/(^|\s)(में|हैं|है|क्या|बताएं|दिखाएं|जांचें|कैसा|कैसी)(\s|\?|$)/.test(text)) {
      return 'hi';
    }
    if (/(आहे|किनाऱ्या|भरती|ओहोटी|मासेमारी|मासे|कसे|येथे|येथून|दाखवा|सांगा|मिळतात|कोकण|कोकणात|मिर्करवाडा|जयगड|मालवण|जवळ|चक्रीवादळ|इशारा|का\?)/.test(text)) {
      return 'mr';
    }
    return 'hi';
  }
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  return 'en';
}

export interface StarterPrompt {
  id: string;
  label: string;
  prompt: string;
  tag: 'Concept' | 'Safety' | 'Routing' | 'Causal' | 'Geofence';
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'conceptual-pfz',
    label: 'How do satellites find PFZs?',
    prompt: 'How do satellites find Potential Fishing Zones?',
    tag: 'Concept',
  },
  {
    id: 'tomorrow-safety',
    label: 'Kochi tomorrow morning safety & tides',
    prompt: 'Is it safe to fish off Kochi tomorrow morning? Show tides and sea-state.',
    tag: 'Safety',
  },
  {
    id: 'pfz-astar-route',
    label: 'Visakhapatnam PFZs & safest A* route',
    prompt:
      'Find high Chlorophyll and SST thermal front Potential Fishing Zones near Visakhapatnam and plot the safest A* route.',
    tag: 'Routing',
  },
  {
    id: 'causal-decline',
    label: 'Why has fish productivity declined?',
    prompt:
      'Why has fish productivity declined off Mangalore over the last 30 days compared to the 5-year baseline?',
    tag: 'Causal',
  },
  {
    id: 'hazards-imbl',
    label: 'Rameswaram IMBL & MPA hazards to avoid',
    prompt:
      'Check lightning, squall, IMBL border proximity, and protected marine zones to avoid near Rameswaram.',
    tag: 'Geofence',
  },
];
