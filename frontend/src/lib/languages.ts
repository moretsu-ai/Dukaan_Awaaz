export interface IndianLanguageOption {
  code: string;
  shortCode: string;
  label: string;
  nativeLabel: string;
  ttsLang: string;
  maleVoiceLabel: string;
  femaleVoiceLabel: string;
  sampleSentence: string;
}

export const PAN_INDIA_LANGUAGES: readonly IndianLanguageOption[] = [
  {
    code: "hi-IN",
    shortCode: "HI",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    ttsLang: "hi-IN",
    maleVoiceLabel: "Madhur / Prabhat",
    femaleVoiceLabel: "Swara / Neerja",
    sampleSentence: "नमस्ते! गुप्ता किराना स्टोर में आज का कुल मुनाफ़ा सात सौ रुपये है।",
  },
  {
    code: "hi-Latn",
    shortCode: "HN",
    label: "Hinglish",
    nativeLabel: "Hinglish",
    ttsLang: "en-IN",
    maleVoiceLabel: "Prabhat",
    femaleVoiceLabel: "Neerja",
    sampleSentence: "Namaste! 7 Parle-G bik gaye, kul 70 rupaye cash galla mein jama hue.",
  },
  {
    code: "en-IN",
    shortCode: "EN",
    label: "English",
    nativeLabel: "English",
    ttsLang: "en-IN",
    maleVoiceLabel: "Prabhat",
    femaleVoiceLabel: "Neerja",
    sampleSentence: "Welcome to Gupta Kirana Store. Today's net profit and cash drawer are updated.",
  },
  {
    code: "ta-IN",
    shortCode: "TA",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    ttsLang: "ta-IN",
    maleVoiceLabel: "Valluvar",
    femaleVoiceLabel: "Pallavi",
    sampleSentence: "வணக்கம்! இன்றைய மொத்த விற்பனை மற்றும் லாபம் கணக்கில் சேர்க்கப்பட்டது.",
  },
  {
    code: "te-IN",
    shortCode: "TE",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    ttsLang: "te-IN",
    maleVoiceLabel: "Mohan",
    femaleVoiceLabel: "Shruti",
    sampleSentence: "నమస్కారం! ఈ రోజు మొత్తం అమ్మకాలు మరియు లాభం ఖాతాలో నమోదు చేయబడింది.",
  },
  {
    code: "kn-IN",
    shortCode: "KN",
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    ttsLang: "kn-IN",
    maleVoiceLabel: "Gagan",
    femaleVoiceLabel: "Sapna",
    sampleSentence: "ನಮಸ್ಕಾರ! ಇಂದಿನ ಮಾರಾಟ ಮತ್ತು ಲಾಭದ ಲೆಕ್ಕವನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ.",
  },
  {
    code: "bn-IN",
    shortCode: "BN",
    label: "Bengali",
    nativeLabel: "বাংলা",
    ttsLang: "bn-IN",
    maleVoiceLabel: "Bashkar",
    femaleVoiceLabel: "Tanishaa",
    sampleSentence: "নমস্কার! আজকের বিক্রি এবং লাভের হিসাব খাতায় যোগ করা হয়েছে।",
  },
  {
    code: "gu-IN",
    shortCode: "GU",
    label: "Gujarati",
    nativeLabel: "ગુજરાતી",
    ttsLang: "gu-IN",
    maleVoiceLabel: "Niranjan",
    femaleVoiceLabel: "Dhwani",
    sampleSentence: "નમસ્તે! આજનો કુલ નફો અને રોકડ હિસાબ ખાતામાં નોંધાઈ ગયો છે.",
  },
  {
    code: "mr-IN",
    shortCode: "MR",
    label: "Marathi",
    nativeLabel: "मराठी",
    ttsLang: "mr-IN",
    maleVoiceLabel: "Manohar",
    femaleVoiceLabel: "Aarohi",
    sampleSentence: "नमस्कार! आजची एकूण विक्री आणि नफा खात्यात नोंदवला गेला आहे.",
  },
  {
    code: "ml-IN",
    shortCode: "ML",
    label: "Malayalam",
    nativeLabel: "മലയാളം",
    ttsLang: "ml-IN",
    maleVoiceLabel: "Midhun",
    femaleVoiceLabel: "Sobhana",
    sampleSentence: "നമസ്കാരം! ഇന്നത്തെ വിൽപ്പനയും ലാഭവും കണക്കിൽ ചേർത്തിട്ടുണ്ട്.",
  },
  {
    code: "pa-IN",
    shortCode: "PA",
    label: "Punjabi",
    nativeLabel: "ਪੰਜਾਬੀ",
    ttsLang: "pa-IN",
    maleVoiceLabel: "Punjabi (gTTS)",
    femaleVoiceLabel: "Punjabi (gTTS)",
    sampleSentence: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਅੱਜ ਦੀ ਕੁੱਲ ਵਿਕਰੀ ਅਤੇ ਮੁਨਾਫ਼ਾ ਖਾਤੇ ਵਿੱਚ ਦਰਜ ਹੋ ਗਿਆ ਹੈ।",
  },
  {
    code: "or-IN",
    shortCode: "OR",
    label: "Odia",
    nativeLabel: "ଓଡ଼ିଆ",
    ttsLang: "or-IN",
    maleVoiceLabel: "Odia (gTTS)",
    femaleVoiceLabel: "Odia (gTTS)",
    sampleSentence: "ନମସ୍କାର! ଆଜିର ମୋଟ ବିକ୍ରି ଏବଂ ଲାଭ ଖାତାରେ ଲେଖା ହୋଇଛି।",
  },
  {
    code: "ur-IN",
    shortCode: "UR",
    label: "Urdu",
    nativeLabel: "اردو",
    ttsLang: "ur-IN",
    maleVoiceLabel: "Salman",
    femaleVoiceLabel: "Gul",
    sampleSentence: "السلام علیکم! آج کی کل فروخت اور منافع کھاتے میں درج ہو گیا ہے۔",
  },
] as const;

export function getLanguageMeta(code: string): IndianLanguageOption {
  const found = PAN_INDIA_LANGUAGES.find((lang) => lang.code === code);
  return found ?? PAN_INDIA_LANGUAGES[0];
}
