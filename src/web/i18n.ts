/* Text for the supplier's page. The owner's screens are in English only. */
import type { Language, Unit } from '../shared/types';

export interface SupplierText {
  title: string;
  intro: [ai: string, voice: string, storage: string];
  join: string;
  joinTyping: string;
  joining: string;
  example: string;
  speaking: string;
  listening: string;
  thinking: string;
  typingOnly: string;
  speakInstead: string;
  itemsWanted: string;
  deliverBy: string;
  currentTerms: string;
  noTerms: string;
  notAvailable: string;
  perUnit: Record<Unit, string>;
  units: Record<Unit, string>;
  deliveryCharge: string;
  free: string;
  deliveryDate: string;
  creditDays: string;
  captions: string;
  bhav: string;
  you: string;
  typeLabel: string;
  send: string;
  leave: string;
  left: string;
  over: string;
  confirmed: string;
  waitingOwner: string;
  connecting: string;
  reconnecting: string;
  expired: string;
  busy: string;
  micRefused: string;
  micUnavailable: string;
  failed: string;
  tryAgain: string;
}

export const SUPPLIER_TEXT: Record<Language, SupplierText> = {
  'en-IN': {
    title: 'A shop wants your price',
    intro: [
      'You will be talking to an AI that is calling for a shop.',
      'Sarvam AI turns your voice into text.',
      'The audio is not stored.',
    ],
    join: 'Join the call',
    joinTyping: 'Join and type instead',
    joining: 'Joining. Allow the microphone if asked.',
    example: 'Example',
    speaking: 'Bhav is speaking',
    listening: 'Listening to you',
    thinking: 'Bhav is thinking',
    typingOnly: 'You are typing. The microphone is off.',
    speakInstead: 'Use the microphone',
    itemsWanted: 'Items wanted',
    deliverBy: 'Deliver by',
    currentTerms: 'Your terms so far',
    noTerms: 'No terms yet.',
    notAvailable: 'Not available',
    perUnit: { kg: 'per kg', litre: 'per litre', piece: 'per piece' },
    units: { kg: 'kg', litre: 'litre', piece: 'piece' },
    deliveryCharge: 'Delivery charge',
    free: 'Free',
    deliveryDate: 'Delivery date',
    creditDays: 'Credit days',
    captions: 'What was said',
    bhav: 'Bhav',
    you: 'You',
    typeLabel: 'Or type your answer',
    send: 'Send',
    leave: 'Leave call',
    left: 'You left the call.',
    over: 'The call has ended.',
    confirmed: 'The shop has confirmed the order.',
    waitingOwner: 'Waiting for the shop owner to decide.',
    connecting: 'Connecting.',
    reconnecting: 'Connection lost. Reconnecting.',
    expired: 'This session is over or the link has expired.',
    busy: 'Someone else is using Bhav. Try again later.',
    micRefused: 'The microphone is blocked. Allow it in your browser settings, or type instead.',
    micUnavailable: 'No microphone could be used. You can type instead.',
    failed: 'That did not work. Try again.',
    tryAgain: 'Try again',
  },
  'hi-IN': {
    title: 'एक दुकान आपका भाव जानना चाहती है',
    intro: [
      'आप एक AI से बात करेंगे, जो एक दुकान की तरफ़ से कॉल कर रहा है।',
      'Sarvam AI आपकी आवाज़ को लिखे हुए शब्दों में बदलता है।',
      'ऑडियो सेव नहीं किया जाता।',
    ],
    join: 'कॉल में शामिल हों',
    joinTyping: 'शामिल हों और टाइप करें',
    joining: 'जुड़ रहे हैं। पूछे जाने पर माइक्रोफ़ोन की अनुमति दें।',
    example: 'उदाहरण',
    speaking: 'भाव बोल रहा है',
    listening: 'आपकी बात सुन रहा है',
    thinking: 'भाव सोच रहा है',
    typingOnly: 'आप टाइप कर रहे हैं। माइक्रोफ़ोन बंद है।',
    speakInstead: 'माइक्रोफ़ोन इस्तेमाल करें',
    itemsWanted: 'ज़रूरी सामान',
    deliverBy: 'इस तारीख़ तक पहुँचाना है',
    currentTerms: 'अब तक आपकी शर्तें',
    noTerms: 'अभी कोई शर्त नहीं।',
    notAvailable: 'उपलब्ध नहीं',
    perUnit: { kg: 'प्रति किलो', litre: 'प्रति लीटर', piece: 'प्रति नग' },
    units: { kg: 'किलो', litre: 'लीटर', piece: 'नग' },
    deliveryCharge: 'डिलीवरी का ख़र्च',
    free: 'मुफ़्त',
    deliveryDate: 'डिलीवरी की तारीख़',
    creditDays: 'उधार के दिन',
    captions: 'क्या कहा गया',
    bhav: 'भाव',
    you: 'आप',
    typeLabel: 'या अपना जवाब टाइप करें',
    send: 'भेजें',
    leave: 'कॉल छोड़ें',
    left: 'आपने कॉल छोड़ दी।',
    over: 'कॉल ख़त्म हो गई है।',
    confirmed: 'दुकान ने ऑर्डर पक्का कर दिया है।',
    waitingOwner: 'दुकानदार के फ़ैसले का इंतज़ार है।',
    connecting: 'जोड़ा जा रहा है।',
    reconnecting: 'कनेक्शन टूट गया। दोबारा जोड़ा जा रहा है।',
    expired: 'यह सत्र ख़त्म हो गया है या लिंक पुराना हो गया है।',
    busy: 'अभी कोई और भाव का इस्तेमाल कर रहा है। बाद में कोशिश करें।',
    micRefused: 'माइक्रोफ़ोन बंद किया गया है। ब्राउज़र की सेटिंग में अनुमति दें, या टाइप करें।',
    micUnavailable: 'माइक्रोफ़ोन इस्तेमाल नहीं हो सका। आप टाइप कर सकते हैं।',
    failed: 'यह नहीं हो पाया। दोबारा कोशिश करें।',
    tryAgain: 'दोबारा कोशिश करें',
  },
  'ta-IN': {
    title: 'ஒரு கடை உங்கள் விலையைக் கேட்கிறது',
    intro: [
      'ஒரு கடைக்காக அழைக்கும் AI உடன் நீங்கள் பேசப் போகிறீர்கள்.',
      'Sarvam AI உங்கள் குரலை எழுத்தாக மாற்றுகிறது.',
      'ஒலிப்பதிவு சேமிக்கப்படாது.',
    ],
    join: 'அழைப்பில் சேருங்கள்',
    joinTyping: 'சேர்ந்து தட்டச்சு செய்யுங்கள்',
    joining: 'சேர்கிறது. கேட்டால் மைக்ரோஃபோனை அனுமதியுங்கள்.',
    example: 'உதாரணம்',
    speaking: 'பாவ் பேசுகிறார்',
    listening: 'நீங்கள் சொல்வதைக் கேட்கிறார்',
    thinking: 'பாவ் யோசிக்கிறார்',
    typingOnly: 'நீங்கள் தட்டச்சு செய்கிறீர்கள். மைக்ரோஃபோன் அணைந்துள்ளது.',
    speakInstead: 'மைக்ரோஃபோனைப் பயன்படுத்துங்கள்',
    itemsWanted: 'தேவையான பொருட்கள்',
    deliverBy: 'இதற்குள் வர வேண்டும்',
    currentTerms: 'இதுவரை நீங்கள் சொன்னவை',
    noTerms: 'இன்னும் எதுவும் இல்லை.',
    notAvailable: 'இல்லை',
    perUnit: { kg: 'ஒரு கிலோ', litre: 'ஒரு லிட்டர்', piece: 'ஒன்று' },
    units: { kg: 'கிலோ', litre: 'லிட்டர்', piece: 'எண்ணிக்கை' },
    deliveryCharge: 'டெலிவரி கட்டணம்',
    free: 'இலவசம்',
    deliveryDate: 'டெலிவரி தேதி',
    creditDays: 'கடன் நாட்கள்',
    captions: 'பேசியவை',
    bhav: 'பாவ்',
    you: 'நீங்கள்',
    typeLabel: 'அல்லது பதிலைத் தட்டச்சு செய்யுங்கள்',
    send: 'அனுப்பு',
    leave: 'அழைப்பை விட்டு வெளியேறு',
    left: 'நீங்கள் அழைப்பை விட்டு வெளியேறினீர்கள்.',
    over: 'அழைப்பு முடிந்தது.',
    confirmed: 'கடை ஆர்டரை உறுதி செய்துள்ளது.',
    waitingOwner: 'கடைக்காரரின் முடிவுக்காகக் காத்திருக்கிறோம்.',
    connecting: 'இணைக்கிறது.',
    reconnecting: 'இணைப்பு துண்டிக்கப்பட்டது. மீண்டும் இணைக்கிறது.',
    expired: 'இந்த அமர்வு முடிந்துவிட்டது அல்லது இணைப்பு காலாவதியானது.',
    busy: 'வேறொருவர் பாவைப் பயன்படுத்துகிறார். பிறகு முயலுங்கள்.',
    micRefused: 'மைக்ரோஃபோன் தடுக்கப்பட்டுள்ளது. உலாவி அமைப்புகளில் அனுமதியுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.',
    micUnavailable: 'மைக்ரோஃபோனைப் பயன்படுத்த முடியவில்லை. தட்டச்சு செய்யலாம்.',
    failed: 'அது நடக்கவில்லை. மீண்டும் முயலுங்கள்.',
    tryAgain: 'மீண்டும் முயலுங்கள்',
  },
  'te-IN': {
    title: 'ఒక దుకాణం మీ ధర అడుగుతోంది',
    intro: [
      'ఒక దుకాణం తరపున కాల్ చేస్తున్న AI తో మీరు మాట్లాడబోతున్నారు.',
      'Sarvam AI మీ మాటలను అక్షరాలుగా మారుస్తుంది.',
      'ఆడియో భద్రపరచబడదు.',
    ],
    join: 'కాల్‌లో చేరండి',
    joinTyping: 'చేరి టైప్ చేయండి',
    joining: 'చేరుతున్నాం. అడిగితే మైక్రోఫోన్‌కు అనుమతి ఇవ్వండి.',
    example: 'ఉదాహరణ',
    speaking: 'భావ్ మాట్లాడుతున్నాడు',
    listening: 'మీరు చెప్పేది వింటున్నాడు',
    thinking: 'భావ్ ఆలోచిస్తున్నాడు',
    typingOnly: 'మీరు టైప్ చేస్తున్నారు. మైక్రోఫోన్ ఆఫ్‌లో ఉంది.',
    speakInstead: 'మైక్రోఫోన్ వాడండి',
    itemsWanted: 'కావలసిన సరుకులు',
    deliverBy: 'ఈ తేదీలోగా చేరాలి',
    currentTerms: 'ఇప్పటివరకు మీ షరతులు',
    noTerms: 'ఇంకా ఏ షరతులూ లేవు.',
    notAvailable: 'అందుబాటులో లేదు',
    perUnit: { kg: 'కిలోకు', litre: 'లీటరుకు', piece: 'ఒక్కొక్కటి' },
    units: { kg: 'కిలోలు', litre: 'లీటర్లు', piece: 'పీసులు' },
    deliveryCharge: 'డెలివరీ ఛార్జీ',
    free: 'ఉచితం',
    deliveryDate: 'డెలివరీ తేదీ',
    creditDays: 'అప్పు రోజులు',
    captions: 'మాట్లాడినవి',
    bhav: 'భావ్',
    you: 'మీరు',
    typeLabel: 'లేదా మీ సమాధానం టైప్ చేయండి',
    send: 'పంపండి',
    leave: 'కాల్ నుండి బయటకు',
    left: 'మీరు కాల్ నుండి బయటకు వచ్చారు.',
    over: 'కాల్ ముగిసింది.',
    confirmed: 'దుకాణం ఆర్డర్‌ను ఖరారు చేసింది.',
    waitingOwner: 'దుకాణదారు నిర్ణయం కోసం ఎదురుచూస్తున్నాం.',
    connecting: 'కనెక్ట్ అవుతోంది.',
    reconnecting: 'కనెక్షన్ పోయింది. మళ్లీ కనెక్ట్ అవుతోంది.',
    expired: 'ఈ సెషన్ ముగిసింది లేదా లింక్ గడువు తీరింది.',
    busy: 'ఇంకొకరు భావ్‌ను వాడుతున్నారు. తర్వాత ప్రయత్నించండి.',
    micRefused: 'మైక్రోఫోన్ బ్లాక్ చేయబడింది. బ్రౌజర్ సెట్టింగ్‌లలో అనుమతి ఇవ్వండి, లేదా టైప్ చేయండి.',
    micUnavailable: 'మైక్రోఫోన్ వాడలేకపోయాం. మీరు టైప్ చేయవచ్చు.',
    failed: 'అది జరగలేదు. మళ్లీ ప్రయత్నించండి.',
    tryAgain: 'మళ్లీ ప్రయత్నించండి',
  },
};
