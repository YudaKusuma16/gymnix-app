export interface SuggestedRoutine {
  title: string;
  subtitle: string;
  tag: string;
  estMinutes: string;
  exercises: string[];
}

export interface SuggestedMealPlan {
  title: string;
  subtitle: string;
  items: string[];
}

export interface AssistantMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  recommendation?: string;
  suggestedRoutine?: SuggestedRoutine;
  suggestedMealPlan?: SuggestedMealPlan;
  savedRoutine?: boolean;
  savedMeal?: boolean;
  timestamp: string;
  isError?: boolean;
}
