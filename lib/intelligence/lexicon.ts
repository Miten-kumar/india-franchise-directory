/** Surface forms an Indian franchise visitor actually types. English, Hindi and
 * Gujarati in their own scripts, plus the Latin transliterations that dominate
 * real traffic ("chai", "lakh", "sudhi", "kitna"). Every entry here is a way of
 * naming something the catalogue already models; nothing in this file asserts a
 * fact about a brand. */

/** Devanagari and Gujarati digits, so "१० लाख" and "૧૦ લાખ" parse as numbers. */
export function asciiDigits(value: string) {
  return value.replace(/[०-९૦-૯]/g, (digit) => {
    const code = digit.codePointAt(0)!;
    return String((code - (code >= 0x0ae6 ? 0x0ae6 : 0x0966)) % 10);
  });
}

export const moneyUnits: { terms: string[]; multiplier: number }[] = [
  {
    terms: ["crore", "crores", "cr", "karod", "karor", "koti", "करोड़", "करोड", "કરોડ"],
    multiplier: 10_000_000,
  },
  {
    terms: ["lakh", "lakhs", "lac", "lacs", "lakh's", "lakhe", "l", "लाख", "લાખ"],
    multiplier: 100_000,
  },
  {
    terms: ["thousand", "hazar", "hajar", "k", "हज़ार", "हजार", "હજાર"],
    multiplier: 1_000,
  },
];

/** "within this much" — the dominant budget phrasing in all three languages. */
export const capCues = [
  "under", "below", "upto", "up to", "within", "less than", "maximum", "max",
  "budget", "cheap", "affordable", "low cost", "lowest", "sasta", "sastu",
  "ma", "me", "mein", "andar", "sudhi", "sudhima", "tak", "tk",
  "से कम", "तक", "के अंदर", "बजट", "सस्ता",
  "સુધી", "માં", "ની અંદર", "બજેટ", "સસ્તું",
];

/** "at least this much" — rarer, but it must not be read as a cap. */
export const floorCues = [
  "above", "over", "more than", "minimum", "at least", "starting from", "plus",
  "thi vadhu", "se jyada", "se zyada", "ऊपर", "से ज़्यादा", "से ज्यादा", "कम से कम",
  "થી વધુ", "ઉપર", "ઓછામાં ઓછું",
];

/** Category and subcategory vocabulary. `subcategory` is a free-text hint that
 * goes to the existing q/relevance path, never a new enum. */
export const categoryTerms: {
  terms: string[];
  category: string;
  subcategory?: string;
}[] = [
  {
    terms: ["chai", "tea", "cafe", "café", "coffee", "chai ni", "tapri", "चाय", "कॉफ़ी", "कैफे", "ચા", "કોફી", "કેફે"],
    category: "Food & Beverage",
    subcategory: "tea",
  },
  {
    terms: ["ice cream", "icecream", "dessert", "desserts", "waffle", "waffles", "kulfi", "आइसक्रीम", "मिठाई", "આઇસક્રીમ", "મીઠાઈ"],
    category: "Food & Beverage",
    subcategory: "ice cream",
  },
  {
    terms: ["cloud kitchen", "tiffin service", "tiffin", "juice", "shake", "momos", "biryani", "thali", "टिफिन", "ટિફિન"],
    category: "Food & Beverage",
  },
  {
    terms: ["restaurant", "qsr", "quick service", "fast food", "pizza", "burger", "food", "khana", "hotel", "dhaba", "रेस्टोरेंट", "फास्ट फूड", "खाना", "રેસ્ટોરન્ટ", "ફાસ્ટ ફૂડ", "ખાવાનું"],
    category: "Food & Beverage",
  },
  {
    terms: ["bakery", "bakri", "cake", "बेकरी", "केक", "બેકરી", "કેક"],
    category: "Food & Beverage",
    subcategory: "bakery",
  },
  {
    terms: ["dairy", "milk", "doodh", "डेयरी", "दूध", "ડેરી", "દૂધ"],
    category: "Food & Beverage",
    subcategory: "dairy",
  },
  {
    terms: ["preschool", "pre school", "playschool", "play school", "kindergarten", "nursery", "balmandir", "प्रीस्कूल", "प्ले स्कूल", "પ્રીસ્કૂલ", "બાલમંદિર"],
    category: "Education",
    subcategory: "preschool",
  },
  {
    terms: ["sports academy", "academy", "sports", "skill centre", "skill center", "computer classes", "स्पोर्ट्स", "अकादमी", "સ્પોર્ટ્સ", "અકાદમી"],
    category: "Education",
  },
  {
    terms: ["school", "coaching", "tuition", "institute", "education", "classes", "abacus", "robotics", "शिक्षा", "कोचिंग", "ट्यूशन", "શિક્ષણ", "ટ્યુશન", "ક્લાસ"],
    category: "Education",
  },
  {
    terms: ["gym", "fitness", "yoga", "spa", "salon", "saloon", "parlour", "parlor", "beauty", "grooming", "जिम", "फिटनेस", "सैलून", "જિમ", "સલૂન", "બ્યુટી"],
    category: "Health & Wellness",
    subcategory: "beauty",
  },
  {
    terms: ["clinic", "diagnostic", "diagnostics", "pathology", "lab", "pharmacy", "medical", "dawa", "hospital", "क्लिनिक", "दवा", "पैथोलॉजी", "ક્લિનિક", "દવા", "લેબ"],
    category: "Health & Wellness",
    subcategory: "diagnostics",
  },
  {
    terms: ["laundry", "dry clean", "dry cleaning", "kapda dhovanu", "लॉन्ड्री", "ड्राई क्लीन", "લોન્ડ્રી", "ડ્રાય ક્લીન"],
    category: "Services",
    subcategory: "laundry",
  },
  {
    terms: ["courier", "logistics", "delivery", "parcel", "transport", "कूरियर", "लॉजिस्टिक्स", "કુરિયર", "લોજિસ્ટિક્સ"],
    category: "Services",
    subcategory: "courier",
  },
  {
    terms: ["ev", "e v", "electric vehicle", "charging", "car wash", "carwash", "garage", "service station", "ईवी", "चार्जिंग", "ઈવી", "ચાર્જિંગ"],
    category: "Services",
    subcategory: "EV services",
  },
  {
    terms: ["mobile repair", "mobile service", "electronics repair", "ac repair", "repair", "pest control", "plumbing", "car service", "मोबाइल रिपेयर", "मरम्मत", "મોબાઇલ રિપેર"],
    category: "Services",
  },
  {
    terms: ["service", "services", "seva", "सेवा", "સેવા"],
    category: "Services",
  },
  {
    terms: ["eyewear", "optical", "glasses", "chasma", "चश्मा", "ચશ્મા"],
    category: "Retail",
    subcategory: "eyewear",
  },
  {
    terms: ["clothing", "garment", "apparel", "fashion", "kapda", "कपड़े", "કપડાં"],
    category: "Retail",
    subcategory: "apparel",
  },
  {
    terms: ["pet shop", "pet store", "stationery", "hardware", "flower", "flowers", "gift", "gifts", "toys", "baby products", "फूल", "उपहार", "ફૂલ", "ભેટ"],
    category: "Retail",
  },
  {
    terms: ["supermarket", "grocery", "kirana", "mart", "store", "shop", "retail", "dukan", "dukaan", "किराना", "दुकान", "रिटेल", "કરિયાણા", "દુકાન", "રિટેલ"],
    category: "Retail",
  },
];

export const modelTerms: { terms: string[]; model: string }[] = [
  { terms: ["fofo"], model: "fofo" },
  { terms: ["foco"], model: "foco" },
  { terms: ["cofo"], model: "cofo" },
  { terms: ["coco"], model: "coco" },
];

export const availabilityTerms: { terms: string[]; availability: string }[] = [
  {
    terms: ["open territory", "open territories", "available territory", "territory available", "khali", "khulla", "उपलब्ध", "खाली", "ઉપલબ્ધ", "ખાલી"],
    availability: "open",
  },
  { terms: ["closed territory", "closed territories", "band", "बंद", "બંધ"], availability: "closed" },
];

/** Intent cues, most specific first. A cue only routes a query to a tool; it
 * never changes what the catalogue is allowed to state. */
export const toolCues: { terms: string[]; tool: ToolId }[] = [
  {
    terms: ["agreement", "contract", "fdd", "legal document", "karar", "अनुबंध", "एग्रीमेंट", "કરાર", "એગ્રીમેન્ટ"],
    tool: "agreement",
  },
  {
    terms: ["business plan", "project report", "loan proposal", "bank loan", "व्यापार योजना", "प्रोजेक्ट रिपोर्ट", "બિઝનેસ પ્લાન", "પ્રોજેક્ટ રિપોર્ટ"],
    tool: "plan",
  },
  {
    terms: ["risk", "risky", "safe", "scam", "fraud", "jokham", "जोखिम", "सुरक्षित", "जोखम", "જોખમ", "સલામત"],
    tool: "risk",
  },
  {
    terms: ["vs", "versus", "compare", "comparison", "difference between", "which is better", "which one is better", "which is cheaper", "or better", "me se kya", "mathi su", "में से क्या", "માંથી શું", "sarkhamani", "sarkhaman", "me se kaun", "kaun behtar", "konu saru", "ma thi kyu saru", "तुलना", "में से कौन", "અંતર", "સરખામણી"],
    tool: "compare",
  },
  {
    terms: ["alternative", "alternatives", "similar to", "similar", "like", "jevu", "jeva", "jaisa", "jaise", "के जैसा", "जैसे", "विकल्प", "જેવું", "જેવા", "વિકલ્પ"],
    tool: "alternatives",
  },
  {
    terms: ["roi", "payback", "break even", "breakeven", "profit", "margin", "monthly income", "setup cost", "total cost", "cost kitna", "kitna aayega", "kitna lagega", "kitna invest", "ketlo kharcho", "ketla paisa", "su thai sake", "kya kar sakte", "कितना लगेगा", "कितना खर्च", "कुल लागत", "કેટલો ખર્ચ", "કેટલા પૈસા", "kitna kamai", "ketlu kamay", "how much will i earn", "how much can i earn", "कितना कमा", "मुनाफा", "કેટલું કમાય", "નફો"],
    tool: "invest",
  },
  {
    terms: ["which city", "best city", "which area", "which location", "kai city", "kaun sa shehar", "konsa shehar", "कौन सा शहर", "कौन से शहर", "કઈ સિટી", "કયા શહેર"],
    tool: "location",
  },
  {
    terms: ["recommend", "suggest", "suggestion", "best", "best franchise", "best option", "best brand", "cheapest", "sabse kam", "sauthi sasti", "sauthi sastu", "konsi", "kam paise", "सबसे कम", "સૌથી સસ્તી", "which franchise should", "what should i", "sauthi saru", "sabse accha", "sabse achha", "sabse behtar", "saru kaun", "सबसे अच्छा", "सुझाव", "कौन सा लूं", "સૌથી સારું", "સલાહ", "કયું લઉં"],
    tool: "recommend",
  },
];

/** Acquisitive phrasing. Present in most ordinary searches, so it must not be
 * mistaken for a request for a recommendation. */
export const searchCues = [
  "franchise", "franchisee", "dealership", "distributorship", "outlet", "branch",
  "want", "need", "looking for", "show", "find", "list", "open", "start",
  "joiye", "joie", "chahiye", "chaiye", "dhundh", "kholvu", "kholvi", "shuru",
  "फ्रेंचाइजी", "चाहिए", "शुरू", "खोलना", "दिखाओ",
  "ફ્રેન્ચાઇઝી", "જોઈએ", "શરૂ", "ખોલવી", "બતાવો",
];

/** A city name is only read as a city when one of these precedes it, or when
 * the name is long enough to be unambiguous. Keeps "Bar" and "Mal" out. */
export const placeCues = [
  "in", "at", "near", "around", "ma", "me", "mein", "mai",
  "में", "के पास", "માં", "ની પાસે", "પાસે",
];

export type ToolId =
  | "search"
  | "recommend"
  | "compare"
  | "invest"
  | "alternatives"
  | "location"
  | "risk"
  | "plan"
  | "agreement"
  | "unknown";

/** Native-script and legacy names for places the cities file lists only in
 * English. Resolved to the exact spelling the catalogue stores. */
export const cityAliases: Record<string, string> = {
  "अहमदाबाद": "Ahmedabad", "અમદાવાદ": "Ahmedabad", amdavad: "Ahmedabad", ahmdabad: "Ahmedabad",
  "સુરત": "Surat", "सूरत": "Surat",
  "વડોદરા": "Vadodara", "वडोदरा": "Vadodara", baroda: "Vadodara", "બરોડા": "Vadodara",
  "રાજકોટ": "Rajkot", "राजकोट": "Rajkot",
  "ભાવનગર": "Bhavnagar", "જામનગર": "Jamnagar", "ગાંધીનગર": "Gandhinagar", "गांधीनगर": "Gandhinagar",
  "જૂનાગઢ": "Junagadh", "આનંદ": "Anand", "ભરૂચ": "Bharuch",
  "મુંબઈ": "Mumbai", "मुंबई": "Mumbai", bombay: "Mumbai",
  "પુણે": "Pune", "पुणे": "Pune", poona: "Pune",
  "દિલ્હી": "Delhi", "दिल्ली": "Delhi",
  "બેંગલુરુ": "Bengaluru", "बेंगलुरु": "Bengaluru", bangalore: "Bengaluru", banglore: "Bengaluru",
  "હૈદરાબાદ": "Hyderabad", "हैदराबाद": "Hyderabad",
  "ચેન્નઈ": "Chennai", "चेन्नई": "Chennai", madras: "Chennai",
  "કોલકાતા": "Kolkata", "कोलकाता": "Kolkata", calcutta: "Kolkata",
  "જયપુર": "Jaipur", "जयपुर": "Jaipur",
  "લખનઉ": "Lucknow", "लखनऊ": "Lucknow",
  "ઇંદોર": "Indore", "इंदौर": "Indore",
  "ભોપાલ": "Bhopal", "भोपाल": "Bhopal",
  "નાગપુર": "Nagpur", "नागपुर": "Nagpur",
  "નાશિક": "Nashik", "नासिक": "Nashik",
  "પટના": "Patna", "पटना": "Patna",
  "ચંડીગઢ": "Chandigarh", "चंडीगढ़": "Chandigarh",
  "લુધિયાણા": "Ludhiana", "लुधियाना": "Ludhiana",
  "કોચી": "Kochi", "कोच्चि": "Kochi", cochin: "Kochi",
  gurgaon: "Gurugram", "गुड़गांव": "Gurugram", "ગુડગાંવ": "Gurugram",
  noida: "Noida", "नोएडा": "Noida",
  trivandrum: "Thiruvananthapuram", mysore: "Mysuru", vizag: "Visakhapatnam",
};

export const stateAliases: Record<string, string> = {
  "ગુજરાત": "Gujarat", "गुजरात": "Gujarat",
  "મહારાષ્ટ્ર": "Maharashtra", "महाराष्ट्र": "Maharashtra",
  "રાજસ્થાન": "Rajasthan", "राजस्थान": "Rajasthan",
  "દિલ્હી": "Delhi", "दिल्ली": "Delhi",
  "કર્ણાટક": "Karnataka", "कर्नाटक": "Karnataka",
  "તમિલનાડુ": "Tamil Nadu", "तमिलनाडु": "Tamil Nadu",
  "કેરળ": "Kerala", "केरल": "Kerala",
  "પંજાબ": "Punjab", "पंजाब": "Punjab",
  "મધ્ય પ્રદેશ": "Madhya Pradesh", "मध्य प्रदेश": "Madhya Pradesh",
  "ઉત્તર પ્રદેશ": "Uttar Pradesh", "उत्तर प्रदेश": "Uttar Pradesh",
  "પશ્ચિમ બંગાળ": "West Bengal", "पश्चिम बंगाल": "West Bengal",
  "તેલંગાણા": "Telangana", "तेलंगाना": "Telangana",
  "બિહાર": "Bihar", "बिहार": "Bihar",
  "હરિયાણા": "Haryana", "हरियाणा": "Haryana",
  "આંધ્ર પ્રદેશ": "Andhra Pradesh", "आंध्र प्रदेश": "Andhra Pradesh",
  "ઓડિશા": "Odisha", "ओडिशा": "Odisha", orissa: "Odisha",
  "આસામ": "Assam", "असम": "Assam",
  "ઝારખંડ": "Jharkhand", "झारखंड": "Jharkhand",
  "છત્તીસગઢ": "Chhattisgarh", "छत्तीसगढ़": "Chhattisgarh",
  "ઉત્તરાખંડ": "Uttarakhand", "उत्तराखंड": "Uttarakhand",
  "ગોવા": "Goa", "गोवा": "Goa",
  ncr: "Delhi", "new delhi": "Delhi",
};

/** Grammatical words. Several real towns are spelled like one, so a single-word
 * place match is never accepted for these — "DTDC aur India Post" must not
 * resolve to the village of Aur. */
export const functionWords = new Set([
  "a", "an", "the", "and", "or", "of", "for", "to", "is", "are", "in", "at", "on", "with", "my", "me", "i",
  "aur", "ane", "ni", "no", "nu", "na", "ka", "ki", "ke", "se", "hai", "chhe", "che", "su", "shu", "kya",
  "kaun", "kon", "kai", "kyu", "konu", "mare", "mane", "mate", "liye", "koi", "biju", "aur", "bhi",
  "aapo", "batao", "dikhao", "best", "new", "open", "band", "sab", "sabse", "sauthi", "jevu", "jaisa",
  "और", "की", "का", "के", "में", "से", "है", "क्या", "कौन", "कोई", "भी",
  "અને", "ની", "નો", "નું", "માં", "છે", "થી", "ને", "શું", "કોઈ", "પણ",
]);
