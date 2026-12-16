import { LanguageCode } from './types';

export interface UiStrings {
  verdictSafe: string;
  verdictCaution: string;
  verdictUnsafe: string;
  newSession: string;
  controls: string;
  selectHarborPrompt: string;
  openCanvas: string;
  readAloud: string;
  stopReadout: string;
  agentTraceTitle: string;
  collaboratingAgents: string;
  chartTabs: {
    waves: string;
    wind: string;
    currents: string;
    sst: string;
    tides: string;
  };
  horizonLabels: {
    '24h': string;
    '72h': string;
    '120h': string;
  };
  unitsLabel: {
    metric: string;
    nautical: string;
    exportCsv: string;
  };
  followUps: {
    sea3d: string;
    route: string;
    waves5d: string;
    chlorophyll: string;
  };
  starterCards: Array<{
    id: string;
    title: string;
    subtitle: string;
    prompt: string;
  }>;
}

const EN_STRINGS: UiStrings = {
  verdictSafe: 'SAFE TO DEPART',
  verdictCaution: 'CAUTION — RESTRICTED WINDOW',
  verdictUnsafe: 'UNSAFE — STAY IN HARBOR',
  newSession: 'New Briefing',
  controls: 'Scenarios',
  selectHarborPrompt: 'Quick Coastline Check',
  openCanvas: 'Inspect Interactive View',
  readAloud: 'Listen',
  stopReadout: 'Stop audio',
  agentTraceTitle: 'Evidence & Agent Audit',
  collaboratingAgents: 'Checking live INCOIS, NASA Ocean Color & marine weather…',
  chartTabs: {
    waves: 'Wave & Swell',
    wind: 'Wind & Gusts',
    currents: 'Currents',
    sst: 'SST & Cloud',
    tides: 'Tides (Est.)',
  },
  horizonLabels: {
    '24h': '24h',
    '72h': '72h',
    '120h': '5-Day',
  },
  unitsLabel: {
    metric: 'km/h · m',
    nautical: 'kt · ft',
    exportCsv: 'Export CSV',
  },
  followUps: {
    sea3d: 'Simulate 3D Sea-State',
    route: 'Plot Safe A* Route',
    waves5d: 'Check 5-Day Forecast',
    chlorophyll: 'Inspect NASA Chlorophyll-a',
  },
  starterCards: [
    {
      id: 'ratnagiri-live',
      title: 'Ratnagiri Coastline & NASA Chl-a',
      subtitle: 'Mirkarwada · Live INCOIS + OB_CLOUD',
      prompt: 'Check Ratnagiri sea-state safety, 30-day NASA Chlorophyll-a, and Potential Fishing Zones.',
    },
    {
      id: 'kochi-safety',
      title: 'Kochi Morning Window & Tides',
      subtitle: 'Arabian Sea · Wave limits & harmonics',
      prompt: 'Is it safe to fish off Kochi tomorrow morning? Show tides and sea-state.',
    },
    {
      id: 'vizag-astar',
      title: 'Visakhapatnam PFZs & Safe Route',
      subtitle: 'Bay of Bengal · A* corridor planning',
      prompt:
        'Find high Chlorophyll and SST thermal front Potential Fishing Zones near Visakhapatnam and plot the safest A* route.',
    },
    {
      id: 'rameswaram-imbl',
      title: 'Palk Bay IMBL & MPA Hazards',
      subtitle: 'Rameswaram · Geofence boundary check',
      prompt:
        'Check lightning, squall, IMBL border proximity, and protected marine zones to avoid near Rameswaram.',
    },
  ],
};

const LOCALIZED: Partial<Record<LanguageCode, Partial<UiStrings>>> = {
  hi: {
    verdictSafe: 'निकलना सुरक्षित है (SAFE)',
    verdictCaution: 'सावधानी — सीमित समय (CAUTION)',
    verdictUnsafe: 'असुरक्षित — बंदरगाह पर रुकें (UNSAFE)',
    newSession: 'नई चर्चा',
    controls: 'परिदृश्य',
    selectHarborPrompt: 'तुरंत बंदरगाह चुनें',
    openCanvas: 'मानचित्र और 3D देखें',
    readAloud: 'सुनें',
    stopReadout: 'रोकें',
    agentTraceTitle: 'डेटा प्रमाण और एजेंट जांच',
    collaboratingAgents: 'INCOIS, NASA और समुद्री मौसम डेटा की जांच हो रही है…',
    chartTabs: {
      waves: 'लहरें और स्वेल',
      wind: 'हवा और झोंके',
      currents: 'समुद्री धाराएं',
      sst: 'तापमान व बादल',
      tides: 'ज्वार-भाटा (अनुमान)',
    },
    starterCards: [
      {
        id: 'ratnagiri-live',
        title: 'रत्नागिरी सुरक्षा और NASA क्लोरोफिल-ए',
        subtitle: 'कोंकण तट · लाइव INCOIS + NASA डेटा',
        prompt: 'रत्नागिरी तट पर समुद्री सुरक्षा, 30-दिन का NASA क्लोरोफिल-ए और मत्स्य क्षेत्र (PFZ) दिखाएं।',
      },
      {
        id: 'kochi-safety',
        title: 'कोच्चि कल सुबह की सुरक्षा और ज्वार',
        subtitle: 'अरब सागर · लहर सीमा और ज्वार-भाटा',
        prompt: 'क्या कल सुबह कोच्चि के पास मछली पकड़ना सुरक्षित है? लहरें और ज्वार-भाटा दिखाएं।',
      },
      {
        id: 'vizag-astar',
        title: 'विशाखापत्तनम PFZ और सुरक्षित मार्ग',
        subtitle: 'बंगाल की खाड़ी · सुरक्षित नौका मार्ग',
        prompt: 'विशाखापत्तनम के पास मत्स्य क्षेत्र (PFZ) और सबसे सुरक्षित A* मार्ग दिखाएं।',
      },
      {
        id: 'rameswaram-imbl',
        title: 'रामेश्वरम IMBL सीमा चेतावनी',
        subtitle: 'पाक खाड़ी · समुद्री सीमा और संरक्षित क्षेत्र',
        prompt: 'रामेश्वरम के पास IMBL समुद्री सीमा और संरक्षित क्षेत्रों की सुरक्षा जांच करें।',
      },
    ],
  },
  mr: {
    verdictSafe: 'प्रवासास सुरक्षित (SAFE)',
    verdictCaution: 'सावधान — मर्यादित वेळ (CAUTION)',
    verdictUnsafe: 'असुरक्षित — बंदरातच थांबा (UNSAFE)',
    newSession: 'नवीन चर्चा',
    controls: 'पर्याय',
    selectHarborPrompt: 'त्वरित बंदर निवडा',
    openCanvas: 'नकाशा व 3D पहा',
    readAloud: 'ऐका',
    stopReadout: 'थांबवा',
    agentTraceTitle: 'डेटा पुरावे व एजंट तपासणी',
    collaboratingAgents: 'INCOIS, NASA आणि सागरी हवामानाची तपासणी सुरू आहे…',
    chartTabs: {
      waves: 'लाटा व स्वेल',
      wind: 'वारा व झोत',
      currents: 'सागरी प्रवाह',
      sst: 'तापमान व ढग',
      tides: 'भरती-ओहोटी (अंदाज)',
    },
    starterCards: [
      {
        id: 'ratnagiri-live',
        title: 'रत्नागिरी सागरी सुरक्षा व NASA Chl-a',
        subtitle: 'मिरकरवाडा · थेट INCOIS + NASA डेटा',
        prompt: 'रत्नागिरी किनाऱ्यावर उद्याची सागरी सुरक्षा, ३० दिवसांचा NASA क्लोरोफिल-ए आणि मत्स्य क्षेत्रे (PFZ) दाखवा.',
      },
      {
        id: 'mumbai-safety',
        title: 'मुंबई किनारपट्टी भरती-ओहोटी व वारा',
        subtitle: 'ससून डॉक · लाटांची उंची आणि सुरक्षा',
        prompt: 'मुंबई किनाऱ्यावर मासेमारीसाठी उद्या सकाळी सुरक्षितता, लाटा आणि भरती-ओहोटीची वेळ सांगा.',
      },
      {
        id: 'vizag-astar',
        title: 'विशाखापट्टणम PFZ व सुरक्षित मार्ग',
        subtitle: 'बंगालचा उपसागर · A* मार्ग नियोजन',
        prompt: 'विशाखापट्टणम जवळची मत्स्य क्षेत्रे (PFZ) आणि सर्वात सुरक्षित A* मार्ग दाखवा.',
      },
      {
        id: 'rameswaram-imbl',
        title: 'रामेश्वरम IMBL सागरी सीमा तपासणी',
        subtitle: 'पाक सामुद्रधुनी · सीमा व अभयारण्य',
        prompt: 'रामेश्वरम जवळील IMBL सीमा अंतर आणि संरक्षित सागरी क्षेत्रांची माहिती द्या.',
      },
    ],
  },
  ta: {
    verdictSafe: 'கடலுக்குச் செல்ல பாதுகாப்பானது (SAFE)',
    verdictCaution: 'எச்சரிக்கை — வரம்பு நேரம் (CAUTION)',
    verdictUnsafe: 'ஆபத்து — துறைமுகத்தில் இருக்கவும் (UNSAFE)',
    newSession: 'புதிய உரையாடல்',
    controls: 'சூழல்கள்',
    selectHarborPrompt: 'துறைமுகம் தேர்வு',
    openCanvas: 'வரைபடம் & 3D திறக்க',
    readAloud: 'கேட்க',
    stopReadout: 'நிறுத்து',
    chartTabs: {
      waves: 'அலை & ஸ்வெல்',
      wind: 'காற்று & வேகம்',
      currents: 'கடல் நீரோட்டம்',
      sst: 'வெப்பம் & மேகம்',
      tides: 'ஓதம் (மதிப்பீடு)',
    },
  },
  ml: {
    verdictSafe: 'യാത്രയ്ക്ക് സുരക്ഷിതം (SAFE)',
    verdictCaution: 'ജാഗ്രത — പരിമിത സമയം (CAUTION)',
    verdictUnsafe: 'അപകടം — തുറമുഖത്ത് തുടരുക (UNSAFE)',
    newSession: 'പുതിയ ചർച്ച',
    controls: 'സാഹചര്യങ്ങൾ',
    selectHarborPrompt: 'തുറമുഖം തിരഞ്ഞെടുക്കുക',
    openCanvas: 'മാപ്പും 3D-യും കാണുക',
    readAloud: 'കേൾക്കുക',
    stopReadout: 'നിർത്തുക',
    chartTabs: {
      waves: 'തിരമാല & സ്വെൽ',
      wind: 'കാറ്റ് & വേഗത',
      currents: 'കടൽ ഒഴുക്ക്',
      sst: 'താപനില & മേഘം',
      tides: 'വേലിയേറ്റം (കണക്ക്)',
    },
  },
  te: {
    verdictSafe: 'ప్రయాణానికి సురక్షితం (SAFE)',
    verdictCaution: 'జాగ్రత్త — పరిమిత సమయం (CAUTION)',
    verdictUnsafe: 'ప్రమాదకరం — రేవులోనే ఉండండి (UNSAFE)',
    newSession: 'కొత్త సంభాషణ',
    controls: 'సందర్భాలు',
    selectHarborPrompt: 'ఓడరేవు ఎంచుకోండి',
    openCanvas: 'మ్యాప్ & 3D చూడండి',
    readAloud: 'వినండి',
    stopReadout: 'ఆపండి',
    chartTabs: {
      waves: 'అలలు & స్వెల్',
      wind: 'గాలి & వేగం',
      currents: 'సముద్ర ప్రవాహం',
      sst: 'ఉష్ణోగ్రత & మేఘాలు',
      tides: 'ఆటుపోట్లు (అంచనా)',
    },
  },
  gu: {
    verdictSafe: 'દરિયામાં જવું સુરક્ષિત છે (SAFE)',
    verdictCaution: 'સાવચેતી — મર્યાદિત સમય (CAUTION)',
    verdictUnsafe: 'અસુરક્ષિત — બંદરે જ રહો (UNSAFE)',
    newSession: 'નવી વાતચીત',
    controls: 'વિકલ્પો',
    selectHarborPrompt: 'બંદર પસંદ કરો',
    openCanvas: 'નકશો અને 3D જુઓ',
    readAloud: 'સાંભળો',
    stopReadout: 'બંધ કરો',
  },
  bn: {
    verdictSafe: 'যাত্রার জন্য নিরাপদ (SAFE)',
    verdictCaution: 'সতর্কতা — সীমিত সময় (CAUTION)',
    verdictUnsafe: 'বিপদজনক — বন্দরে থাকুন (UNSAFE)',
    newSession: 'নতুন আলোচনা',
    controls: 'পরিস্থিতি',
    selectHarborPrompt: 'বন্দর নির্বাচন করুন',
    openCanvas: 'মানচিত্র ও 3D দেখুন',
    readAloud: 'শুনুন',
    stopReadout: 'থামান',
  },
  or: {
    verdictSafe: 'ଯାତ୍ରା ପାଇଁ ସୁରକ୍ଷିତ (SAFE)',
    verdictCaution: 'ସତର୍କତା — ସୀମିତ ସମୟ (CAUTION)',
    verdictUnsafe: 'ଅସୁରକ୍ଷିତ — ବନ୍ଦରରେ ରୁହନ୍ତୁ (UNSAFE)',
    newSession: 'ନୂତନ ଆଲୋଚନା',
    controls: 'ବିକଳ୍ପ',
    selectHarborPrompt: 'ବନ୍ଦର ବାଛନ୍ତୁ',
    openCanvas: 'ମାନଚିତ୍ର ଓ 3D ଦେଖନ୍ତୁ',
    readAloud: 'ଶୁଣନ୍ତୁ',
    stopReadout: 'ବନ୍ଦ କରନ୍ତୁ',
  },
  kn: {
    verdictSafe: 'ಪ್ರಯಾಣಕ್ಕೆ ಸುರಕ್ಷಿತ (SAFE)',
    verdictCaution: 'ಎಚ್ಚರಿಕೆ — ಸೀಮಿತ ಸಮಯ (CAUTION)',
    verdictUnsafe: 'ಅಪಾಯಕಾರಿ — ಬಂದರಿನಲ್ಲಿರಿ (UNSAFE)',
    newSession: 'ಹೊಸ ಚರ್ಚೆ',
    controls: 'ಆಯ್ಕೆಗಳು',
    selectHarborPrompt: 'ಬಂದರು ಆಯ್ಕೆಮಾಡಿ',
    openCanvas: 'ನಕ್ಷೆ ಮತ್ತು 3D ನೋಡಿ',
    readAloud: 'ಕೇಳಿ',
    stopReadout: 'ನಿಲ್ಲಿಸಿ',
  },
};

export function getUiStrings(code: LanguageCode): UiStrings {
  const override = LOCALIZED[code] ?? {};
  return {
    ...EN_STRINGS,
    ...override,
    chartTabs: {
      ...EN_STRINGS.chartTabs,
      ...(override.chartTabs ?? {}),
    },
    horizonLabels: {
      ...EN_STRINGS.horizonLabels,
      ...(override.horizonLabels ?? {}),
    },
    unitsLabel: {
      ...EN_STRINGS.unitsLabel,
      ...(override.unitsLabel ?? {}),
    },
    followUps: {
      ...EN_STRINGS.followUps,
      ...(override.followUps ?? {}),
    },
    starterCards: override.starterCards ?? EN_STRINGS.starterCards,
  };
}
