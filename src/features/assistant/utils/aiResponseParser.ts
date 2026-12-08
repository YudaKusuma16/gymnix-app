import type { ExerciseItem } from '@/features/exercises/types/exercise.types';
import type {
  SuggestedMealPlan,
  SuggestedRoutine,
} from '../types/assistant.types';

const FOOD_WORD_REGEX =
  /\b(nasi|ayam|daging|sapi|ikan|telur|tahu|tempe|susu|whey|oat|oatmeal|pisang|alpukat|kentang|ubi|roti|buah|sayur|minyak|kacang|makan|sarapan|cemilan|snack|lunch|dinner|breakfast|gram|kalori|kcal|karbo|karbohidrat|lemak)\b/i;

export function isOffTopicOrMathQuery(query: string): boolean {
  const lower = query.toLowerCase().trim();
  const fitnessKeywords =
    /\b(set|rep|repetisi|kg|lbs|bench|squat|deadlift|press|curl|row|pull|push|leg|back|chest|shoulder|bicep|tricep|abs|perut|dada|punggung|bahu|kaki|lengan|otot|muscle|gym|workout|latihan|kalori|kcal|protein|diet|cutting|bulking|berat|tinggi|bmi|pr|1rm|rpe|rest|istirahat|cardio|lari|plank|dumbbell|barbell|cable|machine|gymnix|profil|jadwal|split|hypertrophy|strength)\b/i;

  if (fitnessKeywords.test(lower)) {
    return false;
  }

  if (/(?:^|\s)\d+\s*[x*+/:-]\s*\d+(?:\s|$|\?)/i.test(lower)) {
    return true;
  }

  if (
    /\b(matematika|matremitka|mtk|aljabar|kalkulus|trigonometri|fisika|kimia|sejarah|politik|presiden|ibu kota|ibukota|coding|pemrograman|javascript|python|html|css|resep kue|puisi|cerpen)\b/i.test(
      lower
    )
  ) {
    return true;
  }

  return false;
}

export function getCasualGreetingOrAckReply(
  query: string,
  athleteName?: string
): string | null {
  const normalized = query
    .toLowerCase()
    .trim()
    .replace(/[!?.,~]+$/g, '')
    .trim();

  if (!normalized) return null;

  const greetingRegex =
    /^(?:hi+|hai+|halo+|hello+|hey+|pagi|selamat\s+(?:pagi|siang|sore|malam)|p|tes+|test+|assalamu'?alaikum|permisi)(?:\s+(?:coach|min|kak|bro|bang|there|semua))?$/i;

  if (greetingRegex.test(normalized)) {
    return `Halo${athleteName ? `, ${athleteName}` : ''}! Ada yang bisa saya bantu hari ini? Kamu bisa tanya seputar program latihan, gerakan gym, nutrisi, atau progres latihanmu.`;
  }

  const ackRegex =
    /^(?:makasih|terima\s+kasih|thanks?|thank\s+you|thx|tq|oke+|ok+|okay|siap|mantap|noted|sip|baik)(?:\s+(?:coach|min|kak|ya|banyak))?$/i;

  if (ackRegex.test(normalized)) {
    return 'Sama-sama! Kalau ada lagi yang ingin ditanyakan seputar latihan atau program kamu, silakan tanya kapan saja.';
  }

  return null;
}

export function extractSuggestedRoutine(
  aiText: string,
  userQuery: string,
  exerciseCatalog: ExerciseItem[] = []
): SuggestedRoutine | undefined {
  const lines = aiText.split('\n');
  const extracted: string[] = [];
  let catalogMatchCount = 0;
  let setRepLineCount = 0;

  for (const line of lines) {
    const match = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (!match) continue;
    const rawContent = match[1].trim();
    if (FOOD_WORD_REGEX.test(rawContent)) {
      continue;
    }

    if (/\b\d+\s*set\b|\bx\s*\d+\s*rep/i.test(rawContent)) {
      setRepLineCount += 1;
    }

    // Extract item name before separator ("—", "–", " - ", "(", ":")
    const cleanName = rawContent
      .split(/\s*[—–]\s*|\s+-\s+|\s*\(|\s*:/)[0]
      .replace(/[*_`"]/g, '')
      .trim();

    if (cleanName.length >= 2 && cleanName.length <= 60) {
      const catalogMatch = exerciseCatalog.find(
        (ex) => ex.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (catalogMatch) {
        catalogMatchCount += 1;
      }
      const finalName = catalogMatch ? catalogMatch.name : cleanName;
      if (!extracted.includes(finalName)) {
        extracted.push(finalName);
      }
    }
  }

  if (extracted.length === 0) return undefined;

  const q = `${userQuery} ${aiText}`.toLowerCase();
  if (catalogMatchCount === 0 && setRepLineCount === 0) return undefined;
  let title = 'AI Coach Workout';
  let tag = 'CUSTOM';

  if (/\b(chest|bench\s*press|push\s*day|upper\s*push)\b/i.test(q)) {
    title = 'AI Chest & Push';
    tag = 'UPPER PUSH';
  } else if (/\b(back|punggung|pull\s*day|lat\s*pulldown|barbell\s*row)\b/i.test(q)) {
    title = 'AI Back & Pull';
    tag = 'UPPER PULL';
  } else if (/\b(leg|kaki|quad|hamstring|glute|squat)\b/i.test(q)) {
    title = 'AI Lower Body';
    tag = 'LOWER';
  } else if (/\b(abs|core|perut|plank)\b/i.test(q)) {
    title = 'AI Core & Abs';
    tag = 'CORE';
  } else if (/\b(shoulder|bahu|delts|arm|bicep|tricep|lengan)\b/i.test(q)) {
    title = 'AI Upper Arms & Delts';
    tag = 'UPPER';
  } else if (/\b(otot|muscle|hypertrophy|massa|naikin|bulk)\b/i.test(q)) {
    title = 'AI Muscle Hypertrophy';
    tag = 'HYPERTROPHY';
  } else if (/\b(strength|kuat|power|1rm)\b/i.test(q)) {
    title = 'AI Strength Program';
    tag = 'STRENGTH';
  }

  const estMins = Math.min(75, Math.max(25, extracted.length * 10));
  return {
    title,
    subtitle: `${extracted.length} exercises recommended by AI Coach`,
    tag,
    estMinutes: `${estMins} min`,
    exercises: extracted.slice(0, 8),
  };
}

export function extractSuggestedMealPlan(
  aiText: string,
  userQuery: string
): SuggestedMealPlan | undefined {
  const lines = aiText.split('\n');
  const extracted: string[] = [];

  for (const line of lines) {
    const match = line.match(/^\s*(?:\d+[.)]|[-•*])\s+(.+)$/);
    if (!match) continue;
    const rawContent = match[1].replace(/[*_`"]/g, '').trim();
    if (!FOOD_WORD_REGEX.test(rawContent)) continue;
    if (rawContent.length >= 4 && !extracted.includes(rawContent)) {
      extracted.push(rawContent.slice(0, 140));
    }
  }

  if (extracted.length === 0) return undefined;

  const q = `${userQuery} ${aiText}`.toLowerCase();
  let title = 'AI Meal Plan';
  if (/\b(naik|naikin|bulk|bulking|massa|surplus|berat\s*badan)\b/i.test(q)) {
    title = 'AI Bulking Meal Plan';
  } else if (/\b(turun|cut|cutting|defisit|diet|lemak)\b/i.test(q)) {
    title = 'AI Cutting Meal Plan';
  }

  return {
    title,
    subtitle: `${extracted.length} meal items`,
    items: extracted.slice(0, 10),
  };
}
